# Architecture

The browser is where notes are edited. The server keeps a copy and does what a browser can't: search by meaning, and answer.

```
Editor and views ──> store.ts (zustand) ──> IndexedDB          instant, works offline
                         │
                         └──> sync.ts ──> /api/notes, folders, threads ──> MongoDB Atlas
                                                    │ after the response
                                                    └──> Gemini ──> vector saved on the note

Discussion ──> /api/threads/[id]/reply ──> plan ──> retrieve ──> context ──> Gemini ──> check quotes

Search pop-up ──> knowledge.ts                                 word matches at once
              └─> /api/search ──> Atlas Search + Vector Search ──> merged results
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app` | Routes. Pages are thin and render a view from `src/components` inside `<WhenReady>`, which waits for the notes |
| `src/app/api` | Route handlers. Also thin: read the request, call `src/server` |
| `src/server` | Server only: sessions, database, embeddings, search |
| `src/server/echo` | How Echo answers and remembers, see [ai-system.md](ai-system.md#how-echo-answers) |
| `src/server/insight` | What connects notes, and combining them, see [ai-system.md](ai-system.md#what-connects-notes) |
| `src/components` | The interface, one `*-view.tsx` per screen. `shell.tsx` is the frame, `page.tsx` the top bar and scroll area |
| `src/lib` | Shared and browser code: store, sync, word search, relations, formatting |
| `tests` | Tests that need no network |
| `scripts` | Live checks, database tools, and the scripts that make Echo's artwork |

## Browser

- `store.ts` holds notes, folders and discussions, and is the only place that changes them. It saves to IndexedDB through
  `storage.ts`, which also tells other open tabs.
- The store also holds `study`, what Echo found between the notes. It can be rebuilt, so it is not synced.
- `ui-store.ts` holds what is not saved: open dialogs, toasts, the sidebar.
- `sync.ts` sends what changed about two seconds after typing stops. Details are in [database.md](database.md#sync).
- `theme-script.ts` runs before first paint so the theme and sidebar width don't flash.

## API

Every route except `/api/session` and `/api/echo` needs the session cookie and answers 401 without it. `/api/echo` can't check
a session, so it only accepts this site's own pages, 20 times a minute in total. `/api/relations` and `/api/combine` need the cookie, but while the database can't be reached
they work the same way.

| Route | Does |
| --- | --- |
| `POST /api/session` | Returns the current user, or creates a guest and sets the cookie |
| `GET /api/notes` | All notes, folders and discussions, for a browser new to the account |
| `PUT`, `DELETE /api/notes/[id]` | Saves or deletes a note. Saving queues an embedding if the words changed |
| `PUT`, `DELETE /api/folders/[id]` | Saves or deletes a folder |
| `PUT`, `DELETE /api/threads/[id]` | Saves a discussion, adding only messages that are new, or deletes it with its memory |
| `POST /api/threads/[id]/reply` | `{ messageId }` to Echo's answer. One answer per message, however often it is asked |
| `POST /api/echo` | Echo's answer from what the browser sends. Only works while the database can't be reached |
| `POST /api/relations` | `{ notes, fresh?, groups? }` to groups of connected notes. Reads what is sent, stores nothing |
| `POST /api/combine` | `{ notes }` to the title and blocks of a new note. Stores nothing |
| `POST /api/search` | `{ query, limit? }` to ranked notes with snippets |

`src/server/http.ts` wraps them all: it finds the user, hides internal errors and limits bodies to 4 MB.

## Sessions

The cookie `echo_session` is random and httpOnly. The database stores only its hash. For Google sign-in, the callback
should find or link the user and call `openSession(userId)` in `session.ts`. The rest of the server stays the same.

## Echo's artwork

`make-echo-assets.mjs` cuts the still figure from `public/echo.png`. `make-echo-clips.py` cuts the moving clips (`hello`,
`thinking`, `reading`) from the videos in `public`. `components/echo.tsx` shows both.

## Environment

`.env` is read only on the server, in `src/server/env.ts`: `MONGODB_URI`, `MONGODB_DB`, `GEMINI_API_KEY`,
`GEMINI_EMBEDDING_MODEL`.

Optional: `GEMINI_CHAT_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_FALLBACK_MODEL` (`gemini-3.1-flash-lite`),
`ECHO_CONTEXT_TOKENS` (12000), `ECHO_DAILY_REPLIES` (300).
