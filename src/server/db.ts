import "server-only";
import { MongoClient, type Binary, type Db, type ObjectId } from "mongodb";
import type { Folder, Note } from "@/lib/types";
import { env } from "./env";

export interface UserDoc {
  _id: ObjectId;
  /** A guest has no sign-in yet. Linking an account turns the same user into a member, notes and all. */
  kind: "guest" | "member";
  name: string | null;
  email: string | null;
  image: string | null;
  accounts: { provider: "google"; subject: string; linkedAt: Date }[];
  createdAt: Date;
  lastSeenAt: Date;
}

export interface SessionDoc {
  /** SHA-256 of the cookie, so a leaked database holds no usable sessions. */
  _id: string;
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date;
}

export interface Embedding {
  /** pending: waiting for a vector, or the text changed since the last one. empty: nothing to embed. */
  status: "pending" | "ready" | "empty";
  /** Hash of the text that should be embedded now. */
  sourceHash: string;
  vector?: Binary;
  /** Which vectors this one can be compared with: model, size and input version. See embedding.ts. */
  space?: string;
  model?: string;
  dimensions?: number;
  version?: number;
  embeddedAt?: Date;
  attempts: number;
  retryAt: Date;
  lease?: string;
  error?: string;
}

type Stored<T, Dates extends keyof T> = Omit<T, Dates> & { [K in Dates]: Exclude<T[K], number> | Date };

export interface NoteDoc extends Stored<Note, "createdAt" | "updatedAt" | "trashedAt"> {
  _id: ObjectId;
  userId: ObjectId;
  /** Mirrors trashedAt, because search indexes filter on booleans. */
  trashed: boolean;
  syncedAt: Date;
  embedding: Embedding;
}

export interface FolderDoc extends Stored<Folder, "createdAt"> {
  _id: ObjectId;
  userId: ObjectId;
  syncedAt: Date;
}

function collectionsOf(db: Db) {
  return {
    db,
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    notes: db.collection<NoteDoc>("notes"),
    folders: db.collection<FolderDoc>("folders"),
  };
}

/** Ordinary indexes. Search indexes are separate: see search-indexes.ts. */
async function ensureIndexes({ users, sessions, notes, folders }: ReturnType<typeof collectionsOf>) {
  await Promise.all([
    users.createIndex(
      { "accounts.provider": 1, "accounts.subject": 1 },
      { unique: true, partialFilterExpression: { "accounts.subject": { $exists: true } } },
    ),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    sessions.createIndex({ userId: 1 }),
    // Note ids come from the browser and sample notes share theirs, so an id is only unique within a user.
    notes.createIndex({ userId: 1, id: 1 }, { unique: true }),
    notes.createIndex({ "embedding.status": 1, trashed: 1, "embedding.retryAt": 1 }),
    folders.createIndex({ userId: 1, id: 1 }, { unique: true }),
  ]);
}

async function connect() {
  const client = new MongoClient(env.mongoUri(), { serverSelectionTimeoutMS: 8000, ignoreUndefined: true });
  try {
    await client.connect();
    const collections = collectionsOf(client.db(env.mongoDb()));
    await ensureIndexes(collections);
    return { client, ...collections };
  } catch (error) {
    await client.close();
    throw error;
  }
}

// On globalThis, because hot reload would otherwise open a new pool on every edit.
const shared = globalThis as { echoDb?: ReturnType<typeof connect> };

export function database() {
  shared.echoDb ??= connect().catch((error) => {
    shared.echoDb = undefined; // Try again on the next request.
    throw error;
  });
  return shared.echoDb;
}
