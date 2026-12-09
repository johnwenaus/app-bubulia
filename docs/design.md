# App Bubulia

## Goal
Build a local Mac app that acts as a personal assistant. Store app data locally and request only the system permissions needed.

## Tech stack
- **App & build**
  - Build with <span style="color: #ffff00">Electron</span> + <span style="color: #ffff00">TypeScript</span>.
  - Use <span style="color: #ffff00">Electron Forge</span> to scaffold, build, and package.
- **Data**
  - Use <span style="color: #ffff00">SQLite</span> to read macOS iMessage chat data from `~/Library/Messages/chat.db`.
  - Keep an app-owned SQLite processing ledger at `join(app.getPath('userData'), 'message-processing.sqlite')`. On macOS, `userData` resolves under `~/Library/Application Support/` for the app. Do not use or modify the source Messages database for app-owned state.
  - New messages are recorded as `pending`. If a message's fingerprint changes, reset it to `pending`; mark it `processed` only after downstream processing succeeds.
- **Permission needed:** macOS blocks access to the iMessage database until the app is granted <span style="color: #ffff00">Full Disk Access</span>.
- **UI**
  - Use <span style="color: #ffff00">React</span>.
  - Use <span style="color: #ffff00">shadcn/ui</span> with <span style="color: #ffff00">Tailwind CSS</span> for customizable, non-native macOS controls.
- **AI**
  - Use <span style="color: #ffff00">Vercel AI SDK</span> with <span style="color: #ffff00">@ai-sdk/anthropic</span> to call Claude.
  - Keep the API key out of the renderer and store it securely.
  - Claude requests send relevant message content to Anthropic; disclose this and get user consent.
  - <span style="color: #ffff00">RAG (retrieval-augmented generation)</span>
    - <span style="color: #ffff00">Chunk storage</span>: Store chunk text and its embeddings in the app-owned SQLite processing ledger at `join(app.getPath('userData'), 'message-processing.sqlite')`.
    - <span style="color: #ffff00">Embeddings</span>: Use <span style="color: #ffff00">@huggingface/transformers</span> with <span style="color: #ffff00">Xenova/all-MiniLM-L6-v2</span> to generate normalized 384-dimensional vectors locally in the Electron main process.
    - <span style="color: #ffff00">Vector database</span>: Use <span style="color: #ffff00">LanceDB</span> (`@lancedb/lancedb`) for local semantic chunk storage under `join(app.getPath('userData'), 'lancedb')`.
- **Validation & testing**
  - Use <span style="color: #ffff00">Zod</span> to validate extracted event data.
  - Use <span style="color: #ffff00">Vitest</span> for unit tests.

## First feature
Read all iMessages from the rolling past 24 hours on app startup and every hour while the app is running. When manually requested from the iMessage screen, allow the user to select the rolling past 24 hours, past week, or past month (30 days), and show an in-progress state until the read finishes. Reads skip messages already chunked. Later, support RAG search, identify family schedule changes, and update the family calendar. Make monitoring frequency and calendar access clear to the user.

## RAG

Retrieval-augmented generation (RAG) finds relevant information in the local
message archive and supplies it to an AI model as evidence for an answer.

<details>

<summary><span style="color: #ffff00">Pipeline</span> - Planned RAG flow: read, chunk, embed, retrieve, then send relevant chunks to Claude.</summary>
<br />

The planned ingestion and query flows are:

Ingestion:

`imessage-reader` → `message-chunker` → local embeddings → LanceDB storage

Query:

user question → relevant chunks retrieved from LanceDB → relevant chunks sent to Claude

The reader, chunker, and embedding stages are implemented. Chunk text and
embeddings are retained in SQLite, and storage into LanceDB is implemented.
Query-time retrieval is still planned. The SQLite processing ledger tracks
progress across ingestion stages; a message is marked `processed` only after
its current chunks have been written to LanceDB.


<br />
</details>

<details>

<summary> <span style="color: #ffff00">Chunking</span> - Splits each message into ordered, source-linked pieces of at most 1,200 Unicode characters.</summary>
<br />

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
<br />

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


