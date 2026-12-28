# Database

MongoDB Atlas, database `echo`. The types are in `src/server/db.ts`, which is the source of truth for fields.

## Collections

**users**, one per person

| Field | Meaning |
| --- | --- |
| `kind` | `guest`, or `member` once signed in with Google. Guests are only made while [sign-in is off](architecture.md#sessions) |
| `name`, `email`, `image` | From Google, refreshed at each sign-in. Empty for guests |
| `accounts` | `{ provider, subject, linkedAt }`. `subject` is Google's id for the person |
| `starter` | `due`, then `given` once the account has its starter notes. Never given again, even if they are deleted. Members from before 2026-12-28 have neither |
| `createdAt`, `lastSeenAt` | |

**sessions**, one per browser: `_id` (SHA-256 of the cookie), `userId`, `createdAt`, `expiresAt` (one year).

**notes**, one per note

| Field | Meaning |
| --- | --- |
| `userId`, `id` | Owner, and the id made in the browser. Unique together, not alone: starter notes share ids between people |
| `title`, `icon`, `folderId`, `category`, `tags`, `favorite` | As in the app |
| `content` | BlockNote blocks, including files |
| `text`, `links` | Worked out from `content` on the server. Search reads `text` |
| `sample` | A starter note the person hasn't edited |
| `trashedAt`, `trashed` | When, and the same as a boolean because search indexes filter on it |
| `createdAt`, `updatedAt`, `syncedAt` | `updatedAt` moves only when the title or content is edited |
| `embedding` | See below |

**folders**: `userId`, `id`, `name`, `parentId`, `sample`, `createdAt`, `syncedAt`.

**threads**, one per discussion: `userId`, `id`, `title`, dates, and

| Field | Meaning |
| --- | --- |
| `topics` | What it is about now |
| `memory` | Summary, statements (each with the id of the message it came from), open questions, quoted notes, and `through`: how far it reaches |
| `replying` | A short lease while Echo answers |

**messages**, one per message: `userId`, `threadId`, `id`, `from`, `text`, `quotes`, `question`, `at`, and `replyTo` on Echo's
answers. Stored messages are never changed.

**passages**, text with its own vector: `kind` is `note` (part of a note over 1,600 characters, `key` is its position) or
`exchange` (something said and Echo's answer, `key` is the message id). `parentId` is the note or discussion.

Notes and messages are the source of truth. Vectors, `passages` and `memory` can all be rebuilt from them with
`npm run embeddings:backfill -- --memory`.

## The embedding field

The same on `notes` and `passages`.

| Field | Meaning |
| --- | --- |
| `status` | `pending` (waiting, or the words changed), `ready`, or `empty` (nothing to embed) |
| `vector` | 768 floats, stored as compact binary |
| `space` | `model/dimensions/version`. Search only compares vectors with the same one |
| `model`, `dimensions`, `version`, `embeddedAt` | How and when it was made |
| `sourceHash` | Hash of the embedded words. Unchanged words are never embedded twice |
| `attempts`, `retryAt`, `lease`, `error` | Retrying after a failure |

## Indexes

Ordinary indexes are made on the first connection:

| Collection | Index | For |
| --- | --- | --- |
| users | `accounts.provider`, `accounts.subject`, unique | One user per Google account |
| sessions | `expiresAt` (TTL), `userId` | Expiry |
| notes | `userId`, `id`, unique | Reads and saves |
| notes | `embedding.status`, `trashed`, `embedding.retryAt` | The embedding queue |
| notes | `embedding.sourceHash`, where `sample` | Reusing vectors of starter notes |
| notes | `userId`, `links` | Notes that link to a note |
| notes | `userId`, `trashed`, `updatedAt` | "What did I write this week?" |
| folders, threads | `userId`, `id`, unique | Reads and saves |
| passages | `userId`, `kind`, `parentId`, `key`, unique | Updating and deleting |
| messages | `userId`, `threadId`, `id`, unique, and with `at` | Reading a discussion in order |
| messages | `userId`, `threadId`, `replyTo`, unique | One answer per message |
| messages | `userId`, `replyTo`, `at` | Limits on replies |

Search indexes are made once per database with `npm run search:indexes -- --create`. Their definitions are in
`src/server/search-indexes.ts`. If they are missing, Atlas returns no results rather than an error.

- `notes_text` (Search): title, tags and text, filtered by user and trash.
- `notes_vector` (Vector Search): `embedding.vector`, 768 dimensions, cosine, filtered by user, trash and space.
- `passages_vector` (Vector Search): the same on `passages`, also filtered by `kind`.

That is three, the most the free Atlas tier allows. A scratch database needs its own cluster or a paid tier.

## Sync

The browser is the source of truth for its own notes. `src/lib/sync.ts` keeps a record of what the server has, compares
it with the store and sends the difference, so an interrupted sync picks up where it stopped. One tab does this at a time.

The first time a browser meets an account, it downloads what the account holds. For the same note, the later `updatedAt`
wins, and for the same discussion the one with more messages. After that, changes only travel up. Two devices on one account will need changes to travel down as well.

The record also says whose notes the browser holds. If someone else signs in there, the notes are swapped for theirs and never
mixed: edits the first person's account doesn't have yet are set aside in the browser until they return. Notes nobody owns, or that
belonged to a guest, join whoever signs in, except unedited starter notes. Sync names the person it sends for (`x-echo-user`), so a stale tab is refused.

## Changing it

- New note field: `src/lib/types.ts`, then `saveNote` and `toNote` in `src/server/notes.ts`.
- New searchable or filterable field: also `search-indexes.ts`, then update the index in Atlas.
