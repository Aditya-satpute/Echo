import "server-only";
import { randomUUID } from "node:crypto";
import { MongoServerError, ObjectId } from "mongodb";
import type { Message } from "@/lib/types";
import { database, type MessageDoc, type ThreadDoc } from "../db";
import { describeLibrary } from "@/lib/library";
import { env } from "../env";
import { GeminiError } from "../gemini";
import { HttpError } from "../http";
import { toMessage } from "../threads";
import type { Turn } from "./context";
import { VERBATIM } from "./memory";
import { plan as makePlan } from "./plan";
import { retrieve } from "./retrieve";
import { write } from "./write";

const LEASE_MS = 90_000;
const PER_MINUTE = 15;

const turnOf = ({ id, from, text, question, at }: MessageDoc): Turn => ({ id, from, text: [text, question].filter(Boolean).join("\n"), at });

/** Echo's answer to one message: found, assembled, written, checked and stored. */
export async function reply(userId: ObjectId, threadId: string, messageId: string): Promise<Message> {
  const { threads, messages } = await database();
  const answered = () => messages.findOne({ userId, threadId, replyTo: messageId });
  const earlier = await answered();
  if (earlier) return toMessage(earlier);
  env.geminiKey(); // Without one there is no answer, so don't start.
  await checkAllowance(userId);

  const lease = randomUUID();
  const now = new Date();
  const thread = await threads.findOneAndUpdate(
    { userId, id: threadId, $or: [{ replying: { $exists: false } }, { "replying.until": { $lt: now } }] },
    { $set: { replying: { lease, until: new Date(now.getTime() + LEASE_MS) } } },
  );
  if (!thread) {
    if (await threads.findOne({ userId, id: threadId }, { projection: { _id: 1 } })) throw new HttpError(409, "Echo is still answering.");
    throw new HttpError(404, "That discussion is not here.");
  }
  try {
    const stored = await answered(); // Finished between the first look and the lease.
    if (stored) return toMessage(stored);
    const doc = await compose(userId, thread, messageId);
    // Deleted while Echo was thinking: don't bring part of it back.
    if (!(await threads.findOne({ userId, id: threadId }, { projection: { _id: 1 } }))) throw new HttpError(404, "That discussion is not here.");
    await messages.insertOne(doc);
    return toMessage(doc);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      const stored = await answered();
      if (stored) return toMessage(stored);
    }
    throw error;
  } finally {
    await threads.updateOne({ userId, id: threadId, "replying.lease": lease }, { $unset: { replying: "" } });
  }
}

async function checkAllowance(userId: ObjectId) {
  const { messages } = await database();
  const since = (ms: number) =>
    messages.countDocuments({ userId, replyTo: { $exists: true }, at: { $gte: new Date(Date.now() - ms) } });
  const [minute, day] = await Promise.all([since(60_000), since(86_400_000)]);
  if (minute >= PER_MINUTE) throw new HttpError(429, "That’s a lot of questions at once. Give me a minute.");
  if (day >= env.dailyReplies()) throw new HttpError(429, "I’ve answered as much as I can today. Let’s go on tomorrow.");
}

async function compose(userId: ObjectId, thread: ThreadDoc, messageId: string): Promise<MessageDoc> {
  const { threads, messages, notes, folders } = await database();
  const started = Date.now();
  const time: Record<string, number> = {};
  const timed = async <T>(name: string, work: Promise<T>) => {
    const from = Date.now();
    try {
      return await work;
    } finally {
      time[name] = Date.now() - from;
    }
  };

  const question = await messages.findOne({ userId, threadId: thread.id, id: messageId, from: "you" });
  if (!question) throw new HttpError(404, "That message is not here.");
  // Everything the summary does not cover yet, and always the last few word for word.
  const newest = await messages
    .find({ userId, threadId: thread.id, at: { $lte: question.at }, id: { $ne: messageId } })
    .sort({ at: -1, _id: -1 })
    .limit(60)
    .toArray();
  const turns = newest.filter(({ at }, index) => index < VERBATIM || !thread.memory || at > thread.memory.through).reverse();
  const { memory } = thread;

  // Titles only, and needed whatever the plan says, so there is no reason to wait for it.
  const reading = Promise.all([
    notes.find({ userId, trashed: false }, { projection: { title: 1, folderId: 1, tags: 1, favorite: 1, updatedAt: 1 } }).sort({ updatedAt: -1 }).limit(5000).toArray(),
    folders.find({ userId }, { projection: { id: 1, name: 1, parentId: 1 } }).toArray(),
  ]);
  const [plan, [titles, tree]] = await Promise.all([
    timed("plan", makePlan(turnOf(question), turns.map(turnOf), memory?.summary)),
    reading,
  ]);
  const quoted = turns.filter(({ from }) => from === "echo").slice(-2).reverse().flatMap(({ quotes }) => quotes?.map(({ noteId }) => noteId) ?? []);
  const { evidence, unavailable } = await timed("retrieve", retrieve(userId, plan, {
    noteIds: [...new Set([...quoted, ...(memory?.noteIds ?? [])])].filter(Boolean),
    messageIds: [messageId, ...turns.map(({ id }) => id)],
  }));

  // The memory says which earlier messages matter. The messages themselves are what Echo reads and may quote.
  const inView = new Set(turns.map(({ id }) => id));
  const recalled = plan.needsHistory && memory ? memory.statements.map(({ messageId }) => messageId).filter((id) => !inView.has(id)) : [];
  const statements = recalled.length
    ? await messages.find({ userId, threadId: thread.id, id: { $in: recalled } }).sort({ at: 1 }).toArray()
    : [];

  const { answer, usage, packet, budget, tries } = await timed("write", write({
    question: turnOf(question),
    standalone: plan.standalone,
    // A question that stands alone still gets the last few messages, so Echo keeps its thread.
    turns: (plan.needsHistory ? turns : turns.slice(-4)).map(turnOf),
    background: plan.needsHistory && memory
      ? { summary: memory.summary, statements: statements.map(turnOf), openQuestions: memory.openQuestions }
      : null,
    library: describeLibrary(titles, tree, `${question.text} ${plan.standalone}`),
    evidence,
  })).catch((error) => {
    if (error instanceof GeminiError && error.status === 429) throw new HttpError(503, "Echo has reached today’s limit with Gemini.");
    throw error;
  });
  if (plan.topics) await threads.updateOne({ userId, id: thread.id }, { $set: { topics: plan.topics } });

  // Sizes and ids only. What people write stays out of the logs.
  console.log(JSON.stringify({
    event: "echo.reply", thread: thread.id, ms: Date.now() - started, time, model: usage.model, bases: answer.bases,
    tokens: { budget, estimate: packet.tokens, input: usage.input, output: usage.output, plan: plan.tokens },
    used: packet.used, left: packet.left, sources: packet.sources.size, cited: answer.quotes.length, dropped: answer.dropped, tries,
    ...(unavailable.length && { unavailable }),
  }));

  return {
    _id: new ObjectId(),
    userId,
    threadId: thread.id,
    id: randomUUID(),
    from: "echo",
    text: answer.text,
    ...(answer.quotes.length && { quotes: answer.quotes }),
    ...(answer.question && { question: answer.question }),
    ...(answer.outside && { outside: true }),
    at: new Date(Math.max(Date.now(), question.at.getTime() + 1)),
    replyTo: messageId,
  };
}
