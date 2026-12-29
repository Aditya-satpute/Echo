# Decisions

Newest first. Each says what was chosen, why, and what it costs. If one is replaced, mark it "Replaced by" and keep it.

## 2026-12-29: Without a Gemini key, Echo asks for one

A missing key used to look like an outage: Echo matched words and said to try again in a minute, which never helped. Now the person is
told what to add, and the question stays open. Saving Echo's message in the discussion was the alternative, but it would count as the
answer and be read back later as part of the conversation. **Cost:** on a public site, visitors would see a message meant for whoever runs it.

## 2026-12-28: Every new account gets its own copy of nine starter notes

An empty app didn't show what it is for. The server gives the copy once and marks the account, so deleted notes stay deleted in every
browser. The browser making them, as the first samples were, can't know that. Showing shared notes to everyone was the other
alternative, but then nobody could edit them and Echo would need an exception to "only your own notes". Vectors are shared between
unedited copies, and connections are written by hand, so a new account costs no Gemini. **Cost:** the notes are stored once per account.

## 2026-12-28: A new account starts empty

**Replaced by** "Every new account gets its own copy of nine starter notes".

Every browser used to start with the same 14 sample notes, which then synced into each account. It looked as if people saw each
other's notes, and embedding them used Gemini's quota. Showing samples without saving them was the alternative. The samples now live
in `tests`. Accounts that already hold them keep them until their owner removes them. **Cost:** a first visit has nothing to show how notes connect.

## 2026-12-27: Sign-in waits behind a switch

The app should open without it for now. `SIGN_IN_REQUIRED=true` turns it on, and guests fill in until then, so no code had to go and
no notes are lost at the switch. **Cost:** two ways in to keep working, and anonymous use of Gemini until it is on.

## 2026-12-27: Sign-in is required, and replaces guests

**On hold**, see "Sign-in waits behind a switch".

An account means the notes are found again in any browser, and the app is not open to anonymous use of Gemini. Keeping guests with
optional sign-in was the alternative. Existing guests become the person who signs in, so nothing moves. **Cost:** nobody can try the
app before signing in.

## 2026-12-27: Google sign-in is our own small code

Sessions and users already existed, so only Google's two requests were missing. Auth.js would bring its own tables and sessions, and
its version 5, made for the App Router, is still a beta. The variable names and callback address follow Auth.js, so switching stays easy. **Cost:** we look after
the state, nonce and PKCE checks, which `npm run check:signin` tests.

## 2026-12-27: Gemini finds connections, and quotes prove them

Shared words connected notes that had nothing to do with each other. Now a connection needs a reason and an exact quote from both
notes, checked by our code. Vectors alone were the alternative, but closeness gives no reason or title. **Cost:** a call of about
10 seconds when notes changed, and nothing new is found while Gemini can't be reached.

## 2026-12-27: Known connections stay, and new notes are added to them

Asking about everything each time gave different groups each time. **Cost:** a title may age as a group grows. "Look again" starts over.

## 2026-12-27: Combining writes a new note, with no fallback

Pasting parts together is not combining. If Gemini can't be reached the person is told, and nothing is made.

## 2026-12-27: Pages wait for the notes, not the frame around them

The frame used to leave the page out until the notes were read. Next checks that a layout always renders its page, and printed
a long error on every load. `when-ready.tsx` now does the waiting inside each page. Turning the check off was the alternative.
Tailwind also only looks in `src`, so editing docs or tests no longer refreshes the app.

## 2026-12-27: Echo may talk normally, and each part says where it comes from

Every sentence used to need a quote, so "who are you" and "list my folders" failed. Now only claims about the person need one.
General knowledge is allowed when asked for, and labelled. This loosens the earlier "strictly from notes" rule. **Cost:** Echo's
own talk is held back by the prompt, not by a check.

## 2026-12-27: Echo answers without the database

When Atlas was unreachable, every question fell back to word matching. The notes are in the browser anyway, so it now sends the
useful ones for Gemini to answer from. **Cost:** a route without a session. It is limited, and refuses while the database works.

## 2026-12-27: Echo must prove each point with an exact quote

Asking a model to stay with the notes is not enough, so code checks every quote against what was sent and removes the rest.
**Cost:** answers arrive whole rather than word by word, and a fair point with a sloppy quote can be lost.

## 2026-12-27: Memory is a summary that points to messages

Summaries lose details and can't be trusted as evidence. Statements carry the id of the message they came from, and Echo
reads and quotes that message. Everything but notes and messages can be rebuilt.

## 2026-12-27: Long notes and past exchanges share one collection

`passages` holds both, because the free Atlas tier allows three search indexes in all. Short notes keep only their own
vector, so most notes are not paid for twice.

## 2026-12-27: Read 12,000 tokens, not a million

The model would take far more, but a tight selection is cheaper, faster and keeps attention on what matters.

## 2026-12-27: gemini-3.5-flash-lite, with a second model behind it

Of the current models we tried, it was the one that answered reliably, in about two seconds. Larger ones were overloaded.
**Cost:** less subtle answers. Change `GEMINI_CHAT_MODEL` and run `check:echo` to compare.

## 2026-12-27: Docs are part of every change

`CLAUDE.md` says which files to update and when. Each fact lives in one file, so there is one place to correct.

## 2026-12-27: Notes stay local-first, and the server keeps a copy

Typing never waits for the network and the app works offline. Going through the server for every edit would be simpler to
reason about but slower. **Cost:** a sync layer, and real two-way sync still to build for several devices.

## 2026-12-27: Guest accounts before Google sign-in

**Replaced by** "Sign-in is required, and replaces guests".

Private search needs to know who is asking, and there was no sign-in. Each browser gets a real user and session that Google
can later attach to, so no notes need moving. **Cost:** anyone can create guests, which matters before going public.

## 2026-12-27: Merge the two searches in our own code

Reciprocal Rank Fusion uses positions, because keyword and vector scores can't be compared. Atlas can merge by itself, but
doing it in Next.js lets one search answer when the other fails. Requested: no LangChain and no separate vector database.

## 2026-12-27: One 768-dimension vector per note, stored on the note

The smallest recommended size: a quarter of the storage of the full 3,072 for little loss. One document means a note and its
vector can't drift apart. Long notes have since gained `passages` as well.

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

Replaced for relations by "Gemini finds connections" (2026-12-27). Word search remains.

Relations and Echo's answers go through `knowledge.ts`, so they could be useful before any AI and be replaced without
touching the interface. Search was the first to move to the server.
