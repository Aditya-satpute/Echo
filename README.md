# Personal Space

A notes app that helps you discover what you never knew you knew.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With the app running, `npm run check:ui` drives the main flows in your installed Chrome.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app` | Routes: home, note, folder, tag, discussion, relations, trash |
| `src/components` | The interface. `editor-schema.tsx` defines the custom blocks |
| `src/lib/store.ts` | Notes, folders and discussions, saved to IndexedDB |
| `src/lib/sync.ts` | Copies notes and folders to the server |
| `src/server`, `src/app/api` | Sessions, MongoDB, embeddings and hybrid search |
| `src/lib/knowledge.ts` | Instant word search, relations, Echo's questions and answers |
| `src/lib/seed.ts` | Sample notes for the first visit |

## Design

`DESIGN-notion.md` is the reference. Its tokens live at the top of `src/app/globals.css`, next to the shared button, card
and scrollbar styles. `src/components/page.tsx` is the top bar and scroll area every screen uses.

## Database and search

Set these in `.env`. They are only read on the server.

| Variable | What it is |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB` | The Atlas connection and database name |
| `GEMINI_API_KEY` | From Google AI Studio |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` |

Editing happens in the browser (IndexedDB) and `src/lib/sync.ts` copies notes and folders to MongoDB. Discussions stay
in the browser for now.

| Collection | One document per | Notes |
| --- | --- | --- |
| `users` | person | A `guest` until Google sign-in fills in `accounts`, `name`, `email` and `image` |
| `sessions` | signed-in browser | Keyed by a hash of the cookie. Atlas removes expired ones |
| `notes` | note | The note, its plain `text`, and `embedding` (vector, model, version, status) |
| `folders` | folder | |

Every note and folder has a `userId`, taken from the session and never from the request. The ordinary indexes are made on
the first connection. The two search indexes on `notes` have to be made once:

```bash
npm run search:indexes              # shows what is missing, with the JSON to paste into Atlas
npm run search:indexes -- --create  # or makes them for you
npm run embeddings:backfill         # embeds notes that have no vector, or an outdated one
npm run check:search                # tests the whole pipeline against the running app
```

A search goes to `src/server/search.ts`, which runs Atlas Search and Atlas Vector Search side by side and merges them by
position (Reciprocal Rank Fusion, `rank.ts`). If one fails the other still answers, and if both do the browser searches
its own copy. Changing the model, `DIMENSIONS` or `VERSION` in `embedding.ts` means running the backfill, and new
`DIMENSIONS` also mean a new vector index.

Gemini reads about the first 8,000 characters of a note. For chunks and RAG: store chunks in their own collection, point
`semanticSearch` at it and return several `Candidate`s per note. `fuse` already keeps the best one for each.

## What is not AI yet

Relations and what Echo says still come from `src/lib/knowledge.ts`, which runs on word statistics (TF-IDF). It matches
shared words, not meaning, and Echo only quotes existing notes. Replace these when RAG and an LLM arrive:

- `findRelations`: relations derived by an LLM
- `echoPrompts` and `askEcho`: questions and answers grounded in retrieved notes

## Echo

`public/echo.png` is the original artwork. `node scripts/make-echo-assets.mjs` derives the transparent cutout and the
avatar from it. `python scripts/make-echo-clips.py` cuts Echo out of the videos in `public` and writes the moving
versions: `echo-hello`, `echo-thinking` and `echo-reading`. Name one, such as `reading`, to remake only that.
