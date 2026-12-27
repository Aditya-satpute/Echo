import "server-only";
import { Binary, type Document, type ObjectId } from "mongodb";
import { excerptFor, withoutFiller } from "@/lib/knowledge";
import type { SearchResponse } from "@/lib/types";
import { database } from "./db";
import { currentSpace, DIMENSIONS } from "./embedding";
import { embedTexts } from "./gemini";
import { fuse, relevant, type Candidate } from "./rank";
import { TEXT_INDEX, VECTOR_INDEX } from "./search-indexes";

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

export async function semanticSearch(userId: ObjectId, query: string): Promise<Candidate[]> {
  const queryVector = await vectorFor(query);
  const { notes } = await database();
  const pipeline: Document[] = [
    {
      $vectorSearch: {
        index: VECTOR_INDEX,
        path: "embedding.vector",
        queryVector: Binary.fromFloat32Array(queryVector),
        filter: { userId, trashed: false, "embedding.space": currentSpace() },
        numCandidates: POOL * 10,
        limit: POOL,
      },
    },
    { $project: { ...fields, score: { $meta: "vectorSearchScore" } } },
  ];
  return relevant(await notes.aggregate<Candidate>(pipeline, { maxTimeMS: 5000 }).toArray());
}

/** Recent questions, so retyping one does not pay for it twice. */
const recent = new Map<string, Float32Array>();

async function vectorFor(query: string) {
  const key = `${currentSpace()}:${query.toLowerCase()}`;
  const known = recent.get(key);
  if (known) return known;
  const [vector] = await embedTexts([query], { task: "RETRIEVAL_QUERY", dimensions: DIMENSIONS, timeoutMs: 5000 });
  recent.set(key, vector);
  if (recent.size > 200) recent.delete(recent.keys().next().value!);
  return vector;
}

/** Runs both searches side by side. If one fails the other still answers. */
export async function hybridSearch(userId: ObjectId, query: string, limit: number): Promise<SearchResponse> {
  const { notes } = await database();
  const [keyword, semantic, pending] = await Promise.allSettled([
    keywordSearch(userId, query),
    semanticSearch(userId, query),
    notes.countDocuments({ userId, trashed: false, "embedding.status": "pending" }),
  ]);
  for (const side of [keyword, semantic]) {
    if (side.status === "rejected") console.error("One side of the search failed:", side.reason);
  }
  if (keyword.status === "rejected" && semantic.status === "rejected") throw keyword.reason;

  const ranked = fuse({
    ...(keyword.status === "fulfilled" && { keyword: keyword.value }),
    ...(semantic.status === "fulfilled" && { semantic: semantic.value }),
  });
  return {
    query,
    results: ranked.slice(0, limit).map(({ noteId, title, passage, score, sources }) => ({
      noteId,
      title,
      snippet: excerptFor(passage, query),
      score,
      sources,
    })),
    unavailable: [
      ...(keyword.status === "rejected" ? (["keyword"] as const) : []),
      ...(semantic.status === "rejected" ? (["semantic"] as const) : []),
    ],
    pending: pending.status === "fulfilled" ? pending.value : 0,
  };
}
