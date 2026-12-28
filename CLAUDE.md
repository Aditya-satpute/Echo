@AGENTS.md

# Personal Space

A notes app that helps people discover what they never knew they knew. Echo, a blue furry cube, is its mascot and voice.
Next.js 16 (App Router), React 19, Tailwind 4, zustand, BlockNote, MongoDB Atlas, Gemini.

## Read before working on

| Topic | File |
| --- | --- |
| What the product is, its features and what is missing | `docs/product.md` |
| How the code fits together | `docs/architecture.md` |
| Collections, indexes, sync | `docs/database.md` |
| Embeddings, search, relations, Echo's answers | `docs/ai-system.md` |
| Why things are the way they are | `docs/decisions.md` |
| Colours, type, spacing, components | `DESIGN-notion.md` |

## Keep the docs true

Updating these files is part of every change, not a follow-up. Before finishing a task:

1. Update each file above that the change made wrong or incomplete. If none, leave them alone.
2. Add an entry to `docs/decisions.md` when a choice had real alternatives, or replaced an earlier one.
3. Move finished items out of "Not built yet" in `docs/product.md`, and add new known gaps.
4. In the final message, name the docs that changed.

Write what is true now, not a history (only `decisions.md` keeps history). State each fact in one file and link to it from
others. Keep each file readable in a few minutes: replace old text rather than appending. Never put secrets or people's
notes in them. Create a new file only when a topic no longer fits an existing one, and add it to the table.

## Commands

```bash
npm run dev                         # http://localhost:3000
npm run lint && npx tsc --noEmit    # after every change
npm test                            # budgets, chunks, grounding, ranking. Offline, a few seconds
npm run check:ui                    # main flows in installed Chrome, needs the app running. ONLY="phone" runs one
npm run check:signin                # sign-in with a stand-in for Google, see the top of the script for how to run it
npm run check:search                # search end to end, needs the app running
npm run check:echo                  # recall, memory, grounding with real Gemini, needs the app running
npm run check:relations             # connections and combining with real Gemini. Needs no app or database
npm run search:indexes              # state of the Atlas search indexes (-- --create makes them)
npm run embeddings:backfill         # embeds notes with a missing or outdated vector (-- --memory rebuilds memory)
```

The checks take a URL: `npm run check:ui -- http://localhost:3100`.

## Rules

- Anything secret or using MongoDB or Gemini lives in `src/server` and starts with `import "server-only"`.
- The user id comes from the session (`respondTo`), never from a request. Every query on user data filters by `userId`.
- Change notes only through `src/lib/store.ts`, and never in place. Sync and relations notice changes by reference.
- Colours and shadows come from the tokens in `src/app/globals.css`. Check both light and dark.
- Moving artwork needs a still version for people who prefer reduced motion.
- Prompts and retrieval change behaviour in ways types can't catch. Run `check:echo` after touching `src/server/echo`,
  and `check:relations` after `src/server/insight`.
- Logs carry sizes, ids and timings, never what people wrote.
- Test interface changes in `npm run dev` as well as a build. React mounts twice in dev, which has hidden a bug before.
- The live checks make temporary people in the configured database and remove them. Point `MONGODB_DB` at a scratch one anyway.
- Run `check:signin` after touching `src/server/signin.ts`, `google.ts`, `accounts.ts`, `session.ts`, or how `sync.ts` tells people apart.
