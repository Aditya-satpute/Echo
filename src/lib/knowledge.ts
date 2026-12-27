/**
 * The seam between the interface and "understanding".
 *
 * Everything the UI knows about meaning (search, relations, what Echo says)
 * goes through the functions exported here. They run in the browser on word
 * statistics (TF-IDF). The search dialog shows `searchNotes` at once, then the
 * server's keyword and meaning search (src/server/search.ts) takes over. When
 * RAG and an LLM arrive, replace the other bodies and keep the signatures.
 */
import type { Message, Note, Quote, Relation, SearchHit } from "./types";

const STOP = new Set(
  `a about above after again all also always am an and any are as at be because been before being below between both but by can cannot could did do does doing don done down during each even ever every few first for from further get gets getting go goes going got had has have having he her here hers him his how i if in into is it its itself just keep know less let like look made make makes making many may maybe me mean might mine more most much must my myself need never new no nor not nothing now of off often on once one only or other our out over own people put rather really same say says see she should since so some something still such take than that the their them then there these they thing things think this those though through thing to too two under until up us use used very want was way we well went were what when where whether which while who why will with without would yes yet you your yours day today time lot back every last week note notes echo tell situation another ones happens happen part parts leaves leave left gives give`
    .split(/\s+/),
);

function stem(word: string) {
  if (word.length < 5) return word;
  return word
    .replace(/(ies)$/, "y")
    .replace(/(ing|edly|ed|ly|ness|ment|ions|ion|es|s)$/, "")
    .replace(/(.)\1$/, "$1")
    .replace(/e$/, "");
}

function words(text: string) {
  return (text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f’']/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (word) => word.length > 2 && !STOP.has(word),
  );
}

interface Entry {
  note: Note;
  weights: Map<string, number>;
}

interface Index {
  entries: Map<string, Entry>;
  idf: Map<string, number>;
  /** Most common written form of each stem, for display. */
  surface: Map<string, string>;
}

let cached: { key: Record<string, Note>; index: Index } | null = null;

function buildIndex(notes: Record<string, Note>): Index {
  if (cached?.key === notes) return cached.index;

  const live = Object.values(notes).filter((note) => !note.trashedAt);
  const forms = new Map<string, Map<string, number>>();
  const documentCount = new Map<string, number>();
  const raw = live.map((note) => {
    const counts = new Map<string, number>();
    const add = (text: string, weight: number) => {
      for (const word of words(text)) {
        const key = stem(word);
        counts.set(key, (counts.get(key) ?? 0) + weight);
        const seen = forms.get(key) ?? new Map<string, number>();
        seen.set(word, (seen.get(word) ?? 0) + 1);
        forms.set(key, seen);
      }
    };
    add(note.title, 3);
    add(note.tags.join(" "), 2.5);
    add(note.text, 1);
    for (const key of counts.keys()) documentCount.set(key, (documentCount.get(key) ?? 0) + 1);
    return { note, counts };
  });

  const idf = new Map<string, number>();
  for (const [key, count] of documentCount) idf.set(key, Math.log(1 + live.length / count));

  const entries = new Map<string, Entry>();
  for (const { note, counts } of raw) {
    const weights = new Map<string, number>();
    let sum = 0;
    for (const [key, count] of counts) {
      const weight = (1 + Math.log(count)) * (idf.get(key) ?? 0);
      weights.set(key, weight);
      sum += weight * weight;
    }
    const length = Math.sqrt(sum) || 1;
    for (const [key, weight] of weights) weights.set(key, weight / length);
    entries.set(note.id, { note, weights });
  }

  const surface = new Map<string, string>();
  for (const [key, seen] of forms) {
    surface.set(key, [...seen].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0][0]);
  }

  const index = { entries, idf, surface };
  cached = { key: notes, index };
  return index;
}

function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/** The sentence in a note that best matches a set of stems. */
function bestSentence(note: Pick<Note, "text">, stems: Iterable<string>, idf: Map<string, number>) {
  const wanted = new Set(stems);
  let best = "";
  let bestScore = -1;
  for (const sentence of sentences(note.text)) {
    const found = new Set(words(sentence).map(stem));
    let score = sentence.length > 24 ? 0.1 : 0;
    for (const key of found) if (wanted.has(key)) score += idf.get(key) ?? 0;
    if (score > bestScore) {
      best = sentence;
      bestScore = score;
    }
  }
  return best.length > 220 ? `${best.slice(0, 217).trimEnd()}…` : best;
}

