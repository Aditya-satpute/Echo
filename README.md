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
| `src/lib/knowledge.ts` | Search, relations, Echo's questions and answers |
| `src/lib/seed.ts` | Sample notes for the first visit |

## Design

`DESIGN-notion.md` is the reference. Its tokens live at the top of `src/app/globals.css`, next to the shared button, card
and scrollbar styles. `src/components/page.tsx` is the top bar and scroll area every screen uses.

## What is real today

Notes are stored in this browser only. There is no account, sync or backup yet.

`src/lib/knowledge.ts` runs on word statistics (TF-IDF), not AI. It matches shared words, not meaning, and Echo
only quotes existing notes. It is the one place to replace when adding embeddings, RAG and an LLM:

- `searchNotes`: vector search
- `findRelations`: relations derived by an LLM
- `echoPrompts` and `askEcho`: questions and answers grounded in retrieved notes

## Echo

`public/echo.png` is the original artwork. `node scripts/make-echo-assets.mjs` derives the transparent cutout and the
avatar from it. `python scripts/make-echo-clips.py` cuts Echo out of the videos in `public` and writes the moving
versions: `echo-hello`, `echo-thinking` and `echo-reading`. Name one, such as `reading`, to remake only that.
