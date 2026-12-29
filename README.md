<div align="center">

<img src="public/echo-cutout.png" alt="Echo, a small furry blue cube, waving" width="220">

# Echo

**Discover what you never knew you knew.**

Echo is a notes app that finds the ideas that belong together across your notes, and answers your questions with quotes from what you wrote.

### [Landing page](https://aditya-satpute.github.io/visitecho) &nbsp;·&nbsp; [Open the app](https://visitecho.vercel.app)

</div>

![Echo's home page: a greeting from Echo, recent notes, and connections between notes](images/homepage.png)

## What it does

- **Write.** A block editor with `/` commands, links between notes, folders and tags. It is instant and works offline.
- **Search** by word and by meaning, so a note can be found even if you forgot how you phrased it.
- **Ask Echo.** It answers from your notes and past discussions, and links each point to the line it came from.
- **See connections.** Echo groups notes that share an idea. Every connection has a reason and a quote from both notes.
- **Combine** up to ten notes into one new note, organised by idea.

## Architecture

You edit notes in the browser. The server keeps a copy and does what a browser can't: search by meaning, and answer questions.

```mermaid
flowchart LR
  subgraph Browser
    V[Editor and views] --> S[Store] --> I[(IndexedDB)]
    S --> Y[Sync]
    D[Discussion]
    F[Search]
    C[Relations]
  end
  subgraph Server["Next.js server"]
    N[Notes API]
    P[Answer pipeline]
    H[Hybrid search]
    X[Connections and combining]
  end
  M[(MongoDB Atlas<br/>notes and vectors)]
  G[Gemini<br/>embeddings and text]

  Y --> N --> M
  N -->|after saving| G
  F --> H
  D --> P --> H
  H --> M
  H -->|embeds the question| G
  P --> G
  C --> X --> G
```

| Part | Built with |
| --- | --- |
| Interface | Next.js 16 (App Router), React 19, Tailwind 4, BlockNote editor, Zustand |
| Local storage | IndexedDB |
| Database | MongoDB Atlas |
| Search | Atlas Search for words, Atlas Vector Search for meaning |
| AI | Google Gemini: `gemini-embedding-001` for vectors, `gemini-3.5-flash-lite` for text |
| Sign-in | Google OAuth |
| Hosting | Vercel |

### Saving a note

Typing never waits for the network. The browser saves first, and the rest happens behind it.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant M as MongoDB
  participant G as Gemini
  B->>B: Save to IndexedDB
  Note over B: About 2 seconds after typing stops
  B->>S: Send what changed
  S->>M: Store the note, mark it as pending
  S-->>B: Saved
  S->>G: Embed the text
  G-->>S: 768 numbers that stand for its meaning
  S->>M: Store the vector
```

- **Interrupted syncs continue.** The browser remembers what the server already has and sends only the difference.
- **A failed embedding only delays.** The note stays in the queue and is tried again. Until then it is found by words.
- **Long notes are split.** Over 1,600 characters, a note also gets overlapping passages with their own vectors, so a detail deep inside can be found.

### Finding notes: hybrid search

Two searches run at once. **Keyword search** finds notes that use your words. **Semantic search** finds notes that mean the same thing, even if they share no words with your question.

The two scores can't be compared, so only positions count. This is Reciprocal Rank Fusion: each list gives a note `1 / (60 + position)`, and a note found by both rises to the top.

| Note | By words | By meaning | Merged score |
| --- | --- | --- | --- |
| **A** | 1st | 2nd | 1/61 + 1/62 = **0.0325** |
| B | | 1st | 1/61 = 0.0164 |
| C | 2nd | | 1/62 = 0.0161 |

Vector search always returns a "nearest" note, even for nonsense, so results that aren't close enough are dropped before merging. If one search fails, the other still answers.

### Answering a question

```mermaid
flowchart LR
  Q([Question]) --> P[Plan] --> R[Retrieve] --> C[Select] --> W[Write] --> K{Check}
  K -->|pass| A([Answer with sources])
  K -->|a part fails: one more try| W
```

1. **Plan.** A follow-up such as "why is that?" is rewritten so it makes sense alone, with up to three searches to run. A clear first question skips this.
2. **Retrieve.** Hybrid search runs for each wording. Notes just quoted, past discussions and close neighbours of the best notes are added.
3. **Select.** A model does better with a tight selection than with everything. Echo works within 12,000 tokens by default and guarantees each source a share. Room that one doesn't use passes to the others.
4. **Write.** Gemini answers in parts, and says where each part comes from.
5. **Check.** Echo's own code compares every quote, word for word, with the text it came from. If a part fails, Echo tries once more. If your notes don't hold an answer, it says so.

```mermaid
pie showData
  title What an answer may read, in % of the budget
  "Your notes" : 40
  "This conversation" : 20
  "Folders, tags and titles" : 12
  "Background" : 10
  "Past discussions" : 10
  "Related notes" : 8
```

Echo also remembers. The last 8 messages are kept word for word, older ones are summarised, and every exchange can be found again from another discussion.

### Finding connections

Gemini compares the notes and suggests groups, with a reason and a quote from both sides of each connection. Code then drops any connection whose quotes aren't really in the notes, and any that Gemini itself rated weak. When a note changes, only new and changed notes are asked about.

### Accounts and privacy

- Signing in uses Google's authorization code flow with PKCE. The database stores only a hash of the session cookie.
- The person is always worked out from the session, never from the request, and every query on notes is limited to that person.
- Keys stay on the server, and logs hold sizes and timings, never what people wrote.
- The text of notes, searches and discussions is sent to Google's Gemini to be processed.

### When something is down

| If this is unavailable | Then |
| --- | --- |
| The network | You keep writing. Changes are sent later |
| The database | Echo answers from the notes in your browser, found by words |
| Gemini | Search works by words, and Echo quotes notes that match |
| The Gemini key | Echo asks for one, and the question stays open |

### Where things are

| Path | What it holds |
| --- | --- |
| `src/app` | Pages and API routes. Both are thin |
| `src/components` | The interface, one `*-view.tsx` per screen |
| `src/lib` | The store, sync, word search and shared code |
| `src/server` | Sessions, database, embeddings and search |
| `src/server/echo` | How Echo answers and remembers |
| `src/server/insight` | Finding connections and combining notes |
| `tests`, `scripts` | Offline tests, live checks and database tools |

## Run it yourself

You need Node.js 22, a MongoDB Atlas cluster and a Gemini API key.

```bash
git clone https://github.com/Aditya-satpute/Echo.git
cd Echo
npm install
```

Add a `.env` file:

| Variable | What it is |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB` | The Atlas connection and database name |
| `GEMINI_API_KEY` | From [Google AI Studio](https://aistudio.google.com/apikey). Without it Echo asks for it instead of answering |
| `GEMINI_EMBEDDING_MODEL` | Optional. `gemini-embedding-001` unless set |
| `SIGN_IN_REQUIRED` | Optional. `true` asks people to sign in with Google. Otherwise each browser gets a guest account |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Only for sign-in: an OAuth client of type "Web application" from Google Cloud |

Make the three search indexes, once per database, then start the app:

```bash
npm run search:indexes -- --create
npm run dev
```

Open http://localhost:3000.

**For Google sign-in,** add `http://localhost:3000/api/auth/callback/google` to the OAuth client's **Authorized redirect URIs**, and the same path on your own domain when you publish. While the consent screen is in testing, only its test users can sign in.

**To publish,** a push to `main` deploys to Vercel. Set the same variables in the Vercel project, and allow Vercel's connections under Network Access in Atlas.

## Check it

```bash
npm run lint && npx tsc --noEmit
npm test                  # offline, a few seconds
npm run check:ui          # the main flows in Chrome, with the app running
npm run check:search      # search from end to end, with the app running
npm run check:echo        # Echo's answers with real Gemini, with the app running
```

## Read more

- [Product](docs/product.md): what it does, and what is missing
- [Architecture](docs/architecture.md): routes, sessions and hosting
- [Database](docs/database.md): collections, indexes and sync
- [AI system](docs/ai-system.md): embeddings, search and Echo
- [Decisions](docs/decisions.md): why things are the way they are
- [Design](DESIGN-notion.md): the visual reference

## Remaking Echo's artwork

```bash
node scripts/make-echo-assets.mjs         # the still figure and the favicon, from public/echo.png
python scripts/make-echo-clips.py         # the moving clips, from the videos in public
python scripts/make-echo-clips.py reading # only one of them
```
