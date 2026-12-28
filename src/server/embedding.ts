import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { Binary, type Collection, type Filter, type ObjectId } from "mongodb";
import type { Note } from "@/lib/types";
import { database, type NoteDoc, type PassageDoc } from "./db";
import { env } from "./env";
import { embedTexts, GeminiError, MAX_BATCH } from "./gemini";

/** Changing this means recreating the vector index with the same number. */
export const DIMENSIONS = 768;
/** Raise this when `sourceOf` changes, then run the backfill. */
export const VERSION = 1;
/** Gemini reads about 2,048 tokens per text and ignores the rest. Longer notes also get passages: see passages.ts. */
const MAX_CHARS = 8000;

/** Vectors are only comparable within one space, so search filters on it. */
export const currentSpace = () => `${env.embeddingModel()}/${DIMENSIONS}/v${VERSION}`;

/** What a note says to the model. */
export function sourceOf(note: Pick<Note, "title" | "tags" | "text">) {
  const tags = note.tags.length ? `Tags: ${note.tags.join(", ")}` : "";
  return [note.title, tags, note.text].filter((part) => part.trim()).join("\n\n").slice(0, MAX_CHARS);
}

export const hashOf = (source: string) => createHash("sha256").update(source).digest("hex");

type Embeddable = Pick<NoteDoc & PassageDoc, "_id" | "userId" | "title" | "tags" | "text" | "trashed" | "embedding"> & Pick<NoteDoc, "sample">;

/** Notes and passages wait in the same way, each on its own document. */
async function queues() {
  const { notes, passages } = await database();
  return [notes, passages] as unknown as Collection<Embeddable>[];
}

/**
 * Embeds what is waiting, a batch at a time, and stops at the first failure.
 * Used after a save (one user) and by the backfill (everyone). Safe to run more than once at a time.
 */
export async function embedPending(options: { userId?: ObjectId; onBatch?: (done: number) => void } = {}) {
  let embedded = 0;
  for (const queue of await queues()) {
    const result = await drain(queue, options, (count) => options.onBatch?.((embedded += count)));
    if (result) return { embedded, error: result.error };
  }
  return { embedded };
}

async function drain(queue: Collection<Embeddable>, options: { userId?: ObjectId }, onBatch: (count: number) => void) {
  for (;;) {
    const lease = randomUUID();
    const waiting: Filter<Embeddable> = {
      ...(options.userId && { userId: options.userId }),
      "embedding.status": "pending",
      trashed: false,
      "embedding.retryAt": { $lte: new Date() },
    };
    const found = await queue.find(waiting, { projection: { _id: 1 } }).limit(MAX_BATCH / 2).toArray();
    if (!found.length) return;
    // Take them under a lease, so two workers do not pay for the same note. It expires if this one dies.
    await queue.updateMany(
      { ...waiting, _id: { $in: found.map(({ _id }) => _id) } },
      { $set: { "embedding.lease": lease, "embedding.retryAt": new Date(Date.now() + 60_000) } },
    );
    const batch = await queue
      .find({ "embedding.lease": lease }, { projection: { title: 1, tags: 1, text: 1, sample: 1, embedding: 1 } })
      .toArray();
    if (!batch.length) continue;

    try {
      await embedBatch(queue, batch);
      onBatch(batch.length);
    } catch (error) {
      await postpone(queue, batch, error);
      return { error };
    }
  }
}

type Waiting = Pick<Embeddable, "_id" | "title" | "tags" | "text" | "sample" | "embedding">;

async function embedBatch(queue: Collection<Embeddable>, batch: Waiting[]) {
  const known = await starterVectors(queue, batch);
  const unknown = batch.filter(({ embedding }) => !known.has(embedding.sourceHash));
  if (unknown.length) {
    const made = await embedTexts(unknown.map(sourceOf), { task: "RETRIEVAL_DOCUMENT", dimensions: DIMENSIONS, timeoutMs: 30_000 });
    unknown.forEach(({ embedding }, index) => known.set(embedding.sourceHash, Binary.fromFloat32Array(made[index])));
  }
  await queue.bulkWrite(
    batch.map((note) => ({
      updateOne: {
        // If the note changed meanwhile its hash did too. Leave it pending for the next round.
        filter: { _id: note._id, "embedding.sourceHash": note.embedding.sourceHash },
        update: {
          $set: {
            embedding: {
              status: "ready",
              sourceHash: note.embedding.sourceHash,
              vector: known.get(note.embedding.sourceHash)!,
              space: currentSpace(),
              model: env.embeddingModel(),
              dimensions: DIMENSIONS,
              version: VERSION,
              embeddedAt: new Date(),
              attempts: 0,
              retryAt: new Date(),
            },
          },
        },
      },
    })),
  );
}

/** Vectors of starter notes that another account already has. The words are the same, so Gemini is only asked once for all. */
async function starterVectors(queue: Collection<Embeddable>, batch: Waiting[]) {
  const vectors = new Map<string, Binary>();
  const hashes = batch.filter(({ sample }) => sample).map(({ embedding }) => embedding.sourceHash);
  if (!hashes.length) return vectors;
  const same: Filter<Embeddable> = { sample: true, "embedding.sourceHash": { $in: hashes }, "embedding.status": "ready", "embedding.space": currentSpace() };
  const group = { _id: "$embedding.sourceHash", vector: { $first: "$embedding.vector" } };
  for await (const { _id, vector } of queue.aggregate<{ _id: string; vector: Binary }>([{ $match: same }, { $group: group }])) vectors.set(_id, vector);
  return vectors;
}

/** Tries again later: after 30 seconds, then a minute, up to an hour. */
async function postpone(queue: Collection<Embeddable>, batch: Waiting[], error: unknown) {
  const reason = error instanceof GeminiError ? `Gemini ${error.status}: ${error.message}` : String(error);
  console.error("Embedding postponed.", reason.split("\n")[0].slice(0, 200));
  await queue.bulkWrite(
    batch.map(({ _id, embedding }) => ({
      updateOne: {
        filter: { _id, "embedding.lease": embedding.lease },
        update: {
          $set: {
            "embedding.error": reason.slice(0, 300),
            "embedding.retryAt": new Date(Date.now() + Math.min(3_600_000, 30_000 * 2 ** embedding.attempts)),
          },
          $inc: { "embedding.attempts": 1 },
        },
      },
    })),
  );
}

/** Queues every note and passage whose vector is missing or from another model, size or version. */
export async function queueOutdated() {
  let queuedNow = 0;
  for (const queue of await queues()) queuedNow += await requeue(queue);
  return queuedNow;
}

async function requeue(queue: Collection<Embeddable>) {
  const outdated = await queue
    .find(
      { $or: [{ embedding: { $exists: false } }, { "embedding.status": "ready", "embedding.space": { $ne: currentSpace() } }, { "embedding.status": "pending" }] },
      { projection: { title: 1, tags: 1, text: 1 } },
    )
    .toArray();
  if (!outdated.length) return 0;
  await queue.bulkWrite(
    outdated.map((note) => ({
      updateOne: { filter: { _id: note._id }, update: { $set: queued(sourceOf(note)) } },
    })),
  );
  return outdated.length;
}

/** The state of something that has just been written. */
export const waiting = (source: string) => ({
  status: source ? ("pending" as const) : ("empty" as const),
  sourceHash: hashOf(source),
  attempts: 0,
  retryAt: new Date(),
});

const queued = (source: string) => ({
  "embedding.status": source ? ("pending" as const) : ("empty" as const),
  "embedding.sourceHash": hashOf(source),
  "embedding.attempts": 0,
  "embedding.retryAt": new Date(),
});
