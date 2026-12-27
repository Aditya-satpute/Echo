# Product

Personal Space is a place to write notes that, over time, shows people what they think. Most notes apps store thoughts.
This one brings them back: it connects notes, asks about them and lets people question their own thinking.

**For:** people who write to think, such as journals, ideas, decisions and learning.

**Principles**

- Echo speaks from the person's own notes. It quotes them and says so when it finds nothing.
- Writing comes first. It is instant and works offline.
- It should feel like Notion: calm, familiar, out of the way.

## What works today

| Area | What people can do |
| --- | --- |
| **Home** | See a greeting and a question from Echo that changes daily, capture a thought, open recent notes, see connections they haven't made |
| **Notes** | Write in a block editor with `/` commands, callouts, bookmarks, embeds (YouTube, Vimeo, Loom, Figma, Spotify, CodePen) and files up to 10 MB. Link notes with `@`. Set an icon, folder, category and tags. Mark favourites |
| **Organising** | Nest folders, drag notes into them, browse by tag, restore from trash, resize or hide the sidebar |
| **Search** (Ctrl+K) | Open a pop-up with recent notes, search by word and by meaning, tick notes to combine them into one, pass the question to Echo |
| **Discussion** | Start from Echo's topic or ask a question. Echo answers with quotes from the notes and a follow-up. Save the discussion as a note |
| **Relations** | See notes as a web, with unrelated groups apart. Filter by "Linked by you" and "Found for you". Turn a found connection into a link |
| **Account** | Nothing to sign up for. Each browser gets a private guest account, and its notes and folders are copied to the cloud |

A first visit starts with sample notes, which can be removed together. There are light and dark themes and a phone layout.

## Not built yet

- Google sign-in. Until then there is no way to reach the same notes from a second browser.
- An LLM behind Echo. Answers and relations use word matching, see [ai-system.md](ai-system.md).
- RAG and splitting long notes into chunks.
- Syncing discussions, and live sync between devices.
- File storage. Files sit inside the note.

## Known gaps

- A note over 4 MB with its files stays in the browser only. The person is told.
- Only the first 8,000 characters of a note can be found by meaning. Words are found anywhere.
- Clearing cookies starts a new guest. Notes still in that browser upload again, but the old copy can't be reached.
- Guests are free to create, so a public site could have its Gemini quota used up. Add sign-in or rate limits first.
- Some labels overlap in large groups in Relations until zoomed in.
