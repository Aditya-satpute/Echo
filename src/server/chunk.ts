/** Characters, about 400 tokens: enough to hold a thought, small enough that one idea sets the vector. */
export const CHUNK = 1600;
const OVERLAP = 200;

/**
 * Splits text at paragraphs, then sentences, then anywhere. Every chunk is an exact slice of the text, so whether it is
 * still current can be checked by looking for it in the note. Neighbours overlap, so a thought on a border is whole in one.
 */
export function chunk(text: string): string[] {
  if (text.length <= CHUNK) return text.trim() ? [text] : [];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK);
    if (end < text.length) end = start + breakAt(text.slice(start, end));
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    // Step back to the start of a sentence or word within the overlap.
    const tail = text.slice(end - OVERLAP, end);
    const boundary = tail.search(/(?<=[.!?]\s|\n)\S/);
    const space = tail.search(/(?<=\s)\S/);
    start = end - OVERLAP + (boundary > 0 ? boundary : Math.max(0, space));
  }
  return chunks;
}

function breakAt(window: string) {
  const least = window.length / 2;
  for (const mark of [/\n/g, /[.!?]\s/g, /\s/g]) {
    let last = 0;
    for (const match of window.matchAll(mark)) last = match.index + match[0].length;
    if (last > least) return last;
  }
  return window.length;
}
