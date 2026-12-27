# AI system

| Feature | How it works now | Uses AI |
| --- | --- | --- |
| Search | Keywords and meaning, merged | Gemini embeddings |
| Relations, "connections you haven't made" | Shared words (TF-IDF) | No |
| Echo's topics, questions and answers | Templates around quotes from the notes | No |

There is no LLM yet. Echo's "thinking" pause is only there so its animation can be seen.

## Embeddings

`src/server/embedding.ts` decides what to embed and when. `gemini.ts` makes the call.

1. A note is saved. If its title, tags or text changed, it is marked `pending`. The old vector stays in use meanwhile.
2. After the response is sent, pending notes are embedded, up to 50 per call.
3. A failure leaves them queued: 30 seconds, then doubling up to an hour. The next save or search picks them up.

Model `gemini-embedding-001`, 768 dimensions. Notes use the task type `RETRIEVAL_DOCUMENT` and questions
`RETRIEVAL_QUERY`. Each note is one vector made from its first 8,000 characters.

## Search

`src/server/search.ts`, from the query to the answer:

1. **Keyword:** Atlas Search over title (weighted most), tags and text, with word endings, half-typed titles and small typos.
   Filler words are removed first, because Atlas would match "my" in nearly every note.
2. **Semantic:** the query is embedded and Atlas finds the nearest notes. Those that aren't close enough are dropped.
3. **Merge:** Reciprocal Rank Fusion in `rank.ts`. Each list adds `1 / (60 + position)`, so notes found by both rise.
4. **Answer:** the notes with a snippet, which search found each one, what was unavailable and how many are still pending.

Both searches run at once, 20 results each. If one fails the other answers. If the server fails, the pop-up keeps the word
matches from the browser (`searchNotes` in `src/lib/knowledge.ts`), which it shows first in any case.

**Cut-off.** Scores from this model sit close together, so `relevant()` keeps a note at 0.815 or above, or at 0.80 if it is
0.02 above the middle of the results. This was tuned on the 15 sample notes and a few phrases. Measure again with real
notes, and after any change of model or dimensions.

## Changing the model

| Change | Then |
| --- | --- |
| Model | Backfill, and check the cut-off |
| What is embedded (`sourceOf`) | Raise `VERSION`, backfill |
| `DIMENSIONS` | Recreate `notes_vector`, backfill, check the cut-off |

Backfill with `npm run embeddings:backfill`. Until it finishes, outdated notes are found by words only.

## Next: chunks, RAG and an LLM

- **Chunks:** store them in their own collection with `userId`, `noteId` and a vector, point `semanticSearch` at it and
  return several `Candidate`s per note. `fuse` already keeps the best for each note.
- **RAG:** `hybridSearch` is the retriever.
- **LLM:** replace the bodies of `askEcho`, `echoPrompts` and `findRelations` in `knowledge.ts`. The interface already
  expects quotes that point to notes.

## Privacy

The text of notes and searches is sent to Google. Its free tier may use them to improve its products, so check the plan
before storing other people's notes. The key stays on the server.
