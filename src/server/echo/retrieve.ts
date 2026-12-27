import "server-only";
import type { ObjectId } from "mongodb";
import { overlap } from "@/lib/knowledge";
import { chunk, CHUNK } from "../chunk";
import { database, type NoteDoc } from "../db";
import { currentSpace } from "../embedding";
import { findNotes, near, vectorFor } from "../search";
import { relevant } from "../rank";
import { PASSAGE_INDEX, VECTOR_INDEX } from "../search-indexes";
import { priorityOf, withoutRepeats, type Evidence } from "./evidence";
import type { Plan } from "./plan";

const NOTES = 10;
/** Relations are followed one step from the best few notes and no further, so a well-connected note can't flood the answer. */
const SEEDS = 3;
const PER_SEED = 2;
const RELATED = 4;
const DISCUSSIONS = 4;
const PASSAGES_PER_NOTE = 2;
/** How near a neighbour must be to the question itself, not only to the note that led to it. */
const NEAR_QUESTION = 0.79;

type Live = Pick<NoteDoc, "id" | "title" | "text" | "links" | "favorite" | "updatedAt" | "embedding">;
const projection = { id: 1, title: 1, text: 1, links: 1, favorite: 1, updatedAt: 1, embedding: 1 };

export interface Retrieved {
  evidence: Evidence[];
  unavailable: string[];
}

export async function retrieve(
  userId: ObjectId,
  plan: Plan,
  context: {
    /** Notes quoted a moment ago, newest first. A follow-up is often about them. */
    noteIds: string[];
    /** Messages Gemini will read anyway. */
    messageIds: string[];
  },
): Promise<Retrieved> {
  if (!plan.needsNotes) return { evidence: [], unavailable: [] };
  const { notes } = await database();
  const unavailable: string[] = [];
  const [found, recent, discussions] = await Promise.all([
    findNotes(userId, plan.queries, 4),
    plan.days
      ? notes
          .find({ userId, trashed: false, updatedAt: { $gte: new Date(Date.now() - plan.days * 86_400_000) } }, { projection: { id: 1 } })
          .sort({ updatedAt: -1 })
          .limit(NOTES)
          .toArray()
      : [],
    pastDiscussions(userId, plan.standalone, context.messageIds).catch((error) => {
      console.error("Past discussions could not be searched:", error);
      unavailable.push("discussions");
      return [];
    }),
  ]);
  unavailable.push(...found.unavailable);

  // How well each note fits, from 0 to 1, and which passages were found in it.
  const best = found.ranked[0]?.score ?? 1;
  const fits = new Map<string, { relevance: number; passages: string[]; both: boolean }>();
  for (const { noteId, score, passages, sources } of found.ranked.slice(0, NOTES)) {
    fits.set(noteId, { relevance: score / best, passages, both: sources.length === 2 });
  }
  const add = (noteId: string, relevance: number) => {
    const known = fits.get(noteId);
    fits.set(noteId, { passages: known?.passages ?? [], both: known?.both ?? false, relevance: Math.max(relevance, known?.relevance ?? 0) });
  };
  recent.forEach(({ id }) => add(id, 0.85));
  if (plan.needsHistory) context.noteIds.slice(0, 4).forEach((id, index) => add(id, 0.8 - index * 0.1));

  // Read the notes themselves. An index can lag behind an edit or a deletion; the collection can't.
  const live = await notes
    .find({ userId, id: { $in: [...fits.keys()] }, trashed: false }, { projection })
    .toArray();
  const evidence: Evidence[] = live.flatMap((note) => {
    const { relevance, passages, both } = fits.get(note.id)!;
    const importance = (note.favorite ? 0.5 : 0) + (both ? 0.5 : 0);
    return passagesOf(note, passages, plan.standalone).map((text, index) => ({
      kind: "note" as const,
      parentId: note.id,
      title: note.title,
      text,
      at: note.updatedAt,
      priority: priorityOf({ relevance: relevance * (index ? 0.8 : 1), importance, at: note.updatedAt }),
    }));
  });

  const seeds = [...live].sort((a, b) => fits.get(b.id)!.relevance - fits.get(a.id)!.relevance).slice(0, SEEDS);
  const related = await relatedNotes(userId, seeds, new Set(fits.keys()), plan.standalone).catch((error) => {
    console.error("Related notes could not be read:", error);
    unavailable.push("related");
    return [];
  });
  return { evidence: withoutRepeats([...evidence, ...related, ...discussions]), unavailable };
}

