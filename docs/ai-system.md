# AI system

| Feature | How it works now | Uses AI |
| --- | --- | --- |
| Search | Keywords and meaning, merged | Gemini embeddings |
| Relations, "connections you haven't made" | Groups with a title, each connection proven by quotes | Gemini |
| Combining notes | A new note written from the others | Gemini |
| Echo's answers and memory | Retrieval from notes and discussions, then an LLM | Gemini |
| Echo's topics on Home and Discussion | Templates around the groups found and questions in the notes | No |

## How Echo answers

`src/server/echo/reply.ts` runs these in order. Each is its own file.

1. **Plan** (`plan.ts`): Gemini rewrites a follow-up so it stands alone, suggests up to three searches and says whether
   earlier messages matter. A clear first question skips this. If it fails, the person's own words are searched.
2. **Retrieve** (`retrieve.ts`): hybrid search for each wording, notes just quoted, recent notes if the question is about a
   period, and past exchanges. Then one step of relations: links and near neighbours of the best three notes, four at most.
   Everything is read again from the database, so edits and deletions count at once. Repeats are removed (`evidence.ts`).
3. **Context** (`context.ts`): the Context Manager fills a token budget. Each part has a guaranteed share (notes 40%,
   conversation 20%, the library 12%, background and past discussions 10% each, related 8%) and unused room passes on.
   The library (`src/lib/library.ts`) lists every folder, tag and count with note titles, so Echo can answer about the app itself. The most useful goes in
   first: fit counts most, then importance, then freshness. Long texts are cut around what matters.
4. **Write** (`write.ts`): Gemini answers in parts, and says where each comes from.
5. **Check** (`ground.ts`): each part is checked by its basis. If any part fails, Echo tries once more.

| Basis | For | Check |
| --- | --- | --- |
| `notes` | Anything about the person | An exact quote from a source that was sent, and no numbers of its own. Carries citations |
| `app` | Folders, tags, titles, counts | Its numbers must be in what was sent |
| `talk` | Who Echo is, greetings, sympathy, "your notes don't mention it" | Its numbers must be in what was sent |
| `general` | Common knowledge, when asked for | None, but the answer is labelled as not from the notes |

**Tokens.** The budget is `ECHO_CONTEXT_TOKENS` or 90% of the model's published limit less the answer, whichever is smaller.
Our estimate runs slightly high. When it comes near the budget, Gemini's own count decides.

**Failures.** Each try has a time limit: first model, second model, first again. If the database can't be
reached, the browser sends the last messages, up to 12 notes found by words and the library to `/api/echo` (`direct.ts`), which
skips steps 1 and 2 and has no memory of other discussions. If Gemini fails too, the browser quotes notes by words and says so.

**No key.** Without `GEMINI_API_KEY`, replies, connections and combining answer with status 424. The browser shows a notification
that says to add the key, and Echo says the same in the discussion. That message is not saved, so the question can be asked again.

Each answer logs one line, `echo.reply`: timings, tokens per part, what was left out, parts dropped. Never any text.

## What Echo remembers

- **The last 8 messages**, word for word, and any older ones not yet summarised.
- **The rest of the discussion** as `memory`, updated after an answer once 6 older messages are waiting. Statements are
  kept by our code and only removed if Gemini names them as outdated, so rewriting the summary can't lose them. When a
  statement matters, Echo reads the original message, which it can quote.
- **Every exchange, in every discussion**, as a passage with a vector. It is found like a note, when it fits the question.

Memory is only included when the plan says the question depends on it.

## What connects notes

`src/lib/study.ts` asks when Relations is opened and a note is new or changed. `src/server/insight/relate.ts` answers.

1. Gemini compares the notes sent (up to 150, 1,500 characters each) and returns groups: a title, what they share in a few
   words, and connections with a reason, a quote from each note and a strength from 1 to 3. It thinks first ("high"), because
   without that it found 2 to 4 connections in the sample notes, and with it 7.
