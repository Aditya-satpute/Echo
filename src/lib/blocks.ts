import type { StoredBlock } from "./types";

interface Inline {
  type?: string;
  text?: string;
  content?: unknown;
  props?: Record<string, unknown>;
}

function inlineText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(inlineText).join("");
  if (!content || typeof content !== "object") return "";
  const node = content as Inline & { rows?: { cells: unknown[] }[] };
  if (node.type === "tableContent" && node.rows) {
    return node.rows.map((row) => row.cells.map(inlineText).join(" ")).join("\n");
  }
  if (node.type === "noteLink") return String(node.props?.title ?? "");
  if (typeof node.text === "string") return node.text;
  return inlineText(node.content);
}

export function blocksToText(blocks: StoredBlock[]): string {
  const lines: string[] = [];
  const visit = (block: StoredBlock) => {
    const text = inlineText(block.content);
    const props = block.props ?? {};
    const extra = [props.caption, props.title, props.note].filter(
      (value): value is string => typeof value === "string" && value !== "",
    );
    const line = [text, ...extra].join(" ").trim();
    if (line) lines.push(line);
    block.children?.forEach(visit);
  };
  blocks.forEach(visit);
  return lines.join("\n");
}

export function blocksToLinks(blocks: StoredBlock[]): string[] {
  const ids = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    const node = value as Inline;
    if (node.type === "noteLink" && typeof node.props?.noteId === "string") {
      ids.add(node.props.noteId);
    }
    Object.values(value).forEach(visit);
  };
  visit(blocks);
  return [...ids];
}

/** Short constructors, used by the sample notes and by generated notes. */
export const p = (...content: unknown[]): StoredBlock => ({ type: "paragraph", content: inline(content) });
export const h = (text: string, level = 2): StoredBlock => ({ type: "heading", props: { level }, content: text });
export const li = (...content: unknown[]): StoredBlock => ({ type: "bulletListItem", content: inline(content) });
export const todo = (text: string, checked = false): StoredBlock => ({
  type: "checkListItem",
  props: { checked },
  content: text,
});
export const quote = (text: string): StoredBlock => ({ type: "quote", content: text });
export const callout = (text: string, icon = "💡"): StoredBlock => ({ type: "callout", props: { icon }, content: text });
export const noteLink = (noteId: string, title: string) => ({ type: "noteLink", props: { noteId, title } });

function inline(parts: unknown[]) {
  return parts.map((part) => (typeof part === "string" ? { type: "text", text: part, styles: {} } : part));
}
