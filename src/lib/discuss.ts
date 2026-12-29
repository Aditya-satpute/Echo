import { checkGeminiKey, Declined } from "./ask-server";
import { titleOf } from "./format";
import { askEcho, searchNotes, type EchoPrompt } from "./knowledge";
import { describeLibrary } from "./library";
import { relatedTo } from "./relations";
import { useStore } from "./store";
import type { Message } from "./types";
import { useUi } from "./ui-store";

/** Opens a discussion with Echo's question already asked. Returns the thread id. */
export function startDiscussion(prompt: Pick<EchoPrompt, "text" | "quotes">) {
  const { createThread, addMessage } = useStore.getState();
  const id = createThread();
  addMessage(id, { from: "echo", text: prompt.text, quotes: prompt.quotes });
  return id;
}

export function startDiscussionAbout(noteId: string) {
  const { notes, study } = useStore.getState();
  const nearest = relatedTo(notes, study, noteId)[0];
  const title = titleOf(notes[noteId]);
  return startDiscussion({
    text: nearest
      ? `Let’s talk about “${title}”. It connects to “${titleOf(nearest.note)}”. ${nearest.relation.why ?? "You linked them yourself."} What do you make of that?`
      : `Let’s talk about “${title}”. What made you write it down?`,
    quotes: [],
  });
}

async function send(path: string, method: string, body: unknown) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.ok) return response.json();
  checkGeminiKey(response);
  const { error } = await response.json().catch(() => ({ error: "" }));
  if (response.status === 409 || response.status === 429) throw new Declined(error);
  throw new Error(`${path}: ${response.status} ${error}`);
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks for the answer, waiting if another tab already asked for it. */
async function answerFrom(threadId: string, messageId: string): Promise<Message> {
  for (let tries = 0; ; tries++) {
    try {
      return await send(`threads/${threadId}/reply`, "POST", { messageId });
    } catch (error) {
      if (!(error instanceof Declined) || !error.message.includes("still answering") || tries === 10) throw error;
      await pause(3000);
    }
  }
}

/** The notes that share the most words with the end of the discussion, then the latest ones. */
async function answerFromHere(threadId: string): Promise<Message> {
  const { threads, notes, folders } = useStore.getState();
  const turns = threads[threadId].messages.slice(-12).map(({ id, from, text, question, at }) => ({
    id, from, at, text: [text.replace(/\s*\[\d+\]/g, ""), question].filter(Boolean).join("\n"),
  }));
  while (turns.at(-1)?.from === "echo") turns.pop();
  const said = turns.filter(({ from }) => from === "you").slice(-2).map(({ text }) => text).join(" ");
  const live = Object.values(notes).filter(({ trashedAt }) => !trashedAt);
  const picked = new Set([
    ...searchNotes(notes, said, 9).map(({ note }) => note),
    ...live.toSorted((a, b) => b.updatedAt - a.updatedAt),
  ]);
  return send("echo", "POST", {
    turns,
    notes: [...picked].slice(0, 12).map(({ id, title, text, updatedAt }) => ({ id, title, text: text.slice(0, 8000), updatedAt })),
    library: describeLibrary(live, Object.values(folders), said),
  });
}

/**
 * Has Echo answer the last thing the person said, and adds the answer to the discussion. Asking twice is safe: the
 * server keeps one answer per message. Without the database Echo answers from the notes in this browser, and without
 * Gemini it can only quote notes that share words. If the server has no Gemini key, the message stays unanswered, so it can
 * be asked again once there is one.
 */
export async function answerLast(threadId: string) {
  const { threads, notes, study, addMessage } = useStore.getState();
  const thread = threads[threadId];
  const question = thread?.messages.findLast(({ from }) => from === "you");
  if (!thread || !question) return;
  useUi.getState().set({ keyMissing: false });
  try {
    // The regular sync waits for a pause. Echo needs the message now.
    await send(`threads/${threadId}`, "PUT", thread);
    addMessage(threadId, await answerFrom(threadId, question.id));
  } catch (error) {
    if (error instanceof Declined) {
      if (useUi.getState().keyMissing) return; // Already told.
      useUi.getState().notify(error.message);
      return;
    }
    console.warn("Answering from the notes in this browser.", String(error));
    try {
      addMessage(threadId, await answerFromHere(threadId));
      return;
    } catch (second) {
      if (second instanceof Declined && !second.message.includes("database is back")) {
        if (useUi.getState().keyMissing) return;
        useUi.getState().notify(second.message);
        return;
      }
      console.warn("Gemini can't be reached either.", String(second));
    }
    const answer = await askEcho(notes, study, question.text);
    addMessage(threadId, { from: "echo", ...answer, text: `I can’t reach the part of me that thinks right now, so I only matched words. Try again in a minute. ${answer.text}` });
  }
}
