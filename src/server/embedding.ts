import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { Binary, type Filter, type ObjectId } from "mongodb";
import type { Note } from "@/lib/types";
import { database, type NoteDoc } from "./db";
import { env } from "./env";
import { embedTexts, GeminiError, MAX_BATCH } from "./gemini";

/** Changing this means recreating the vector index with the same number. */
export const DIMENSIONS = 768;
/** Raise this when `sourceOf` changes, then run the backfill. */
export const VERSION = 1;
/** Gemini reads about 2,048 tokens per text and ignores the rest. Chunking is what will lift this. */
const MAX_CHARS = 8000;

/** Vectors are only comparable within one space, so search filters on it. */
export const currentSpace = () => `${env.embeddingModel()}/${DIMENSIONS}/v${VERSION}`;

/** What a note says to the model. */
export function sourceOf(note: Pick<Note, "title" | "tags" | "text">) {
  const tags = note.tags.length ? `Tags: ${note.tags.join(", ")}` : "";
  return [note.title, tags, note.text].filter((part) => part.trim()).join("\n\n").slice(0, MAX_CHARS);
}

export const hashOf = (source: string) => createHash("sha256").update(source).digest("hex");

/**
 * Embeds notes that are waiting, a batch at a time, and stops at the first failure.
 * Used after a save (one user) and by the backfill (everyone). Safe to run more than once at a time.
 */
export async function embedPending(options: { userId?: ObjectId; onBatch?: (done: number) => void } = {}) {
  const { notes } = await database();
  let embedded = 0;
  for (;;) {
    const lease = randomUUID();
    const waiting: Filter<NoteDoc> = {
      ...(options.userId && { userId: options.userId }),
      "embedding.status": "pending",
      trashed: false,
      "embedding.retryAt": { $lte: new Date() },
    };
    const found = await notes.find(waiting, { projection: { _id: 1 } }).limit(MAX_BATCH / 2).toArray();
    if (!found.length) return { embedded };
    // Take them under a lease, so two workers do not pay for the same note. It expires if this one dies.
    await notes.updateMany(
      { ...waiting, _id: { $in: found.map(({ _id }) => _id) } },
      { $set: { "embedding.lease": lease, "embedding.retryAt": new Date(Date.now() + 60_000) } },
    );
    const batch = await notes
      .find({ "embedding.lease": lease }, { projection: { title: 1, tags: 1, text: 1, embedding: 1 } })
      .toArray();
    if (!batch.length) continue;

    try {
      await embedBatch(batch);
      embedded += batch.length;
      options.onBatch?.(embedded);
    } catch (error) {
      await postpone(batch, error);
      return { embedded, error };
    }
  }
}

type Waiting = Pick<NoteDoc, "_id" | "title" | "tags" | "text" | "embedding">;

async function embedBatch(batch: Waiting[]) {
  const { notes } = await database();
  const vectors = await embedTexts(batch.map(sourceOf), {
    task: "RETRIEVAL_DOCUMENT",
    dimensions: DIMENSIONS,
    timeoutMs: 30_000,
  });
  await notes.bulkWrite(
    batch.map((note, index) => ({
      updateOne: {
        // If the note changed meanwhile its hash did too. Leave it pending for the next round.
        filter: { _id: note._id, "embedding.sourceHash": note.embedding.sourceHash },
        update: {
          $set: {
            embedding: {
              status: "ready",
              sourceHash: note.embedding.sourceHash,
              vector: Binary.fromFloat32Array(vectors[index]),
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

/** Tries again later: after 30 seconds, then a minute, up to an hour. */
async function postpone(batch: Waiting[], error: unknown) {
  const { notes } = await database();
  const reason = error instanceof GeminiError ? `Gemini ${error.status}: ${error.message}` : String(error);
  console.error("Embedding postponed.", reason);
  await notes.bulkWrite(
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

/** Queues every note whose vector is missing or from another model, size or version. */
export async function queueOutdated() {
  const { notes } = await database();
  const outdated = await notes
    .find(
      { $or: [{ embedding: { $exists: false } }, { "embedding.status": "ready", "embedding.space": { $ne: currentSpace() } }, { "embedding.status": "pending" }] },
      { projection: { title: 1, tags: 1, text: 1 } },
    )
    .toArray();
  if (!outdated.length) return 0;
  await notes.bulkWrite(
    outdated.map((note) => ({
      updateOne: { filter: { _id: note._id }, update: { $set: queued(sourceOf(note)) } },
    })),
  );
  return outdated.length;
}

const queued = (source: string) => ({
  "embedding.status": source ? ("pending" as const) : ("empty" as const),
  "embedding.sourceHash": hashOf(source),
  "embedding.attempts": 0,
  "embedding.retryAt": new Date(),
});