/** All of a short note. Of a long one, the parts that were found and still exist, then the best by words. */
function passagesOf(note: Live, found: string[], question: string) {
  if (note.text.length <= CHUNK) return note.text.trim() || note.title ? [note.text.trim() || note.title] : [];
  const parts = found.filter((passage) => passage.length < note.text.length && note.text.includes(passage));
  const byWords = chunk(note.text)
    .map((text, order) => ({ text, order, score: overlap(text, question) }))
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const [closest] = parts;
  const [wordiest] = byWords;
  return [...new Set([closest, wordiest?.text, ...parts.slice(1), ...byWords.slice(1).map(({ text }) => text)])]
    .filter((text): text is string => Boolean(text))
    .slice(0, PASSAGES_PER_NOTE);
}

/** One step from the best notes: what the person linked to or from them, and what lies nearest in meaning. */
async function relatedNotes(userId: ObjectId, seeds: Live[], seen: Set<string>, question: string): Promise<Evidence[]> {
  if (!seeds.length) return [];
  const { notes } = await database();
  const seedIds = seeds.map(({ id }) => id);
  const [linked, ...neighbours] = await Promise.all([
    notes
      .find({ userId, trashed: false, $or: [{ id: { $in: seeds.flatMap(({ links }) => links) } }, { links: { $in: seedIds } }] }, { projection })
      .limit(20)
      .toArray(),
    ...seeds.map(async ({ embedding }) =>
      embedding.vector && embedding.space === currentSpace()
        ? notes.aggregate<{ id: string }>(near(VECTOR_INDEX, embedding.vector.toFloat32Array(), { userId }, { _id: 0, id: 1 }, 6), { maxTimeMS: 5000 }).toArray()
        : [],
    ),
  ]);
  const nearIds = [...new Set(neighbours.flatMap((list) => list.map(({ id }) => id)))].filter((id) => !seen.has(id));
  const nearest = nearIds.length ? await notes.find({ userId, trashed: false, id: { $in: nearIds } }, { projection }).toArray() : [];

  const query = await vectorFor(question.slice(0, 1000));
  const closeness = (note: Live) => {
    if (!note.embedding.vector || note.embedding.space !== currentSpace()) return 0;
    const vector = note.embedding.vector.toFloat32Array();
    return (1 + vector.reduce((sum, value, index) => sum + value * query[index], 0)) / 2;
  };

  const picked = new Map<string, { note: Live; linked: boolean; closeness: number }>();
  for (const seed of seeds) {
    const own = linked.filter(({ id, links }) => seed.links.includes(id) || links.includes(seed.id)).map((note) => ({ note, linked: true, closeness: closeness(note) }));
    const nearby = nearest.map((note) => ({ note, linked: false, closeness: closeness(note) })).filter((other) => other.closeness >= NEAR_QUESTION);
    [...own, ...nearby]
      .filter(({ note }) => !seen.has(note.id) && !picked.has(note.id))
      // A link the person made says more than a likeness we found.
      .sort((a, b) => Number(b.linked) - Number(a.linked) || b.closeness - a.closeness)
      .slice(0, PER_SEED)
      .forEach((choice) => picked.set(choice.note.id, choice));
  }
  return [...picked.values()].slice(0, RELATED).flatMap(({ note, linked }) =>
    passagesOf(note, [], question).slice(0, 1).map((text) => ({
      kind: "related" as const,
      parentId: note.id,
      title: note.title,
      text,
      at: note.updatedAt,
      priority: priorityOf({ relevance: linked ? 0.5 : 0.35, importance: note.favorite ? 0.5 : 0, at: note.updatedAt }),
    })),
  );
}

/** Earlier exchanges, from this discussion or another, if they really are about the question. */
async function pastDiscussions(userId: ObjectId, question: string, messageIds: string[]): Promise<Evidence[]> {
  const { passages, threads } = await database();
  const found = await passages
    .aggregate<{ parentId: string; key: string; text: string; at: Date; score: number }>(
      near(PASSAGE_INDEX, await vectorFor(question.slice(0, 1000)), { userId, kind: "exchange" }, { _id: 0, parentId: 1, key: 1, text: 1, at: 1 }),
      { maxTimeMS: 5000 },
    )
    .toArray();
  const kept = relevant(found).filter(({ key }) => !messageIds.includes(key)).slice(0, DISCUSSIONS);
  if (!kept.length) return [];
  const titles = new Map(
    (await threads.find({ userId, id: { $in: kept.map(({ parentId }) => parentId) } }, { projection: { id: 1, title: 1 } }).toArray())
      .map(({ id, title }) => [id, title]),
  );
  return kept
    .filter(({ parentId }) => titles.has(parentId))
    .map(({ parentId, text, at }, index) => ({
      kind: "discussion" as const,
      parentId,
      title: titles.get(parentId)!,
      text,
      at,
      priority: priorityOf({ relevance: 0.8 - index * 0.1, at }),
    }));
}
