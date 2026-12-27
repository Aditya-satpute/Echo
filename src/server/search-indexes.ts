import "server-only";
import type { SearchIndexDescription } from "mongodb";
import { DIMENSIONS } from "./embedding";

export const TEXT_INDEX = "notes_text";
export const VECTOR_INDEX = "notes_vector";
export const PASSAGE_INDEX = "passages_vector";

/** Atlas allows three on its free tier, and this is three. `npm run search:indexes` prints or creates what is missing. */
export const SEARCH_INDEXES: (SearchIndexDescription & { name: string; collection: "notes" | "passages" })[] = [
  {
    name: TEXT_INDEX,
    collection: "notes",
    type: "search",
    definition: {
      mappings: {
        dynamic: false,
        fields: {
          userId: { type: "objectId" },
          trashed: { type: "boolean" },
          title: [
            { type: "string", analyzer: "lucene.english" },
            { type: "autocomplete", tokenization: "edgeGram", minGrams: 2, maxGrams: 15 },
          ],
          tags: { type: "string", analyzer: "lucene.english" },
          text: { type: "string", analyzer: "lucene.english" },
        },
      },
    },
  },
  {
    name: VECTOR_INDEX,
    collection: "notes",
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding.vector", numDimensions: DIMENSIONS, similarity: "cosine" },
        { type: "filter", path: "userId" },
        { type: "filter", path: "trashed" },
        { type: "filter", path: "embedding.space" },
      ],
    },
  },
  {
    name: PASSAGE_INDEX,
    collection: "passages",
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding.vector", numDimensions: DIMENSIONS, similarity: "cosine" },
        { type: "filter", path: "userId" },
        { type: "filter", path: "kind" },
        { type: "filter", path: "trashed" },
        { type: "filter", path: "embedding.space" },
      ],
    },
  },
];