2. `groups.ts` drops a connection without a real quote on both sides or with strength 1. A note is in one group, and a group
   must hang together, or its title would not be true of all of it.
3. The browser keeps the result as `study`. What is known stays while its quotes are still in the notes, so an edit can remove a
   connection at once. Only new and changed notes are asked about, and the answer is added (`addGroups`). "Look again" starts over.

Lines starting "Related:" and notes with a "Made from:" line are left out, since the app wrote them. The starter notes
come with a study written by hand (`src/lib/starter.ts`), so a first look at Relations costs nothing. Rate limits are in `src/server/limit.ts`.

## Combining notes

`src/server/insight/combine.ts` writes a new note from 2 to 10 others, organised by idea. `draft.ts` drops blocks that name no
source or bring a number of their own. If blocks were dropped, a note was ignored or over half was copied word for word, Echo
tries once more. The browser adds "Made from:" with links. The originals are never changed.

## Embeddings

`src/server/embedding.ts` decides what to embed and when. `gemini.ts` makes the call.

1. A note is saved. If its title, tags or text changed, it is marked `pending`. The old vector stays in use meanwhile.
2. After the response is sent, pending notes are embedded, up to 50 per call.
3. Unedited starter notes take their vectors from another account's copy, so Gemini embeds those words once, not for every new account.
4. A failure leaves them queued: 30 seconds, then doubling up to an hour. The next save or search picks them up.

Model `gemini-embedding-001`, 768 dimensions. Notes use the task type `RETRIEVAL_DOCUMENT` and questions
`RETRIEVAL_QUERY`. A note is one vector made from its first 8,000
characters. One over 1,600 characters is also split into overlapping `passages`, so any part of it can be found.

## Search

`src/server/search.ts`, from the query to the answer:

1. **Keyword:** Atlas Search over title (weighted most), tags and text, with word endings, half-typed titles and small typos.
   Filler words are removed first, because Atlas would match "my" in nearly every note.
2. **Semantic:** the query is embedded and Atlas finds the nearest notes and passages of long notes. Those that aren't close enough are dropped.
3. **Merge:** Reciprocal Rank Fusion in `rank.ts`. Each list adds `1 / (60 + position)`, so notes found by both rise.
4. **Answer:** the notes with a snippet, which search found each one, what was unavailable and how many are still pending.

Both searches run at once, 20 results each. If one fails the other answers. If the server fails, the pop-up keeps the word
matches from the browser (`searchNotes` in `src/lib/knowledge.ts`), which it shows first in any case.

**Cut-off.** Scores from this model sit close together, so `relevant()` keeps a note at 0.815 or above, or at 0.80 if it is
0.02 above the middle of the results. This was tuned on 15 test notes and a few phrases. Measure again with real
notes, and after any change of model or dimensions.

## Changing the model

| Change | Then |
| --- | --- |
| Model | Backfill, and check the cut-off |
| What is embedded (`sourceOf`) | Raise `VERSION`, backfill |
| `DIMENSIONS` | Recreate `notes_vector`, backfill, check the cut-off |

Backfill with `npm run embeddings:backfill`. Until it finishes, outdated notes are found by words only.

## Measuring

`npm run check:echo` asks real questions about known notes. On 2026-12-27 it found 12 of 12 expected notes, with the right
one first for 9 of 10 questions, at a median of 2.3 seconds per answer. The set is small: add questions that go wrong to it.

`npm run check:relations` checks that connections are meaningful (with notes that only look related) and that a combined note is
newly written. It needs only the Gemini key.

## Next

- Choose which notes to compare by their vectors, for people with more than 150.
- A second model to judge whether each answer follows from its quotes, if misreadings turn out to be common.

## Privacy

The text of notes, searches and discussions is sent to Google. Its free tier may use them to improve its products, so check the plan
before storing other people's notes. The key stays on the server.
