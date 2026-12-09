# App Bubulia

## Goal
Build a local Mac app that acts as a personal assistant. Store app data locally and request only the system permissions needed.

## Tech stack
- **App & build**
  - Build with <span style="color: #ffff00">Electron</span> + <span style="color: #ffff00">TypeScript</span>.
  - Use <span style="color: #ffff00">Electron Forge</span> to scaffold, build, and package.
- **Data**
  - Use <span style="color: #ffff00">SQLite</span> to read macOS iMessage chat data from `~/Library/Messages/chat.db`.
  - Reading this database requires the user to grant <span style="color: #ffff00">Full Disk Access</span>; attachments and some content may be stored separately or unavailable.
  - Keep an app-owned SQLite processing ledger at `join(app.getPath('userData'), 'message-processing.sqlite')`. On macOS, `userData` resolves under `~/Library/Application Support/` for the app. Do not use or modify the source Messages database for app-owned state.
  - New messages are recorded as `pending`. If a message's fingerprint changes, reset it to `pending`; mark it `processed` only after downstream processing succeeds.
- **Permission needed:** macOS blocks access to the iMessage database until the app is granted Full Disk Access.
- **UI**
  - Use <span style="color: #ffff00">React</span>.
  - Use <span style="color: #ffff00">shadcn/ui</span> with <span style="color: #ffff00">Tailwind CSS</span> for customizable, non-native macOS controls.
- **AI**
  - Use <span style="color: #ffff00">Vercel AI SDK</span> with <span style="color: #ffff00">@ai-sdk/anthropic</span> to call Claude.
  - Keep the API key out of the renderer and store it securely.
  - Claude requests send relevant message content to Anthropic; disclose this and get user consent.
- **Validation & testing**
  - Use <span style="color: #ffff00">Zod</span> to validate extracted event data.
  - Use <span style="color: #ffff00">Vitest</span> for unit tests.

## First feature
Read all iMessages from the rolling past 24 hours on app startup, every hour while the app is running, and when manually requested. Reads skip messages already chunked. Later, support RAG search, identify family schedule changes, and update the family calendar. Make monitoring frequency and calendar access clear to the user.

## RAG

Retrieval-augmented generation (RAG) finds relevant information in the local
message archive and supplies it to an AI model as evidence for an answer.

#### Pipeline

The planned ingestion and query flow is:

`imessage-reader` → `message-chunker` → local embeddings →
LanceDB storage and retrieval → relevant chunks sent to Claude

The reader and chunker are implemented. Currently, ingestion records chunk text
and chunk status in SQLite; embedding, LanceDB storage, and retrieval are
planned. The SQLite processing ledger tracks progress across ingestion stages;
its `processed` status is reserved for completion of all downstream stages.

#### Chunking

Chunking splits each message into ordered, source-linked text pieces of at most
1,200 Unicode characters, preserving chunk order for later embedding and
retrieval.

<details>
<summary>Chunking implementation details</summary>

