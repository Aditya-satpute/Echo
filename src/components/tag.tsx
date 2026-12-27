import type { ReactNode } from "react";

const COLOURS = 8;

/** A tag keeps its colour everywhere, because the colour comes from its name. */
export function Tag({ name, children }: { name: string; children?: ReactNode }) {
  let hash = 0;
  for (const letter of name) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193) >>> 0;
  return (
    <span className="tag" data-colour={(hash >>> 8) % COLOURS}>
      {children ?? <span className="truncate">{name}</span>}
    </span>
  );
}
