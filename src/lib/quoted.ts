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

/** Numbers of two digits or more, the detail a model is most likely to make up. */
export const numbersIn = (text: string) => text.match(/\d[\d.,:]*\d/g) ?? [];
