import { numbersIn } from "@/lib/quoted";
import type { Combined } from "@/lib/types";
import type { Reading } from "./groups";

const KINDS = ["heading", "paragraph", "bullet", "todo", "quote"] as const;

/** What Gemini is asked to return. */
export interface NoteDraft {
  title: string;
  blocks: { kind: (typeof KINDS)[number]; text: string; from: number[] }[];
}

/** Share of a block's four-word runs that are already in the notes. Near 1 means it was pasted. */
export function copied(blocks: { kind: string; text: string }[], notes: Reading[]) {
  const runs = (text: string) => {
    const words = text.toLowerCase().match(/[\p{L}\p{N}’']+/gu) ?? [];
    return words.slice(3).map((_, index) => words.slice(index, index + 4).join(" "));
  };
  const known = new Set(notes.flatMap(({ text }) => runs(text)));
  const written = blocks.filter(({ kind }) => kind !== "quote" && kind !== "heading").flatMap(({ text }) => runs(text));
  return written.length ? written.filter((run) => known.has(run)).length / written.length : 0;
}

/**
 * Keeps the blocks that name a real source and bring no numbers of their own, and drops headings left with nothing
 * under them. `missing` lists notes the text never drew on, by number.
 */
export function checkDraft(draft: NoteDraft, notes: Reading[]) {
  let dropped = 0;
  const used = new Set<number>();
  const kept = (draft.blocks ?? []).filter(({ kind, text, from }) => {
    if (!text?.trim() || !KINDS.includes(kind)) return false;
    if (kind === "heading") return true;
    const sources = (from ?? []).filter((number) => notes[number - 1]);
    const said = sources.map((number) => `${notes[number - 1].title} ${notes[number - 1].text}`).join(" ");
    if (!sources.length || numbersIn(text).some((number) => !said.includes(number))) {
      dropped++;
      return false;
    }
    sources.forEach((number) => used.add(number));
    return true;
  });
  const blocks: Combined["blocks"] = kept
    .filter(({ kind }, index) => kind !== "heading" || (kept[index + 1] && kept[index + 1].kind !== "heading"))
    .map(({ kind, text }) => ({ kind, text: text.trim().replace(/^#+\s*|^[-•]\s+/, "").slice(0, 3000) }));
  return {
    note: { title: (draft.title ?? "").trim().slice(0, 120), blocks },
    dropped,
    missing: notes.flatMap((_, index) => (used.has(index + 1) ? [] : [index + 1])),
    copied: copied(blocks, notes),
  };
}
