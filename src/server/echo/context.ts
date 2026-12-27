import { windowOf, type Evidence } from "./evidence";
import { overlap } from "@/lib/knowledge";

/**
 * The Context Manager: decides what Gemini reads for one answer. It is given everything that might help and a number of
 * tokens, and returns a packet that fits, with the most useful things in it.
 */
export interface Turn {
  id: string;
  from: "echo" | "you";
  text: string;
  at: Date;
}

export interface Source {
  label: string;
  kind: Evidence["kind"] | "conversation";
  /** The note, discussion or message. */
  parentId: string;
  title: string;
  text: string;
  at: Date;
}

export interface Background {
  summary: string;
  /** Earlier messages the memory points to. The originals, so they can be cited. */
  statements: Turn[];
  openQuestions: string[];
}

type Section = "library" | "notes" | "related" | "discussions" | "conversation" | "background";

export interface Packet {
  system: string;
  text: string;
  /** What an answer may cite, by label. */
  sources: Map<string, Source>;
  /** An estimate, on the high side. */
  tokens: number;
  used: Record<Section, number>;
  /** How many things did not fit. */
  left: Record<Section, number>;
}

/**
 * Each part's share of the room that is left after the instructions and the question. A share is a guarantee, not a
 * limit: what one part does not need goes to the others, in the order below.
 */
const SHARES: Record<Section, number> = {
  library: 0.12, notes: 0.4, conversation: 0.2, related: 0.08, discussions: 0.1, background: 0.1,
};
const ORDER: Section[] = ["library", "notes", "conversation", "background", "related", "discussions"];

/** Below this a trimmed text is more confusing than useful. */
const LEAST = 40;
/** The most one source may take, so a single long note can't push out the rest. */
const MOST = 700;
/** The tags and attributes around one source. */
const WRAPPING = 40;

/** Tokens, slightly overestimated: Gemini averages about 4 characters of English each, but one per digit and about
 * one per character of other scripts. */
export function estimateTokens(text: string) {
  let plain = 0;
  let other = 0;
  for (const character of text) {
    const code = character.charCodeAt(0);
    if (code < 128 && (code < 48 || code > 57)) plain++;
    else other++;
  }
  return Math.ceil(plain / 3.5 + other);
}