The limit is defined by [`MAX_CHUNK_CHARACTERS`](../src/main/rag/message-chunker.ts#L3).
[`splitMessageText`](../src/main/rag/message-chunker.ts#L11) operates on Unicode
code points, prefers a whitespace boundary in the latter half of each chunk,
and falls back to the size limit if no such boundary exists. Empty or missing
message text produces an empty chunk.

[`chunkMessages`](../src/main/rag/message-chunker.ts#L37) applies this splitting
to messages and attaches each chunk's `sourceId` and sequential `chunkIndex`.
Chunk records are persisted alongside the processing state in SQLite.

<details>
<summary>How `sourceId` differs from `chunkIndex`</summary>

- **`sourceId`** identifies the original source message. It is stable and
  namespaced; for iMessages, it is `imessage:<Messages database row ID>`, such
  as `imessage:123`. It is the same across all chunks derived from that message.
- **`chunkIndex`** identifies a chunk's position within that source message. It
  starts at `0` and increments sequentially: `0, 1, 2, ...`. This is used to
  reconstruct the message in order.

Together, they form the chunk identity: `sourceId + chunkIndex`. For example,
one message split into three chunks has this structure:

```ts
// Chunk 0
{
  sourceId: 'imessage:123',
  chunkIndex: 0,
  text: 'First 1,200 characters...',
}

// Chunk 1
{
  sourceId: 'imessage:123',
  chunkIndex: 1,
  text: 'Next part...',
}

// Chunk 2
{
  sourceId: 'imessage:123',
  chunkIndex: 2,
  text: 'Final part...',
}
```

This is also combined with the content hash to create the persisted `chunkId`,
for example `imessage:123:<hash>:1`. Chunks are retrieved and ordered by
`chunkIndex` within a `sourceId`.

</details>

</details>

#### Embedding

The planned embedding stage generates local vectors with
`Xenova/all-MiniLM-L6-v2` using `@huggingface/transformers`. Inference will run
off the UI thread. This stage is not implemented yet.

#### Storage and retrieval

The planned `message-storing` stage stores message/chunk records and embeddings
in LanceDB, with full-text and vector indexes for keyword and semantic
retrieval. At query time, RAG retrieves relevant chunks rather than sending the
entire archive to the model. LanceDB storage and retrieval are not implemented
yet.

#### Processing ledger

The local SQLite ledger tracks which messages need processing. New or changed
messages are pending; a message is marked fully processed only after all
downstream stages succeed.

<details>
<summary>Database location, behavior, and schema</summary>

The database is `message-processing.sqlite` inside Electron's
`app.getPath('userData')` directory (under `~/Library/Application Support/` on
macOS). Its `message_processing_ledger` table is created automatically.

Each successful read upserts by `source_id`. Re-reading unchanged content
preserves its status; a changed fingerprint resets processing and replaces its
old chunks. Ledger metadata stores a SHA-256 fingerprint rather than raw text;
chunk text is stored in the separate `message_chunks` table. The Messages
source database remains read-only.

| Column | Type | Purpose |
| --- | --- | --- |
| `source_id` | `TEXT PRIMARY KEY` | Stable iMessage source ID, such as `imessage:123`. |
| `content_hash` | `TEXT` | SHA-256 fingerprint of message text and processing-relevant metadata. |
| `message_date_ms` | `INTEGER` | Message timestamp in Unix milliseconds. |
| `status` | `TEXT` | `pending` until all downstream processing succeeds, then `processed`. |
| `first_seen_at_ms` | `INTEGER` | When this app first observed the message. |
| `last_seen_at_ms` | `INTEGER` | Most recent successful manual or scheduled read that observed it. |
| `chunked_at_ms` | `INTEGER NULL` | When the message's chunk was saved. |
| `embedded_at_ms` | `INTEGER NULL` | Reserved for the future embedding stage. |
| `vector_stored_at_ms` | `INTEGER NULL` | Reserved for the future vector-store stage. |
| `processed_at_ms` | `INTEGER NULL` | When all downstream processing completed; cleared if its content changes. |

`message_chunks` stores `chunk_id`, `source_id`, `chunk_index`, `content_hash`,
`text`, and `created_at_ms`. Message text is split into chunks of up to 1,200
Unicode characters, preferring whitespace boundaries; chunk order preserves all
text. The transaction writes the chunks and sets `chunked_at_ms` together, so a
failed write does not mark a message as chunked.

</details>

## Later features
Appointments, job checks, reminders, and email grouping.

## Design
Start with a small, native-feeling Mac app. Keep messages as source records; use the SQLite ledger to identify pending or changed messages, chunk each message once, embed locally, retrieve relevant chunks, and send only those to Claude with message IDs and timestamps for source references. Separate message monitoring, event extraction, and calendar updates so each can be tested independently. Handle ambiguous details safely rather than silently creating incorrect events.
