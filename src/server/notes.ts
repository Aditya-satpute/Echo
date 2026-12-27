import "server-only";
import type { ObjectId } from "mongodb";
import { blocksToLinks, blocksToText } from "@/lib/blocks";
import type { Folder, Note, StoredBlock } from "@/lib/types";
import { database, type FolderDoc, type NoteDoc } from "./db";
import { hashOf, sourceOf } from "./embedding";
import { HttpError } from "./http";

type Fields = Record<string, unknown>;

function fieldsOf(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Expected an object.");
  return value as Fields;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const id = (value: unknown) => (typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null);

function idOf(value: string) {
  const known = id(value);
  if (!known) throw new HttpError(400, "That id is not valid.");
  return known;
}

function date(value: unknown) {
  const at = typeof value === "number" ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

/** Saves a note as the browser has it, and queues a new vector only if its words changed. */
export async function saveNote(userId: ObjectId, noteId: string, body: unknown) {
  const key = { userId, id: idOf(noteId) };
  const input = fieldsOf(body);
  if (!Array.isArray(input.content)) throw new HttpError(400, "A note needs content.");
  const content = input.content as StoredBlock[];
  const trashedAt = date(input.trashedAt);
  const now = new Date();
  const note = {
    title: text(input.title, 1000),
    icon: text(input.icon, 16),
    folderId: id(input.folderId),
    category: text(input.category, 100) || null,
    tags: Array.isArray(input.tags) ? input.tags.map((tag) => text(tag, 100)).filter(Boolean).slice(0, 100) : [],
    content,
    // Worked out here rather than trusted, since search and embeddings rest on them.
    text: blocksToText(content),
    links: blocksToLinks(content),
    favorite: input.favorite === true,
    sample: input.sample === true,
    createdAt: date(input.createdAt) ?? now,
    updatedAt: date(input.updatedAt) ?? now,
    trashedAt,
    trashed: trashedAt !== null,
    syncedAt: now,
  };
  const source = sourceOf(note);
  const sourceHash = hashOf(source);
  const { notes } = await database();
  await notes.updateOne(
    key,
    // A pipeline, so "did the words change?" and the write are one step. $literal keeps "$" in notes as plain text.
    [
      {
        $set: {
          ...Object.fromEntries(Object.entries(note).map(([field, value]) => [field, { $literal: value }])),
          embedding: {
            $cond: [
              { $eq: ["$embedding.sourceHash", sourceHash] },
              "$embedding",
              source
                ? {
                    // The old vector stays until the new one arrives. Slightly stale beats unfindable.
                    $mergeObjects: [
                      "$embedding",
                      { $literal: { status: "pending", sourceHash, attempts: 0, retryAt: now } },
                    ],
                  }
                : { $literal: { status: "empty", sourceHash, attempts: 0, retryAt: now } },
            ],
          },
        },
      },
    ],
    { upsert: true },
  );
}

export async function deleteNote(userId: ObjectId, noteId: string) {
  const { notes } = await database();
  await notes.deleteOne({ userId, id: idOf(noteId) });
}

export async function saveFolder(userId: ObjectId, folderId: string, body: unknown) {
  const input = fieldsOf(body);
  const now = new Date();
  const { folders } = await database();
  await folders.updateOne(
    { userId, id: idOf(folderId) },
    {
      $set: {
        name: text(input.name, 300),
        parentId: id(input.parentId),
        sample: input.sample === true,
        createdAt: date(input.createdAt) ?? now,
        syncedAt: now,
      },
    },
    { upsert: true },
  );
}

export async function deleteFolder(userId: ObjectId, folderId: string) {
  const { folders } = await database();
  await folders.deleteOne({ userId, id: idOf(folderId) });
}

/** Everything a browser needs to start from what the account already holds. */
export async function readLibrary(userId: ObjectId): Promise<{ notes: Note[]; folders: Folder[] }> {
  const { notes, folders } = await database();
  const [noteDocs, folderDocs] = await Promise.all([
    notes.find({ userId }, { projection: { embedding: 0 } }).toArray(),
    folders.find({ userId }).toArray(),
  ]);
  return { notes: noteDocs.map(toNote), folders: folderDocs.map(toFolder) };
}

function toNote(doc: Omit<NoteDoc, "embedding">): Note {
  return {
    id: doc.id,
    title: doc.title,
    icon: doc.icon,
    folderId: doc.folderId,
    category: doc.category,
    tags: doc.tags,
    content: doc.content,
    text: doc.text,
    links: doc.links,
    favorite: doc.favorite,
    createdAt: doc.createdAt.getTime(),
    updatedAt: doc.updatedAt.getTime(),
    trashedAt: doc.trashedAt?.getTime() ?? null,
    ...(doc.sample && { sample: true }),
  };
}

function toFolder(doc: FolderDoc): Folder {
  return {
    id: doc.id,
    name: doc.name,
    parentId: doc.parentId,
    createdAt: doc.createdAt.getTime(),
    ...(doc.sample && { sample: true }),
  };
}
