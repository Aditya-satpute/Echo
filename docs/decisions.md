# Decisions

Newest first. Each says what was chosen, why, and what it costs. If one is replaced, mark it "Replaced by" and keep it.

## 2026-12-27: Docs are part of every change

`CLAUDE.md` says which files to update and when. Each fact lives in one file, so there is one place to correct.

## 2026-12-27: Notes stay local-first, and the server keeps a copy

Typing never waits for the network and the app works offline. Going through the server for every edit would be simpler to
reason about but slower. **Cost:** a sync layer, and real two-way sync still to build for several devices.

## 2026-12-27: Guest accounts before Google sign-in

Private search needs to know who is asking, and there was no sign-in. Each browser gets a real user and session that Google
can later attach to, so no notes need moving. **Cost:** anyone can create guests, which matters before going public.

## 2026-12-27: Merge the two searches in our own code

Reciprocal Rank Fusion uses positions, because keyword and vector scores can't be compared. Atlas can merge by itself, but
doing it in Next.js lets one search answer when the other fails. Requested: no LangChain and no separate vector database.

## 2026-12-27: One 768-dimension vector per note, stored on the note

The smallest recommended size: a quarter of the storage of the full 3,072 for little loss. One document means a note and its
vector can't drift apart. **Cost:** long notes are only partly covered until there are chunks.

## 2026-12-27: Embed after saving, with the queue on the note itself

Saving doesn't wait for Gemini, and a failure only delays. No extra queue service. **Cost:** a retry needs a later save, a
search or the backfill to start it.

## 2026-12-27: Cut weak meaning matches by score and by gap

Vector search always returns something, even for nonsense. A single cut-off either let nonsense in or lost real matches, so
a slightly lower score passes if it stands out from the rest. **Cost:** needs tuning again for another model.

## 2026-12-26: Echo is shown as the whole 3D figure, moving where it speaks

Clips are cut from videos into animated WebP with transparency, so they sit on light and dark pages. The round face picture
was dropped. **Cost:** each clip is about 0.9 to 1.6 MB.

## 2026-12-26: Unrelated groups in Relations are laid out apart

Each connected group gets its own simulation and the groups are then packed with gaps. One simulation for everything made
unrelated notes look related.

## 2026-12-26: Follow Notion's design

`DESIGN-notion.md` is the reference, with Inter standing in for Notion's own font. It has no dark palette, so dark colours
follow Notion's app.

## 2026-12-26: Understanding starts as word statistics behind one file

Relations and Echo's answers go through `knowledge.ts`, so they could be useful before any AI and be replaced without
touching the interface. Search was the first to move to the server.
