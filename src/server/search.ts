import "server-only";
import { Binary, type Document, type ObjectId } from "mongodb";
import { excerptFor, withoutFiller } from "@/lib/knowledge";
import type { SearchResponse } from "@/lib/types";
import { database } from "./db";
import { currentSpace, DIMENSIONS } from "./embedding";
import { embedTexts } from "./gemini";
import { fuse, relevant, type Candidate, type Ranked, type Source } from "./rank";
import { PASSAGE_INDEX, TEXT_INDEX, VECTOR_INDEX } from "./search-indexes";

/** How many each side brings to the merge. */
const POOL = 20;
const fields = { _id: 0, noteId: "$id", title: 1, passage: "$text" };

export async function keywordSearch(userId: ObjectId, query: string): Promise<Candidate[]> {
  const { notes } = await database();
  // Atlas keeps words such as "my", which would match nearly every note.
  const terms = withoutFiller(query);
  const boost = (value: number) => ({ boost: { value } });
  return notes
    .aggregate<Candidate>(
      [
        {
          $search: {
            index: TEXT_INDEX,
            compound: {
              filter: [
                { equals: { path: "userId", value: userId } },
                { equals: { path: "trashed", value: false } },
              ],
              should: [
                { phrase: { query, path: ["title", "text"], slop: 1, score: boost(4) } },
                { text: { query: terms, path: "title", score: boost(3) } },
                { text: { query: terms, path: "tags", score: boost(2) } },
                { text: { query: terms, path: "text" } },
                // Titles match while a word is half typed, and forgive one wrong letter.
                { autocomplete: { query: terms, path: "title", tokenOrder: "sequential" } },
                { text: { query: terms, path: ["title", "text"], fuzzy: { maxEdits: 1, prefixLength: 3 }, score: boost(0.3) } },
              ],
              minimumShouldMatch: 1,
            },
          },
        },
        { $limit: POOL },
        { $project: { ...fields, score: { $meta: "searchScore" } } },
      ],
      { maxTimeMS: 5000 },
    )
    .toArray();
}

/**
 * Notes whose meaning is near, from whole notes and from passages of long ones. `atLeast` keeps that many of the
 * nearest even if none is clearly close, for a reader who can judge them.
 */
export async function semanticSearch(userId: ObjectId, query: string, atLeast = 0): Promise<Candidate[]> {
  const vector = await vectorFor(query);
  const { notes, passages } = await database();
  const [whole, parts] = await Promise.all([
    notes.aggregate<Candidate>(near(VECTOR_INDEX, vector, { userId }, fields), { maxTimeMS: 5000 }).toArray(),
    passages
      .aggregate<Candidate>(
        near(PASSAGE_INDEX, vector, { userId, kind: "note" }, { _id: 0, noteId: "$parentId", title: 1, passage: "$text" }),
        { maxTimeMS: 5000 },
      )
      .toArray(),
  ]);
  const found = [...whole, ...parts].sort((a, b) => b.score - a.score).slice(0, POOL);
  const close = relevant(found);
  return close.length >= atLeast ? close : found.slice(0, atLeast);
}

/** A vector search over one person's documents that are not in the trash. */
export function near(index: string, vector: Float32Array, filter: Document, project: Document, limit = POOL): Document[] {
  return [
    {
      $vectorSearch: {
        index,
        path: "embedding.vector",
        queryVector: Binary.fromFloat32Array(vector),
        filter: { ...filter, trashed: false, "embedding.space": currentSpace() },
        numCandidates: limit * 10,
        limit,
      },
    },
    { $project: { ...project, score: { $meta: "vectorSearchScore" } } },
  ];
}

/** Recent questions, so asking one again, or twice at the same moment, is paid for once. */
const recent = new Map<string, Promise<Float32Array>>();

export function vectorFor(query: string): Promise<Float32Array> {
  const key = `${currentSpace()}:${query.toLowerCase()}`;
  const known = recent.get(key);
  if (known) return known;
  const vector = embedTexts([query], { task: "RETRIEVAL_QUERY", dimensions: DIMENSIONS, timeoutMs: 5000 }).then(([only]) => only);
  recent.set(key, vector);
  vector.catch(() => recent.delete(key));
  if (recent.size > 200) recent.delete(recent.keys().next().value!);
  return vector;
}

/** Runs both searches for every wording side by side and merges them. If one kind fails the other still answers. */
export async function findNotes(userId: ObjectId, queries: string[], atLeast = 0) {
  const searches = queries.flatMap((query) => [
    { source: "keyword" as Source, run: keywordSearch(userId, query) },
    { source: "semantic" as Source, run: semanticSearch(userId, query, atLeast) },
  ]);
  const settled = await Promise.allSettled(searches.map(({ run }) => run));
  const lists: { source: Source; found: Candidate[] }[] = [];
  const unavailable = new Set<Source>();
  settled.forEach((outcome, index) => {
    const { source } = searches[index];
    if (outcome.status === "fulfilled") return lists.push({ source, found: outcome.value });
    unavailable.add(source);
    console.error(`The ${source} search failed:`, outcome.reason);
  });
  if (!lists.length && settled[0]?.status === "rejected") throw settled[0].reason;
  return { ranked: fuse(lists) as Ranked[], unavailable: [...unavailable] };
}

export async function hybridSearch(userId: ObjectId, query: string, limit: number): Promise<SearchResponse> {
  const { notes } = await database();
  const [{ ranked, unavailable }, pending] = await Promise.all([
    findNotes(userId, [query]),
    notes.countDocuments({ userId, trashed: false, "embedding.status": "pending" }),
  ]);
  return {
    query,
    results: ranked.slice(0, limit).map(({ noteId, title, passages, score, sources }) => ({
      noteId,
      title,
      // The shortest passage is the most specific: part of a long note rather than all of it.
      snippet: excerptFor(passages.reduce((a, b) => (b.length < a.length ? b : a)), query),
      score,
      sources,
    })),
    unavailable,
    pending,
  };
}