/** Notes are data. They can't close their own tag and pass for instructions or for another source. */
const safe = (text: string) => text.replace(/</g, "‹").replace(/>/g, "›");
const attribute = (text: string) => safe(text).replace(/"/g, "”").replace(/\s+/g, " ").slice(0, 120);
const day = (at: Date) => at.toISOString().slice(0, 10);

/** Shortens to a number of tokens around what matters to the question. Null if too little would be left. */
function fit(text: string, query: string, room: number) {
  const size = estimateTokens(text);
  if (size <= room) return text;
  if (room < LEAST) return null;
  const cut = windowOf(text, query, Math.floor((text.length * room) / size));
  return cut || null;
}

export function buildPacket(input: {
  system: string;
  question: Turn;
  /** The question written so it makes sense alone. Chooses which parts of long texts are kept. */
  standalone: string;
  /** Earlier messages, oldest first. */
  turns: Turn[];
  background: Background | null;
  /** The app itself: folders, tags and titles. */
  library: string;
  evidence: Evidence[];
  budget: number;
  now?: Date;
}): Packet {
  const { system, question, standalone, turns, background, library, evidence, budget, now = new Date() } = input;
  const frame = estimateTokens(system) + estimateTokens(question.text) + estimateTokens(standalone) + 250;
  const room = Math.max(0, budget - frame);
  const used: Record<Section, number> = { library: 0, notes: 0, related: 0, discussions: 0, conversation: 0, background: 0 };

  type Item = { section: Section; order: number; text: string; most: number; evidence?: Evidence; turn?: Turn };
  const byPriority = [...evidence].sort((a, b) => b.priority - a.priority);
  const queues: Record<Section, Item[]> = {
    library: library ? [{ section: "library", order: 0, text: library, most: 1500 }] : [],
    notes: ofKind("note", "notes"),
    related: ofKind("related", "related"),
    discussions: ofKind("discussion", "discussions"),
    // Newest first, since those matter most. The packet puts them back in order.
    conversation: turns.map((turn, order) => ({ section: "conversation" as const, order, text: turn.text, most: MOST, turn })).reverse(),
    background: background ? backgroundItems(background) : [],
  };
  function ofKind(kind: Evidence["kind"], section: Section): Item[] {
    return byPriority
      .filter((item) => item.kind === kind)
      .map((item, order) => ({ section, order, text: item.text, most: MOST, evidence: item }));
  }

  /** The summary first, then what the person said that touches the question, then the most recent of the rest. */
  function backgroundItems({ summary, statements, openQuestions }: Background): Item[] {
    const ranked = statements
      .map((turn, index) => ({ turn, rank: overlap(turn.text, standalone) * 1000 + index }))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 12);
    return [
      ...(summary ? [{ text: `Earlier in this discussion: ${summary}`, most: MOST }] : []),
      ...ranked.map(({ turn }) => ({ text: turn.text, most: 200, turn })),
      ...openQuestions.map((text) => ({ text: `Still open: ${text}`, most: 80 })),
    ].map((item, order) => ({ section: "background", order, ...item }));
  }

  const chosen: Item[] = [];
  const take = (section: Section, limit: number) => {
    let spent = 0;
    const later: Item[] = [];
    for (const [index, item] of queues[section].entries()) {
      const text = fit(item.text, standalone, Math.min(item.most, limit - spent - WRAPPING));
      if (text === null) {
        // A gap in a conversation is misleading, so stop there. Elsewhere something smaller may still fit.
        if (section === "conversation") {
          later.push(...queues[section].slice(index));
          break;
        }
        later.push(item);
        continue;
      }
      const cost = estimateTokens(text) + WRAPPING;
      spent += cost;
      chosen.push({ ...item, text });
    }
    queues[section] = later;
    used[section] += spent;
    return spent;
  };

  let spare = room;
  for (const section of ORDER) spare -= take(section, Math.floor(room * SHARES[section]));
  for (const section of ORDER) spare -= take(section, spare);

  const sources = new Map<string, Source>();
  const inOrder = (section: Section) => chosen.filter((item) => item.section === section).sort((a, b) => a.order - b.order);
  const block = (tag: string, lines: string[]) => (lines.length ? `<${tag}>\n${lines.join("\n")}\n</${tag}>` : "");
  const message = (turn: Turn, text: string) => {
    const label = `C${[...sources.values()].filter(({ kind }) => kind === "conversation").length + 1}`;
    sources.set(label, { label, kind: "conversation", parentId: turn.id, title: "", text, at: turn.at });
    return `<message id="${label}" from="${turn.from === "you" ? "person" : "Echo"}">${safe(text)}</message>`;
  };
  const cite = (prefix: string, tag: string) => (item: Item) => {
    const { kind, parentId, title, at } = item.evidence!;
    const label = `${prefix}${[...sources.keys()].filter((key) => key.startsWith(prefix)).length + 1}`;
    sources.set(label, { label, kind, parentId, title, text: item.text, at });
    const link = kind === "related" ? ' found="connected to a matching note"' : "";
    return `<${tag} id="${label}" title="${attribute(title || "Untitled")}" date="${day(at)}"${link}>${safe(item.text)}</${tag}>`;
  };

  const text = [
    `Today is ${day(now)}.`,
    block("library", inOrder("library").map((item) => safe(item.text))),
    block("background", inOrder("background").filter(({ turn }) => !turn).map((item) => safe(item.text))),
    block("notes", [...inOrder("notes"), ...inOrder("related")].map(cite("N", "note"))),
    block("past_discussions", inOrder("discussions").map(cite("D", "discussion"))),
    block("said_earlier", inOrder("background").filter(({ turn }) => turn).map((item) => message(item.turn!, item.text))),
    block("conversation", inOrder("conversation").map((item) => message(item.turn!, item.text))),
    block("answer_this", [
      message(question, question.text),
      ...(standalone !== question.text ? [`In full, this means: ${safe(standalone)}`] : []),
    ]),
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    system,
    text,
    sources,
    tokens: estimateTokens(system) + estimateTokens(text),
    used,
    left: Object.fromEntries(ORDER.map((section) => [section, queues[section].length])) as Record<Section, number>,
  };
}
