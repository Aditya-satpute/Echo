import type { Quote } from "@/lib/types";
import type { Source } from "./context";

/** Where a part of an answer comes from, which decides how it is checked. */
export type Basis =
  /** Something the person wrote or said. Needs an exact quote. */
  | "notes"
  /** Their folders, tags and titles, from the overview of the app. */
  | "app"
  /** Echo's own side of a conversation: who it is, a greeting, sympathy, saying that something isn't in the notes. */
  | "talk"
  /** Common knowledge. Allowed, but always marked as not theirs. */
  | "general";

/** What Gemini is asked to return. */
export interface Draft {
  parts: { basis: Basis; text: string; support?: { source: string; quote: string }[] }[];
  question?: string;
}

export interface Grounded {
  text: string;
  quotes: Quote[];
  question?: string;
  /** Some of it is general knowledge. */
  outside?: true;
  /** What was kept, for the logs. */
  bases: Basis[];
  /** Parts removed because nothing backs them. */
  dropped: number;
}

export const NOTHING_FOUND = "I couldn’t find anything about this in your notes or our discussions. Tell me a little more, and we can think it through together.";

const plain = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Whether the words really are in the source. Punctuation, case and a "…" in the middle are forgiven; words are not. */
export function isQuoted(quote: string, source: string) {
  const text = ` ${plain(source)} `;
  const pieces = quote.split(/…|\.{3}/).map(plain).filter(Boolean);
  if (!pieces.length) return false;
  const whole = pieces.join(" ");
  if (whole.length < 8 && whole !== text.trim()) return false; // "the" is in everything.
  return pieces.every((piece) => text.includes(` ${piece} `));
}

const numbers = (text: string) => text.match(/\d[\d.,:]*\d/g) ?? [];

/**
 * Checks each part by where it says it comes from. A claim about the person needs a source that was really sent and a
 * quote that is really in it. Numbers must come from what was sent, except in general knowledge, which is marked.
 * Labels become [1], [2] with a matching list of quotes.
 */
export function ground(draft: Draft, sources: Map<string, Source>, read = ""): Grounded {
  const quotes: Quote[] = [];
  const numberOf = new Map<string, number>();
  const cite = (source: Source, quote: string) => {
    const known = numberOf.get(source.parentId);
    if (known) return known;
    quotes.push({
      noteId: source.kind === "discussion" ? "" : source.parentId,
      excerpt: quote.trim().replace(/^["“]|["”]$/g, "").slice(0, 400),
      title: source.title,
      ...(source.kind === "discussion" && { threadId: source.parentId }),
    });
    numberOf.set(source.parentId, quotes.length);
    return quotes.length;
  };

  const kept: string[] = [];
  const bases: Basis[] = [];
  let dropped = 0;
  for (const { basis, text: written, support = [] } of draft.parts ?? []) {
    // Labels belong in `support`. Any written into the text would mean nothing to the person.
    const text = (written ?? "").replace(/\s*[[(](?:[NDC]\d+(?:,\s*)?)+[\])]/g, "").replace(/\s*\[\d+\]/g, "").trim();
    if (!text) continue;
    const backed = support.flatMap(({ source, quote }) => {
      const found = sources.get(source);
      return found && isQuoted(quote, found.text) ? [{ source: found, quote }] : [];
    });
    const claim = basis === "notes" || !["app", "talk", "general"].includes(basis);
    const allowed = claim ? backed.map(({ source }) => `${source.text} ${source.title} ${source.at.toISOString()}`).join(" ") : read;
    const invented = basis !== "general" && numbers(text).some((number) => !allowed.includes(number));
    if (invented || (claim && !backed.length)) {
      dropped++;
      continue;
    }
    // Only claims about the person carry citations. Beside anything else one would mislead.
    const marks = claim
      ? [...new Set(backed.filter(({ source }) => source.kind !== "conversation").map(({ source, quote }) => cite(source, quote)))]
      : [];
    kept.push(marks.length ? `${text} ${marks.map((mark) => `[${mark}]`).join("")}` : text);
    bases.push(claim ? "notes" : basis);
  }

  // One question at a time.
  const question = kept.at(-1)?.replace(/(\s*\[\d+\])+$/, "").endsWith("?") ? "" : draft.question?.trim();
  return {
    text: kept.join("\n\n") || NOTHING_FOUND,
    quotes,
    ...(question && question.endsWith("?") && question.length <= 300 && { question }),
    ...(bases.includes("general") && { outside: true as const }),
    bases,
    dropped,
  };
}
