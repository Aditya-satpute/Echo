import { overlap } from "@/lib/knowledge";

/** Something the person wrote or said that may help to answer. */
export interface Evidence {
  /** related: reached through another note rather than through the question. */
  kind: "note" | "related" | "discussion";
  /** The note or discussion it comes from. */
  parentId: string;
  title: string;
  /** Always an exact slice of the original. */
  text: string;
  at: Date;
  /** 0 to 1. Decides what goes in first when there is not room for everything. */
  priority: number;
}

const DAY = 86_400_000;

/** Mostly how well it fits the question, then a little for how much it matters to the person and how fresh it is. */
export function priorityOf(signals: { relevance: number; importance?: number; at: Date; now?: Date }) {
  const age = Math.max(0, ((signals.now ?? new Date()).getTime() - signals.at.getTime()) / DAY);
  return 0.75 * signals.relevance + 0.15 * (signals.importance ?? 0) + 0.1 * Math.exp(-age / 90);
}

function shingles(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < 3) return new Set([words.join(" ")]);
  return new Set(words.slice(2).map((word, index) => `${words[index]} ${words[index + 1]} ${word}`));
}

/** Keeps the best of any that say the same thing: copies, combined notes, overlapping parts of one note. */
export function withoutRepeats(evidence: Evidence[]) {
  const kept: { item: Evidence; parts: Set<string> }[] = [];
  for (const item of [...evidence].sort((a, b) => b.priority - a.priority)) {
    const parts = shingles(item.text);
    const repeated = kept.some(({ parts: other }) => {
      const [small, large] = parts.size < other.size ? [parts, other] : [other, parts];
      let shared = 0;
      for (const part of small) if (large.has(part)) shared++;
      // Only a repeat if this one adds little: a longer note that contains a short one still says more.
      return shared / parts.size >= 0.8;
    });
    if (!repeated) kept.push({ item, parts });
  }
  return kept.map(({ item }) => item);
}

/** The stretch of a text, at most `max` characters, that has most to do with the question. */
export function windowOf(text: string, query: string, max: number) {
  if (text.length <= max) return text;
  const sentences = [...text.matchAll(/[^.!?\n]+(?:[.!?]+|\n+|$)/g)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    score: overlap(match[0], query),
  }));
  if (!sentences.length) return text.slice(0, max).trim();
  let first = sentences.reduce((best, sentence, index) => (sentence.score > sentences[best].score ? index : best), 0);
  let last = first;
  if (sentences[first].end - sentences[first].start > max) {
    return text.slice(sentences[first].start, sentences[first].start + max).trim();
  }
  // Grow towards whichever neighbour fits, preferring the one that says more about the question.
  for (;;) {
    const before = sentences[first - 1];
    const after = sentences[last + 1];
    const fitsBefore = before && sentences[last].end - before.start <= max;
    const fitsAfter = after && after.end - sentences[first].start <= max;
    if (!fitsBefore && !fitsAfter) break;
    if (fitsAfter && (!fitsBefore || after.score >= before.score)) last++;
    else first--;
  }
  return text.slice(sentences[first].start, sentences[last].end).trim();
}
