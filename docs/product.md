# Product

Personal Space is a place to write notes that, over time, shows people what they think. Most notes apps store thoughts.
This one brings them back: it connects notes, asks about them and lets people question their own thinking.

**For:** people who write to think, such as journals, ideas, decisions and learning.

**Principles**

- Echo talks like a companion, from the person's own notes. It quotes them, says so when it finds nothing, and labels anything
  that is general knowledge.
- Writing comes first. It is instant and works offline.
- It should feel like Notion: calm, familiar, out of the way.

## What works today

| Area | What people can do |
| --- | --- |
| **Home** | See a greeting and a question from Echo that changes daily, capture a thought, open recent notes, see connections they haven't made |
| **Notes** | Write in a block editor with `/` commands, callouts, bookmarks, embeds (YouTube, Vimeo, Loom, Figma, Spotify, CodePen) and files up to 10 MB. Link notes with `@`. Set an icon, folder, category and tags. Mark favourites |
| **Organising** | Nest folders, drag notes into them, browse by tag, restore from trash, resize or hide the sidebar |
| **Search** (Ctrl+K) | Open a pop-up with recent notes, search by word and by meaning, tick notes to combine them into one, pass the question to Echo |
| **Discussion** | Start from Echo's topic or ask a question. Chat with Echo normally, or ask about folders, tags and counts. It answers from the notes and past discussions, with numbered links to the quotes behind each point, understands follow-ups, and says so when the notes don't hold an answer. Save the discussion as a note |
| **Relations** | See notes as a web, with unrelated groups apart. Filter by "Linked by you" and "Found for you". Turn a found connection into a link |
| **Account** | Nothing to sign up for. Each browser gets a private guest account, and its notes, folders and discussions are copied to the cloud |

A first visit starts with sample notes, which can be removed together. There are light and dark themes and a phone layout.

## Not built yet

- Google sign-in. Until then there is no way to reach the same notes from a second browser.
- Relations and Echo's opening topics made by an LLM. They use word matching, see [ai-system.md](ai-system.md).
- Live sync between devices.
- Answers that appear word by word. They are checked first, so they arrive whole after about two seconds.
- File storage. Files sit inside the note.

## Known gaps

- A note over 4 MB with its files stays in the browser only. The person is told.
- Echo's quotes are checked word for word, but its reading of them can still be wrong. The person sees the quote to judge.
- A deleted note is never used again, but a discussion that quoted it still contains that quote.
- If the database can't be reached, Echo still answers from the notes in the browser, found by words only and without memory of
  other discussions. If Gemini can't be reached either, it quotes notes that share words, and says so.
- What Echo says as itself is not checked against quotes, so a claim about the person could slip in there. The prompt forbids it.
- Gemini's free tier embeds 100 texts a minute. A large first sync takes several minutes to be searchable by meaning.
- Clearing cookies starts a new guest. Notes still in that browser upload again, but the old copy can't be reached.
- Replies are limited per person, but guests are free to create, so a public site could still have its Gemini quota used up. Add sign-in first.
- Some labels overlap in large groups in Relations until zoomed in.