<br />
</details>


<br />
</details>

<details>

<summary><span style="color: #ffff00">Embedding</span> - Each chunk is embedded locally after chunking.</summary>
<br />

The `message-embedder` stage generates normalized, 384-dimensional vectors
with `Xenova/all-MiniLM-L6-v2` using `@huggingface/transformers`. Inference runs
in Electron's main process, outside the renderer UI thread. The model is
downloaded from Hugging Face on first use and cached under the app's
`userData/models` directory; message text is processed locally and is not sent
to the model host.

Vectors are persisted in the app-owned SQLite ledger's
`message_chunk_embeddings` table. A message's `embedded_at_ms` is set only
after embeddings for all its current chunks have been stored. If embedding
fails, its chunks remain available for retry without chunking again. Changing
message content removes its old chunks and embeddings.


<br />
</details>

<details>

<summary><span style="color: #ffff00">Storage</span> - Writes embedded chunks to a local LanceDB table.</summary>
<br />

The `message-storing` stage writes each chunk's text, normalized embedding, and
source metadata (`chunk_id`, `source_id`, `chunk_index`, and content hash) to
the app-owned LanceDB database at `join(app.getPath('userData'), 'lancedb')`.
The stable `chunk_id` is the merge key, so retrying a write updates the same
record instead of appending a duplicate. A write also removes superseded chunk
records for that source message.

After every current chunk for a message has been stored, the app sets
`vector_stored_at_ms` and marks the message `processed` in one SQLite
transaction. This prevents normal reads from embedding or storing it again.
If LanceDB succeeds but the app stops before SQLite is updated, the next run
repeats the merge safely; the ledger marker alone is not the idempotency
mechanism.


<br />
</details>

<details>

<summary><span style="color: #ffff00">Retrieval</span> - Planned query-time search over the LanceDB chunk collection.</summary>
<br />

At query time, the app will search LanceDB for relevant chunks using semantic
vector search and keyword search, then return the matching text and source
metadata for use as evidence in the Claude request. Retrieval is separate from
ingestion and storage; it does not write or update stored chunks. This stage is
not implemented yet.


<br />
</details>

<details>

<summary><span style="color: #ffff00">Processing ledger</span> - Tracks message progress locally; messages are processed only after all downstream stages succeed.</summary>
<br />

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
| `status` | `TEXT` | `pending` until all chunks are stored in LanceDB, then `processed`. |
| `first_seen_at_ms` | `INTEGER` | When this app first observed the message. |
| `last_seen_at_ms` | `INTEGER` | Most recent successful manual or scheduled read that observed it. |
| `chunked_at_ms` | `INTEGER NULL` | When the message's chunk was saved. |
| `embedded_at_ms` | `INTEGER NULL` | When vectors for every current chunk were saved. |
| `vector_stored_at_ms` | `INTEGER NULL` | When all current chunks for the message were stored in LanceDB. |
| `processed_at_ms` | `INTEGER NULL` | When LanceDB storage completed; cleared if its content changes. |

`message_chunks` stores `chunk_id`, `source_id`, `chunk_index`, `content_hash`,
`text`, and `created_at_ms`. Message text is split into chunks of up to 1,200
Unicode characters, preferring whitespace boundaries; chunk order preserves all
text. The transaction writes the chunks and sets `chunked_at_ms` together, so a
failed write does not mark a message as chunked.

`message_chunk_embeddings` stores one JSON-encoded normalized vector and its
dimension for each `chunk_id`. Embeddings are saved per message in a transaction
and `embedded_at_ms` is set only when all current chunks have vectors.

<br />
</details>

## Later features
Appointments, job checks, reminders, and email grouping.

## Design
Start with a small, native-feeling Mac app. Keep messages as source records; use the SQLite ledger to identify pending or changed messages, chunk each message once, embed locally, retrieve relevant chunks, and send only those to Claude with message IDs and timestamps for source references. Separate message monitoring, event extraction, and calendar updates so each can be tested independently. Handle ambiguous details safely rather than silently creating incorrect events.
