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
| `src/app/(app)` | Pages that need sign-in. They are thin and render a view from `src/components` inside `<WhenReady>`, which waits for the notes |
| `src/app/signin`, `src/proxy.ts` | The sign-in screen, and what sends people there |
| `src/app/api` | Route handlers. Also thin: read the request, call `src/server` |
| `src/server` | Server only: sessions, database, embeddings, search |
| `src/server/echo` | How Echo answers and remembers, see [ai-system.md](ai-system.md#how-echo-answers) |
| `src/server/insight` | What connects notes, and combining them, see [ai-system.md](ai-system.md#what-connects-notes) |
| `src/components` | The interface, one `*-view.tsx` per screen. `shell.tsx` is the frame, `page.tsx` the top bar and scroll area |
| `src/lib/starter.ts`, `src/server/starter.ts` | The starter notes and what connects them, and giving each new account its copy |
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

Every route except `/api/session`, `/api/auth` and `/api/echo` needs the session cookie and answers 401 without it. `/api/echo` can't check
a session, so it only accepts this site's own pages, 20 times a minute in total. `/api/relations` and `/api/combine` need the cookie, but while the database can't be reached
they work the same way.

| Route | Does |
| --- | --- |
| `GET /api/auth/google` | Starts sign-in: `?to=` is the page to return to |
| `GET /api/auth/callback/google` | Where Google sends people back. Opens the session |
| `POST /api/session` | `{ known? }` to who is signed in, and whether the notes of `known` may join them. Gives a new account its starter notes |
| `DELETE /api/session` | Signs this browser out |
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

**Sign-in is switched off for now.** Without `SIGN_IN_REQUIRED=true`, `proxy.ts` skips the sign-in screen and `POST /api/session` makes
a guest for each new browser. With it, everything below applies, and guests keep their notes when they sign in.

People sign in with Google (`src/server/signin.ts`, `google.ts`, `accounts.ts`): authorization code flow with PKCE, a state and
a nonce, all kept in a short-lived cookie. The callback finds or makes the person and calls `openSession(userId)`.

- `echo_session` is random and httpOnly. The database stores only its hash.
- `echo_user` holds the person's id and is readable by pages, so they know whose notes should be here. It proves nothing.
- `proxy.ts` only looks at whether both cookies are there, so the app still opens during a database outage. The API checks the
  session itself.
- A session without `echo_user` is a guest. Signing in turns that guest into the person.

Signing out waits for unsent changes, then removes the notes from the browser and closes the app in other tabs. What happens
when someone else signs in is in [database.md](database.md#sync).

## Echo's artwork

`make-echo-assets.mjs` cuts the still figure from `public/echo.png`, and makes `src/app/favicon.ico` from it. `make-echo-clips.py` cuts the moving clips (`hello`,
`thinking`, `reading`) from the videos in `public`. `components/echo.tsx` shows both.

## Hosting

The Vercel project is `visitecho`, for https://visitecho.vercel.app. Pushing to `main` on GitHub deploys it. For uploads with the Vercel CLI, `.vercelignore` keeps `.env` and
local files out of the upload. The variables below are set in the project, and a change needs a new deployment.

## Environment

`.env` is read only on the server, in `src/server/env.ts`: `MONGODB_URI`, `MONGODB_DB`, `GEMINI_API_KEY`,
`GEMINI_EMBEDDING_MODEL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`.

Optional: `SIGN_IN_REQUIRED` (`true` turns sign-in on), `AUTH_URL` (the app's address, if a proxy hides it), `GEMINI_CHAT_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_FALLBACK_MODEL` (`gemini-3.1-flash-lite`),
`ECHO_CONTEXT_TOKENS` (12000), `ECHO_DAILY_REPLIES` (300).
