# Personal Space

A notes app that helps you discover what you never knew you knew.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With the app running, `npm run check:ui` drives the main flows in your installed Chrome.

## Setup

Add a `.env` file:

| Variable | What it is |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB` | The Atlas connection and database name |
| `GEMINI_API_KEY` | From [Google AI Studio](https://aistudio.google.com/apikey). Without it Echo asks for it instead of answering |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | An OAuth client of type "Web application" from Google Cloud |

Sign-in is off until you add `SIGN_IN_REQUIRED=true` and restart. Until then the two Google values are not needed.

In Google Cloud, under the OAuth client's **Authorized redirect URIs**, add `http://localhost:3000/api/auth/callback/google`, and
the same path on your own domain when you publish. While the consent screen is in testing, only its test users can sign in.

Then make the three search indexes, once per database:

```bash
npm run search:indexes -- --create
```

With the app running, `npm run check:search` tests search from end to end and `npm run check:echo` tests
Echo's answers. `npm test` needs neither the app nor a network.

## Documentation

- [Product](docs/product.md): what it does, and what is missing
- [Architecture](docs/architecture.md): how the code fits together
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
