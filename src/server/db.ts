import "server-only";
import { MongoClient, type Binary, type Db, type ObjectId } from "mongodb";
import type { Folder, Message, Note, Thread } from "@/lib/types";
import { env } from "./env";

export interface UserDoc {
  _id: ObjectId;
  /** Guests are made while sign-in isn't required. Signing in turns one into a member, notes and all. */
  kind: "guest" | "member";
  name: string | null;
  email: string | null;
  image: string | null;
  accounts: { provider: "google"; subject: string; linkedAt: Date }[];
  /** The starter notes: due once, then never again, even if they are all deleted. Accounts from before them have neither. */
  starter?: "due" | "given";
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

/** A piece of text with its own vector: part of a long note, or one exchange in a discussion. Can be rebuilt. */
export interface PassageDoc {
  _id: ObjectId;
  userId: ObjectId;
  kind: "note" | "exchange";
  /** The note or discussion it belongs to. */
  parentId: string;
  /** Position in the note, or the id of the person's message. */
  key: string;
  title: string;
  tags: string[];
  text: string;
  trashed: boolean;
  /** When it was written or said. */
  at: Date;
  embedding: Embedding;
}

export interface Statement {
  /** The message it was said in, so it can always be checked. */
  messageId: string;
  text: string;
}

/** What Echo keeps of the part of a discussion it no longer reads word for word. Rebuilt from messages at any time. */
export interface Memory {
  summary: string;
  statements: Statement[];
  openQuestions: string[];
  /** Notes quoted in that part. */
  noteIds: string[];
  /** Everything up to and including this moment is covered. */
  through: Date;
  updatedAt: Date;
}

export interface ThreadDoc extends Stored<Omit<Thread, "messages">, "createdAt" | "updatedAt"> {
  _id: ObjectId;
  userId: ObjectId;
  syncedAt: Date;
  topics?: string[];
  memory?: Memory;
  /** Held while Echo is answering, so two tabs can't start two answers. */
  replying?: { lease: string; until: Date };
}

export interface MessageDoc extends Stored<Message, "at"> {
  _id: ObjectId;
  userId: ObjectId;
  threadId: string;
  /** On Echo's answers: the message being answered. */
  replyTo?: string;
}

function collectionsOf(db: Db) {
  return {
    db,
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    notes: db.collection<NoteDoc>("notes"),
    folders: db.collection<FolderDoc>("folders"),
    passages: db.collection<PassageDoc>("passages"),
    threads: db.collection<ThreadDoc>("threads"),
    messages: db.collection<MessageDoc>("messages"),
  };
}

/** Ordinary indexes. Search indexes are separate: see search-indexes.ts. */
async function ensureIndexes({ users, sessions, notes, folders, passages, threads, messages }: ReturnType<typeof collectionsOf>) {
  await Promise.all([
    users.createIndex(
      { "accounts.provider": 1, "accounts.subject": 1 },
      { unique: true, partialFilterExpression: { "accounts.subject": { $exists: true } } },
    ),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    sessions.createIndex({ userId: 1 }),
    // Note ids come from the browser, so an id is only unique within a user.
    notes.createIndex({ userId: 1, id: 1 }, { unique: true }),
    notes.createIndex({ "embedding.status": 1, trashed: 1, "embedding.retryAt": 1 }),
    // Everyone's starter notes say the same, so a new copy looks here for its vectors.
    notes.createIndex({ "embedding.sourceHash": 1 }, { partialFilterExpression: { sample: true } }),
    notes.createIndex({ userId: 1, links: 1 }),
    notes.createIndex({ userId: 1, trashed: 1, updatedAt: -1 }),
    folders.createIndex({ userId: 1, id: 1 }, { unique: true }),
    passages.createIndex({ userId: 1, kind: 1, parentId: 1, key: 1 }, { unique: true }),
    passages.createIndex({ "embedding.status": 1, trashed: 1, "embedding.retryAt": 1 }),
    threads.createIndex({ userId: 1, id: 1 }, { unique: true }),
    messages.createIndex({ userId: 1, threadId: 1, id: 1 }, { unique: true }),
    messages.createIndex({ userId: 1, threadId: 1, at: 1 }),
    // One answer per question, however often it is asked for.
    messages.createIndex(
      { userId: 1, threadId: 1, replyTo: 1 },
      { unique: true, partialFilterExpression: { replyTo: { $exists: true } } },
    ),
    messages.createIndex({ userId: 1, replyTo: 1, at: 1 }, { partialFilterExpression: { replyTo: { $exists: true } } }),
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
const shared = globalThis as { echoDb?: ReturnType<typeof connect>; echoDbRetryAt?: number; echoDbDown?: true };

/** How long to wait after a failure before trying again. */
const PAUSE = 15_000;

function attempt() {
  const connecting = connect();
  connecting.then(
    () => {
      if (shared.echoDbDown) console.log("MongoDB is back.");
      shared.echoDb = connecting;
      shared.echoDbDown = shared.echoDbRetryAt = undefined;
    },
    (error) => {
      shared.echoDbRetryAt = Date.now() + PAUSE;
      if (shared.echoDbDown) return; // Once per outage is enough.
      shared.echoDbDown = true;
      const message = error instanceof Error ? error.message.trim() : String(error);
      const hint = message.includes("SSL alert") ? " Add this computer's IP address in Atlas under Network Access." : "";
      console.error(`MongoDB can't be reached, so notes stay in the browser for now.${hint} (${message.slice(0, 200)})`);
    },
  );
  return connecting;
}

/** After a failure, requests fail at once while a new attempt runs behind them, so nobody waits for a timeout twice. */
export function database() {
  if (!shared.echoDb) shared.echoDb = attempt();
  else if (shared.echoDbRetryAt && Date.now() > shared.echoDbRetryAt) {
    shared.echoDbRetryAt = undefined;
    void attempt();
  }
  return shared.echoDb;
}

export async function isReachable() {
  try {
    const { db } = await database();
    await db.command({ ping: 1 }, { timeoutMS: 5000 });
    return true;
  } catch {
    return false;
  }
}
