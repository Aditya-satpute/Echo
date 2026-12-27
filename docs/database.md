# Database

MongoDB Atlas, database `echo`. The types are in `src/server/db.ts`, which is the source of truth for fields.

## Collections

**users**, one per person

| Field | Meaning |
| --- | --- |
| `kind` | `guest`, or `member` once an account is linked |
| `name`, `email`, `image` | Empty until Google sign-in |
| `accounts` | `{ provider, subject, linkedAt }`. `subject` is Google's id for the person |
| `createdAt`, `lastSeenAt` | |

**sessions**, one per browser: `_id` (SHA-256 of the cookie), `userId`, `createdAt`, `expiresAt` (one year).

**notes**, one per note

| Field | Meaning |
| --- | --- |
| `userId`, `id` | Owner, and the id made in the browser. Unique together, not alone: sample notes share ids between people |
| `title`, `icon`, `folderId`, `category`, `tags`, `favorite`, `sample` | As in the app |
| `content` | BlockNote blocks, including files |
| `text`, `links` | Worked out from `content` on the server. Search reads `text` |
| `trashedAt`, `trashed` | When, and the same as a boolean because search indexes filter on it |
| `createdAt`, `updatedAt`, `syncedAt` | `updatedAt` moves only when the title or content is edited |
| `embedding` | See below |

**folders**: `userId`, `id`, `name`, `parentId`, `sample`, `createdAt`, `syncedAt`.

Discussions are only in the browser for now.

## The embedding field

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
| folders | `userId`, `id`, unique | Reads and saves |

Search indexes on `notes` are made once per database with `npm run search:indexes -- --create`. Their definitions are in
`src/server/search-indexes.ts`. If they are missing, Atlas returns no results rather than an error.

- `notes_text` (Search): title, tags and text, filtered by user and trash.
- `notes_vector` (Vector Search): `embedding.vector`, 768 dimensions, cosine, filtered by user, trash and space.

## Sync

The browser is the source of truth for its own notes. `src/lib/sync.ts` keeps a record of what the server has, compares
it with the store and sends the difference, so an interrupted sync picks up where it stopped. One tab does this at a time.

The first time a browser meets an account, it downloads what the account holds. For the same note, the later `updatedAt`
wins. After that, changes only travel up. Two devices on one account will need changes to travel down as well.

## Changing it

- New note field: `src/lib/types.ts`, then `saveNote` and `toNote` in `src/server/notes.ts`.
- New searchable or filterable field: also `search-indexes.ts`, then update the index in Atlas.