/** A question without its filler words: "exhausted by my career" becomes "exhausted career". */
export function withoutFiller(query: string) {
  const kept = query.split(/\s+/).filter((word) => !STOP.has(word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
  return kept.join(" ") || query;
}

/** How many different meaningful words of a query a text has. */
export function overlap(text: string, query: string) {
  const present = new Set(words(text).map(stem));
  return new Set(words(query).map(stem).filter((key) => present.has(key))).size;
}

/** The part of a text to show for a search. Falls back to its opening when they share no words. */
export function excerptFor(text: string, query: string) {
  const stems = new Set(words(query).map(stem));
  return bestSentence({ text }, stems, new Map([...stems].map((key) => [key, 1])));
}

export function searchNotes(notes: Record<string, Note>, query: string, limit = 12): SearchHit[] {
  const index = buildIndex(notes);
  const phrase = query.trim().toLowerCase();
  if (!phrase) return [];
  const stems = [...new Set(words(query).map(stem))];

  const hits: SearchHit[] = [];
  for (const { note, weights } of index.entries.values()) {
    let score = 0;
    for (const key of stems) {
      const exact = weights.get(key);
      if (exact) score += exact;
      else if (key.length >= 3) {
        // Partial words match while the person is still typing.
        for (const [other, weight] of weights) {
          if (other.startsWith(key)) {
            score += weight * 0.6;
            break;
          }
        }
      }
    }
    if (note.title.toLowerCase().includes(phrase)) score += 1;
    else if (phrase.length > 2 && note.text.toLowerCase().includes(phrase)) score += 0.3;
    if (note.tags.some((tag) => tag.toLowerCase() === phrase.replace(/^#/, ""))) score += 0.8;
    if (score > 0) hits.push({ note, score, excerpt: bestSentence(note, stems, index.idf) });
  }
  return hits.sort((x, y) => y.score - x.score).slice(0, limit);
}

const INFER_THRESHOLD = 0.075;
const MAX_INFERRED_PER_NOTE = 4;
let cachedRelations: { key: Record<string, Note>; value: Relation[] } | null = null;

export function findRelations(notes: Record<string, Note>): Relation[] {
  if (cachedRelations?.key === notes) return cachedRelations.value;
  const index = buildIndex(notes);
  const list = [...index.entries.values()];
  const linked: Relation[] = [];
  const inferred: Relation[] = [];

  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const [small, large] = a.weights.size < b.weights.size ? [a, b] : [b, a];
      let similarity = 0;
      const overlap: [string, number][] = [];
      for (const [key, weight] of small.weights) {
        const other = large.weights.get(key);
        if (!other) continue;
        similarity += weight * other;
        overlap.push([key, weight * other]);
      }
      const isLinked = a.note.links.includes(b.note.id) || b.note.links.includes(a.note.id);
      if (!isLinked && (similarity < INFER_THRESHOLD || overlap.length < 2)) continue;
      const shared = overlap
        .sort((x, y) => y[1] - x[1])
        .slice(0, 4)
        .map(([key]) => index.surface.get(key) ?? key);
      const relation: Relation = {
        a: a.note.id,
        b: b.note.id,
        strength: Math.min(1, similarity * 2.2 + (isLinked ? 0.4 : 0)),
        kind: isLinked ? "linked" : "inferred",
        shared,
      };
      (isLinked ? linked : inferred).push(relation);
    }
  }

  const used = new Map<string, number>();
  const kept = inferred
    .sort((x, y) => y.strength - x.strength)
    .filter(({ a, b }) => {
      const countA = used.get(a) ?? 0;
      const countB = used.get(b) ?? 0;
      if (countA >= MAX_INFERRED_PER_NOTE || countB >= MAX_INFERRED_PER_NOTE) return false;
      used.set(a, countA + 1);
      used.set(b, countB + 1);
      return true;
    });

  const value = [...linked, ...kept].sort((x, y) => y.strength - x.strength);
  cachedRelations = { key: notes, value };
  return value;
}

export function relatedTo(notes: Record<string, Note>, noteId: string) {
  return findRelations(notes)
    .filter((relation) => relation.a === noteId || relation.b === noteId)
    .map((relation) => ({ relation, note: notes[relation.a === noteId ? relation.b : relation.a] }));
}

export interface EchoPrompt {
  key: string;
  /** The full question, asked inside a discussion. */
  text: string;
  /** The same thought as a one-line question, for Home. */
  short: string;
  /** The same thought as an invitation, for the start of Discussion. */
  invite: string;
  quotes: Quote[];
}

const titleOf = (note: Note) => note.title || "Untitled";

/** Questions Echo can ask, built only from what is in the notes. */
export function echoPrompts(notes: Record<string, Note>): EchoPrompt[] {
  const index = buildIndex(notes);
  const pairs: EchoPrompt[] = findRelations(notes)
    .filter(({ a, b, kind }) => kind === "inferred" && notes[a].folderId !== notes[b].folderId)
    .slice(0, 6)
    .map(({ a, b, shared }) => {
      const stems = shared.map(stem);
      const subject = shared.slice(0, 2).join(" and ");
      return {
        key: `pair-${a}-${b}`,
        text: `You keep “${titleOf(notes[a])}” and “${titleOf(notes[b])}” in different places, but both come back to ${subject}. Do you ever think about them as the same idea?`,
        short: `Have you noticed how often ${subject} come up in your notes?`,
        invite: `Let’s discuss ${subject}, and why you keep coming back to them.`,
        quotes: [a, b].map((id) => ({ noteId: id, excerpt: bestSentence(notes[id], stems, index.idf) })),
      };
    });

  const asked: EchoPrompt[] = [];
  for (const { note } of index.entries.values()) {
    const open = sentences(note.text).find((sentence) => sentence.endsWith("?") && sentence.length > 20);
    if (!open) continue;
    asked.push({
      key: `asked-${note.id}`,
      text: `In “${titleOf(note)}” you left yourself a question. Do you have an answer now?`,
      short: `Did you ever answer the question you left in “${titleOf(note)}”?`,
      invite: `Let’s discuss the question you left yourself in “${titleOf(note)}”.`,
      quotes: [{ noteId: note.id, excerpt: open }],
    });
  }

  // Alternate the two kinds so the same shape of question does not repeat.
  const mixed: EchoPrompt[] = [];
  for (let i = 0; i < Math.max(pairs.length, asked.length); i++) {
    if (pairs[i]) mixed.push(pairs[i]);
    if (asked[i]) mixed.push(asked[i]);
  }
  return mixed;
}

/** One prompt a day, so Home and Discussion bring up the same thing. */
export function promptOfTheDay(notes: Record<string, Note>, now = new Date()): EchoPrompt | null {
  const prompts = echoPrompts(notes);
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
  return prompts.length ? prompts[day % prompts.length] : null;
}

/** Echo's answer. Returns only passages that exist in the notes. */
export async function askEcho(
  notes: Record<string, Note>,
  question: string,
): Promise<Pick<Message, "text" | "quotes" | "question">> {
  const found = searchNotes(notes, question, 3).filter((hit) => hit.excerpt);
  // A weak match quoted with confidence is worse than one quote fewer.
  const hits = found.filter((hit) => hit.score >= found[0].score * 0.4);
  if (hits.length === 0) {
    return {
      text: "I couldn’t find anything in your notes about this, so I don’t have a view to give back to you yet.",
      question: "What’s your first instinct? Save it as a note and I’ll have somewhere to start.",
    };
  }
  const deciding = /\b(should|would|decide|decision|choose|choice|better|or)\b/i.test(question);
  const top = hits[0].note;
  const neighbour = relatedTo(notes, top.id).find(({ note }) => !hits.some((hit) => hit.note.id === note.id));
  return {
    text: deciding
      ? "Going by what you’ve written, these are the things you’ve said matter here."
      : `You’ve written about this in ${hits.length === 1 ? "one place" : `${hits.length} places`}.`,
    quotes: hits.map((hit) => ({ noteId: hit.note.id, excerpt: hit.excerpt })),
    question: neighbour
      ? `“${titleOf(neighbour.note)}” sits close to this too. Does it change your answer?`
      : deciding
        ? "Does that still sound like you?"
        : "What would you add to it today?",
  };
}
