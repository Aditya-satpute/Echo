import "server-only";
import type { ObjectId } from "mongodb";
import { chunk, CHUNK } from "./chunk";
import { database, type PassageDoc } from "./db";
import { hashOf, sourceOf, waiting } from "./embedding";

type Passage = Pick<PassageDoc, "key" | "title" | "tags" | "text" | "trashed" | "at">;

/** Gives a long note its passages. A short note needs none, since its own vector covers all of it. */
export async function savePassages(
  userId: ObjectId,
  note: { id: string; title: string; text: string; trashed: boolean; updatedAt: Date },
) {
  const pieces = note.text.length > CHUNK ? chunk(note.text) : [];
  await replace(
    userId,
    "note",
    note.id,
    pieces.map((text, index) => ({
      key: String(index), title: note.title, tags: [], text, trashed: note.trashed, at: note.updatedAt,
    })),
  );
  const { passages } = await database();
  await passages.deleteMany({ userId, kind: "note", parentId: note.id, key: { $nin: pieces.map((_, index) => String(index)) } });
}

export async function saveExchanges(userId: ObjectId, threadId: string, exchanges: Passage[]) {
  await replace(userId, "exchange", threadId, exchanges);
}

export async function deletePassages(userId: ObjectId, kind: PassageDoc["kind"], parentId: string) {
  const { passages } = await database();
  await passages.deleteMany({ userId, kind, parentId });
}

/** Writes passages, queueing a vector only for those whose words changed. */
async function replace(userId: ObjectId, kind: PassageDoc["kind"], parentId: string, pieces: Passage[]) {
  if (!pieces.length) return;
  const { passages } = await database();
  const known = await passages
    .find({ userId, kind, parentId }, { projection: { key: 1, "embedding.sourceHash": 1 } })
    .toArray();
  const hashes = new Map(known.map((passage) => [passage.key, passage.embedding.sourceHash]));
  await passages.bulkWrite(
    pieces.map(({ key, ...piece }) => {
      const source = sourceOf(piece);
      return {
        updateOne: {
          filter: { userId, kind, parentId, key },
          update: { $set: { ...piece, ...(hashes.get(key) !== hashOf(source) && { embedding: waiting(source) }) } },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
}
