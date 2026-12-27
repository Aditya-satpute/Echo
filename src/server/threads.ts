import "server-only";
import { MongoBulkWriteError, ObjectId } from "mongodb";
import type { Message, Quote, Thread } from "@/lib/types";
import { database, type MessageDoc } from "./db";
import { HttpError } from "./http";
import { date, fieldsOf, id, idOf, text } from "./input";
import { deletePassages } from "./passages";

const MAX_MESSAGES = 5000;
export const MAX_MESSAGE = 8000;

/**
 * Saves a discussion as the browser has it. Messages are only ever added: one that is already stored keeps its words,
 * whoever sends it again. Returns whether anything was new.
 */
export async function saveThread(userId: ObjectId, threadId: string, body: unknown) {
  const key = idOf(threadId);
  const input = fieldsOf(body);
  if (!Array.isArray(input.messages) || input.messages.length > MAX_MESSAGES) {
    throw new HttpError(400, "A discussion needs a list of messages.");
  }
  const now = new Date();
  const incoming = input.messages.map((message) => messageOf(message, now));
  const { threads, messages } = await database();
  await threads.updateOne(
    { userId, id: key },
    {
      $set: { title: text(input.title, 200) || "New discussion", syncedAt: now },
      $setOnInsert: { createdAt: date(input.createdAt) ?? now },
      $max: { updatedAt: date(input.updatedAt) ?? now },
    },
    { upsert: true },
  );
  const stored = await messages.find({ userId, threadId: key }, { projection: { id: 1 } }).toArray();
  const known = new Set(stored.map((message) => message.id));
  const added = incoming.filter((message) => !known.has(message.id));
  if (!added.length) return false;
  try {
    await messages.insertMany(
      added.map((message) => ({ _id: new ObjectId(), userId, threadId: key, ...message })),
      { ordered: false },
    );
  } catch (error) {
    // Another tab stored the same message a moment earlier.
    if (!(error instanceof MongoBulkWriteError && error.code === 11000)) throw error;
  }
  return true;
}

function messageOf(value: unknown, now: Date): Omit<MessageDoc, "_id" | "userId" | "threadId"> {
  const input = fieldsOf(value);
  const quotes: Quote[] = (Array.isArray(input.quotes) ? input.quotes : []).slice(0, 20).map((quote) => {
    const { noteId, excerpt, title, threadId } = fieldsOf(quote);
    return {
      noteId: id(noteId) ?? "",
      excerpt: text(excerpt, 1000),
      ...(title ? { title: text(title, 1000) } : {}),
      ...(id(threadId) ? { threadId: id(threadId)! } : {}),
    };
  });
  return {
    id: idOf(input.id),
    from: input.from === "echo" ? "echo" : "you",
    text: text(input.text, MAX_MESSAGE),
    ...(quotes.length && { quotes }),
    ...(input.question ? { question: text(input.question, 1000) } : {}),
    ...(input.outside === true && { outside: true }),
    at: date(input.at) ?? now,
  };
}

export async function deleteThread(userId: ObjectId, threadId: string) {
  const key = idOf(threadId);
  const { threads, messages } = await database();
  // The discussion goes first: an answer still being written checks for it before saving.
  await threads.deleteOne({ userId, id: key });
  await messages.deleteMany({ userId, threadId: key });
  await deletePassages(userId, "exchange", key);
}

export async function readThreads(userId: ObjectId): Promise<Thread[]> {
  const { threads, messages } = await database();
  const [threadDocs, messageDocs] = await Promise.all([
    threads.find({ userId }).toArray(),
    messages.find({ userId }).sort({ at: 1, _id: 1 }).toArray(),
  ]);
  const byThread = Map.groupBy(messageDocs, ({ threadId }) => threadId);
  return threadDocs.map((doc) => ({
    id: doc.id,
    title: doc.title,
    messages: (byThread.get(doc.id) ?? []).map(toMessage),
    createdAt: doc.createdAt.getTime(),
    updatedAt: doc.updatedAt.getTime(),
  }));
}

export function toMessage(doc: MessageDoc): Message {
  return {
    id: doc.id,
    from: doc.from,
    text: doc.text,
    ...(doc.quotes && { quotes: doc.quotes }),
    ...(doc.question && { question: doc.question }),
    ...(doc.outside && { outside: true }),
    at: doc.at.getTime(),
  };
}
