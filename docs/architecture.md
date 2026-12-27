# Architecture

The browser is where notes are edited. The server keeps a copy and does what a browser can't: search by meaning.

```
Editor and views ──> store.ts (zustand) ──> IndexedDB          instant, works offline
                         │
                         └──> sync.ts ──> /api/notes, /api/folders ──> MongoDB Atlas
                                                    │ after the response
                                                    └──> Gemini ──> vector saved on the note

Search pop-up ──> knowledge.ts                                 word matches at once
              └─> /api/search ──> Atlas Search + Vector Search ──> merged results
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/app` | Routes. Pages are thin and render a view from `src/components` |
| `src/app/api` | Route handlers. Also thin: read the request, call `src/server` |
| `src/server` | Server only: sessions, database, embeddings, search |
| `src/components` | The interface, one `*-view.tsx` per screen. `shell.tsx` is the frame, `page.tsx` the top bar and scroll area |
| `src/lib` | Shared and browser code: store, sync, word search and relations, formatting |
| `scripts` | Checks, database tools, and the scripts that make Echo's artwork |

## Browser

- `store.ts` holds notes, folders and discussions, and is the only place that changes them. It saves to IndexedDB through
  `storage.ts`, which also tells other open tabs.
- `ui-store.ts` holds what is not saved: open dialogs, toasts, the sidebar.
- `sync.ts` sends what changed about two seconds after typing stops. Details are in [database.md](database.md#sync).
- `theme-script.ts` runs before first paint so the theme and sidebar width don't flash.

## API

Every route except `/api/session` needs the session cookie and answers 401 without it.

| Route | Does |
| --- | --- |
| `POST /api/session` | Returns the current user, or creates a guest and sets the cookie |
| `GET /api/notes` | All notes and folders, for a browser new to the account |
| `PUT`, `DELETE /api/notes/[id]` | Saves or deletes a note. Saving queues an embedding if the words changed |
| `PUT`, `DELETE /api/folders/[id]` | Saves or deletes a folder |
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
