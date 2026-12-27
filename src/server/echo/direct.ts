import "server-only";
import { randomUUID } from "node:crypto";
import type { Message } from "@/lib/types";
import { isReachable } from "../db";
import { HttpError } from "../http";
import { date, fieldsOf, id, idOf, text } from "../input";
import type { Turn } from "./context";
import { priorityOf } from "./evidence";
import { write } from "./write";

/** For the whole server, since without the database nobody can be told apart. */
const PER_MINUTE = 20;
let recent: number[] = [];

const list = (value: unknown, most: number) => (Array.isArray(value) ? value.slice(0, most).map(fieldsOf) : []);

/**
 * Answers from what the browser sends, for when the database can't be reached. Notes live in the browser too, so Echo
 * can still talk about them, with less memory and only word search. Refuses while the database works, because there the
 * person is known and limited.
 */
export async function replyDirectly(body: unknown): Promise<Message> {
  if (await isReachable()) throw new HttpError(409, "The database is back.");
  const now = Date.now();
  recent = recent.filter((at) => now - at < 60_000);
  if (recent.length >= PER_MINUTE) throw new HttpError(429, "That’s a lot of questions at once. Give me a minute.");
  recent.push(now);

  const input = fieldsOf(body);
  const turns: Turn[] = list(input.turns, 12).map((turn) => ({
    id: idOf(turn.id), from: turn.from === "echo" ? "echo" : "you", text: text(turn.text, 8000), at: date(turn.at) ?? new Date(),
  }));
  const question = turns.pop();
  if (!question || question.from !== "you" || !question.text) throw new HttpError(400, "There is nothing to answer.");
  const notes = list(input.notes, 12);
  const { answer, usage, tries } = await write({
    question,
    standalone: question.text,
    turns,
    background: null,
    library: text(input.library, 12_000),
    evidence: notes.map((note, index) => {
      const at = date(note.updatedAt) ?? new Date();
      return {
        kind: "note", parentId: id(note.id) ?? "", title: text(note.title, 1000), text: text(note.text, 8000), at,
        priority: priorityOf({ relevance: 1 - index / notes.length, at }),
      };
    }),
  });
  console.log(JSON.stringify({ event: "echo.direct", ms: Date.now() - now, model: usage.model, input: usage.input, bases: answer.bases, dropped: answer.dropped, tries }));
  const { text: said, quotes, question: next, outside } = answer;
  return { id: randomUUID(), from: "echo", text: said, ...(quotes.length && { quotes }), ...(next && { question: next }), ...(outside && { outside }), at: Date.now() };
}
