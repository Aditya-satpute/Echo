import { useEffect, useRef, useState } from "react";
import { askServer, Declined } from "./ask-server";
import { h, li, noteLink, p, quote, todo } from "./blocks";
import { plural, titleOf } from "./format";
import { readable } from "./relations";
import { useStore } from "./store";
import type { Combined, StoredBlock } from "./types";

/** The server has the same limits. */
export const MOST_COMBINED = 10;
const MAX_TEXT = 12_000;

const BLOCKS: Record<Combined["blocks"][number]["kind"], (text: string) => StoredBlock> = {
  heading: (text) => h(text), paragraph: (text) => p(text), bullet: (text) => li(text), todo: (text) => todo(text), quote,
};

/** Has Echo write one new note out of several. The notes themselves stay as they are. Returns the new note's id. */
async function combineNotes(ids: string[], signal: AbortSignal) {
  const { notes, createNote } = useStore.getState();
  const sources = ids.map((id) => notes[id]).filter(Boolean);
  const { title, blocks } = await askServer<Combined>("combine", {
    notes: sources.map((note) => ({ id: note.id, title: note.title, text: readable(note).slice(0, MAX_TEXT), updatedAt: note.updatedAt })),
  }, signal);
  signal.throwIfAborted();
  const folders = new Set(sources.map((note) => note.folderId));
  return createNote({
    title: title || sources.map(titleOf).join(" + "),
    icon: "🧩",
    folderId: folders.size === 1 ? sources[0].folderId : null,
    tags: [...new Set(sources.flatMap((note) => note.tags))].slice(0, 8),
    content: [
      ...blocks.map(({ kind, text }) => BLOCKS[kind](text)),
      p("Made from: ", ...sources.flatMap((note, index) => [...(index ? [", "] : []), noteLink(note.id, titleOf(note))])),
    ],
  });
}

/** Combining takes some seconds. Leaving the place it was asked from calls it off. */
export function useCombine(onDone: (noteId: string) => void) {
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState("");
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const combine = async (ids: string[]) => {
    if (writing) return;
    setProblem(ids.length > MOST_COMBINED ? `Echo can combine up to ${MOST_COMBINED} notes at once. You chose ${plural(ids.length, "note")}.` : "");
    if (ids.length > MOST_COMBINED) return;
    const stopper = new AbortController();
    running.current = stopper;
    setWriting(true);
    try {
      onDone(await combineNotes(ids, stopper.signal));
    } catch (error) {
      if (stopper.signal.aborted) return;
      console.warn("Combining failed.", String(error));
      setProblem(error instanceof Declined ? error.message : "Echo couldn’t write this right now. Your notes are unchanged. Try again in a minute.");
    }
    setWriting(false);
  };
  return { combine, writing, problem };
}
