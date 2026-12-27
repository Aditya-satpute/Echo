/** Something a retriever found. A chunk-based retriever can return several per note. */
export interface Candidate {
  noteId: string;
  title: string;
  /** The words to take a snippet from: the whole note now, one chunk later. */
  passage: string;
  score: number;
}

export type Source = "keyword" | "semantic";

export interface Ranked extends Candidate {
  sources: Source[];
  /** Every different passage that was found, best first. */
  passages: string[];
}

const CLOSE = 0.815;
const NEAR = 0.8;
const STANDS_OUT = 0.02;

/**
 * Vector search always finds a "nearest" note, even for nonsense, so this cuts the ones that are only least far.
 * A note stays if it is close, or fairly close and clearly above the rest of the field.
 *
 * Scores are Atlas's (1 + cosine) / 2, and gemini-embedding-001 packs them tightly: true matches scored 0.806 to 0.857,
 * nonsense up to 0.809 but level with everything else. Measure again after changing the model or its dimensions.
 */
export function relevant<T extends { score: number }>(candidates: T[]) {
  const middle = candidates[candidates.length >> 1]?.score ?? 0; // The list arrives sorted, best first.
  return candidates.filter(({ score }) => score >= CLOSE || (score >= NEAR && score - middle >= STANDS_OUT));
}

/** The usual constant. Larger values flatten the difference between first and tenth place. */
const K = 60;

/**
 * Reciprocal Rank Fusion: each list adds 1 / (K + position) to a note. Only positions count, because
 * keyword and vector scores are on scales that cannot be compared.
 */
export function fuse(lists: { source: Source; found: Candidate[] }[]): Ranked[] {
  const merged = new Map<string, Ranked>();
  for (const { source, found } of lists) {
    const seen = new Set<string>();
    for (const candidate of found) {
      const known = merged.get(candidate.noteId);
      if (known && !known.passages.includes(candidate.passage)) known.passages.push(candidate.passage);
      if (seen.has(candidate.noteId)) continue; // A later passage of a note already placed.
      seen.add(candidate.noteId);
      const score = 1 / (K + seen.size);
      if (known) {
        known.score += score;
        if (!known.sources.includes(source)) known.sources.push(source);
      } else {
        merged.set(candidate.noteId, { ...candidate, score, sources: [source], passages: [candidate.passage] });
      }
    }
  }
  return [...merged.values()].sort((a, b) => b.score - a.score);
}
