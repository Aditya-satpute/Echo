import { isQuoted } from "@/lib/quoted";
import type { Group, Tie } from "@/lib/types";

export interface Reading {
  id: string;
  title: string;
  text: string;
}

/** What Gemini is asked to return. Notes go by number. */
export interface GroupDraft {
  groups: {
    title: string;
    similarity: string;
    connections: { a: number; b: number; why: string; quote_a: string; quote_b: string; strength: number }[];
  }[];
}

/** Gemini rates from 1 to 3. A 1 is a shared word or a broad theme, which is not a connection. */
const WEAK = 1;

/** The sets of notes that are joined by a chain of connections, largest first. */
function partsOf(ties: Tie[]) {
  let parts: Tie[][] = [];
  const touches = (part: Tie[], { a, b }: Tie) => part.some((tie) => [tie.a, tie.b].some((id) => id === a || id === b));
  for (const tie of ties) {
    const joined = parts.filter((part) => touches(part, tie));
    parts = [...parts.filter((part) => !joined.includes(part)), [...joined.flat(), tie]];
  }
  return parts.sort((x, y) => y.length - x.length);
}

/**
 * Keeps a connection only if both quotes are really in their notes and Gemini did not call it weak. A note belongs to
 * one group, the first that proves a claim to it. If a group falls into parts with nothing between them, only the largest
 * keeps the title, since it can't be true of them all. `split` lists the numbers of the notes in each part.
 */
export function checkGroups(draft: GroupDraft, notes: Reading[]): { groups: Group[]; dropped: number; split: number[][] } {
  const owner = new Map<string, number>();
  const pairs = new Set<string>();
  let dropped = 0;
  const split: number[][] = [];
  const groups = (draft.groups ?? []).flatMap(({ title, similarity, connections }, index) => {
    const ties: Tie[] = [];
    for (const { a, b, why, quote_a, quote_b, strength } of connections ?? []) {
      const [one, two] = [notes[a - 1], notes[b - 1]];
      const pair = [a, b].sort((x, y) => x - y).join();
      const proven =
        one && two && one !== two && !pairs.has(pair) && why?.trim() && strength > WEAK &&
        isQuoted(quote_a ?? "", one.text) && isQuoted(quote_b ?? "", two.text) &&
        [one, two].every(({ id }) => (owner.get(id) ?? index) === index);
      if (!proven) {
        dropped++;
        continue;
      }
      pairs.add(pair);
      owner.set(one.id, index).set(two.id, index);
      ties.push({
        a: one.id, b: two.id, why: why.trim().slice(0, 240), quotes: [quote_a.trim().slice(0, 240), quote_b.trim().slice(0, 240)],
        strength: Math.min(1, strength / 3),
      });
    }
    const name = title?.trim().replace(/[.:]$/, "");
    if (!ties.length || !name) return [];
    const [main, ...rest] = partsOf(ties);
    if (rest.length) {
      dropped += rest.flat().length;
      split.push(...[main, ...rest].map((part) => [...new Set(part.flatMap(({ a, b }) => [a, b]))].map((id) => notes.findIndex((note) => note.id === id) + 1)));
    }
    return [{ id: main.map(({ a, b }) => a + b).sort()[0], title: name.slice(0, 60), similarity: (similarity ?? "").trim().replace(/\.$/, "").slice(0, 120), ties: main }];
  });
  return { groups, dropped, split };
}
