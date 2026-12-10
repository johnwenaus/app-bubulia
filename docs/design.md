# App Bubulia

## Goal
Build a local Mac app that acts as a personal assistant. Store app data locally and request only the system permissions needed.

## Design considerations
- **Local-first, idempotent ingestion:** Messages stay read-only at source. A SHA-256 processing ledger tracks chunking, local embeddings, and vector storage; stable chunk IDs make retries safe, while content changes trigger reprocessing.
- **Privacy boundaries are explicit:** The Claude key stays in encrypted main-process storage; the UI discloses which context and excerpts are sent to Anthropic.
- **Evidence-grounded retrieval:** Local keyword and vector search combine with metadata filters and reciprocal-rank fusion; Claude cites source IDs, and no-match queries stay local.
- **Honest scope:** The app distinguishes implemented message search from planned calendar integration.

## Tech stack
- **App & build**
  - Build with $\color{red}{\textsf{Electron}}$ + $\color{red}{\textsf{TypeScript}}$.
  - Use $\color{red}{\textsf{Electron Forge}}$ to scaffold, build, and package.
- **Data**
  - Use  $\color{red}{\textsf{SQLite}}$ to read macOS iMessage chat data from `~/Library/Messages/chat.db`.
  - Keep an app-owned SQLite processing ledger at `join(app.getPath('userData'), 'message-processing.sqlite')`. On macOS, `userData` resolves under `~/Library/Application Support/` for the app. Do not use or modify the source Messages database for app-owned state.
  - New messages are recorded as `pending`. If a message's fingerprint changes, reset it to `pending`; mark it `processed` only after downstream processing succeeds.
- **Permission needed:** macOS blocks access to the iMessage database until the app is granted **Full Disk Access**.
- **UI**
  - Use $\color{red}{\textsf{React}}$
  - Use $\color{red}{\textsf{shadcn/ui}}$ with $\color{red}{\textsf{Tailwind CSS}}$ for customizable, non-native macOS controls.
- **AI**
  - Use $\color{red}{\textsf{Vercel AI SDK}}$ with $\color{red}{\textsf{@ai-sdk/anthropic}}$ to call Claude.
  - Keep the API key out of the renderer and store it securely in
    `claude-api-key.enc` under Electron's `app.getPath('userData')` directory
    using Electron secure storage. When secure storage is unavailable, saving
    and answering must fail explicitly rather than storing the key insecurely.
  - Before submission, disclose that prompts, recent chat context, and relevant message content are sent to Anthropic.
  - $\color{red}{\textsf{RAG}}$ (retrieval-augmented generation)**
    - $\color{red}{\textsf{Chunk storage}}$: Store chunk text and its embeddings in the app-owned SQLite processing ledger at `join(app.getPath('userData'), 'message-processing.sqlite')`.
    - $\color{red}{\textsf{Embeddings}}$: Use $\color{red}{\textsf{@huggingface/transformers}}$ with $\color{red}{\textsf{Xenova/all-MiniLM-L6-v2}}$ to generate normalized 384-dimensional vectors locally in the Electron main process.
    - $\color{red}{\textsf{Vector database}}$: Use $\color{red}{\textsf{LanceDB}}$ (`@lancedb/lancedb`) for local semantic chunk storage under `join(app.getPath('userData'), 'lancedb')`.
- **Validation & testing**
  - Use $\color{red}{\textsf{Zod}}$ to validate extracted event data.
  - Use $\color{red}{\textsf{Vitest}}$ for unit tests.

## First feature
Read all iMessages from the rolling past 24 hours on app startup and every hour while the app is running. When manually requested from the iMessage screen, allow the user to select the rolling past 24 hours, past week, or past month (30 days). Reads skip messages already processed. Message retrieval and evidence-grounded answer generation are implemented; later, identify family schedule changes and update the family calendar. Make monitoring frequency and calendar access clear to the user.

## RAG

The RAG process is local-first: iMessage text is read, chunked, embedded, and
retrieved in the Electron main process. The macOS Messages database remains
read-only. The interface discloses what each submitted message-search request
sends to Claude.

#### Ingestion

Serially read selected messages, upsert source metadata and a SHA-256
fingerprint in SQLite, chunk changed/pending messages, embed with
`Xenova/all-MiniLM-L6-v2` locally, and merge 384-dimensional vectors plus text
into LanceDB. Chunk IDs are stable merge keys. Each message is marked processed
only after its current chunks are stored.

<details>

<summary>Chunking - Splits each message into ordered, source-linked pieces of at most 1,200 Unicode characters.</summary>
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

<summary>Embedding - Each chunk is embedded locally after chunking.</summary>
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

<summary>Storage - Writes embedded chunks to a local LanceDB table.</summary>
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

<summary>Processing ledger - Tracks message progress locally; messages are processed only after all downstream stages succeed.</summary>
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
| `handle` | `TEXT NULL` | iMessage sender handle. |
| `contact_name` | `TEXT NULL` | Locally resolved sender/contact name. |
| `chat_name` | `TEXT NULL` | Conversation display name. |
| `conversation_id` | `TEXT NULL` | Stable iMessage conversation identifier. |
| `is_from_me` | `INTEGER NULL` | Whether the message was sent by the local user. |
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

`message_search_feedback` stores the latest `up`, `down`, or `neutral` vote for
each query/chunk pair. The query is stored as a SHA-256 hash; votes stay local
and are not used to change ranking.

<br />
</details>

#### Retrieval

Parse date/contact constraints, refresh the relevant local window, and identify
eligible source IDs in SQLite. Embed the question locally, search LanceDB
semantically and SQLite by keywords, filter by sender/date, and combine results
with reciprocal-rank fusion. Return up to 200 source messages, represented by
their highest-ranked chunk.

<details>

<summary>Retrieval - Hybrid semantic and keyword search with local sender/date filtering.</summary>
<br />

At query time, the app parses supported relative date phrases (for example,
"last week" means the trailing seven days) and recognized contact names.
Constrained queries refresh the corresponding rolling message window so sender
and date metadata is current. The local SQLite ledger filters eligible source
messages before vector ranking; exact keyword candidates are searched from the
ledger, then combined with LanceDB semantic results using reciprocal-rank
fusion. Up to 200 distinct source messages are returned with sender, date, and
source metadata, represented by each message's highest-ranked matching chunk.
search feedback is saved locally per query and chunk. Retrieval and filtering
run locally and do not update stored chunks. Answer generation is a separate
step: each submitted prompt sends recent conversation context and up to 50
top-ranked excerpts to Claude Haiku 5.5. The interface discloses this before
the user sends a prompt.
The current draft question is persisted locally and restored after app
restart; chat history, generated answers, and displayed evidence remain in
memory while the app is open and are not persisted.


<br />
</details>

#### Answer generation

Each prompt triggers local retrieval and a concise, evidence-grounded answer.
Claude's answer streams into the conversation as it is generated. Questions
and answers remain together in chronological order, and the conversation
scrolls to the latest turn. Users can inspect the evidence sent to Claude.

<details>

<summary>Chat-style question</summary>
<br />

Questions and answers appear together in a scrollable conversation. Each
request includes up to 10 previous exchanges; local retrieval uses the latest
question plus up to three preceding user questions. Enter sends a prompt;
Shift+Enter adds a newline.

<br />
</details>

<details>

<summary>Claude request and evidence</summary>
<br />

With matching results, the main process sends Claude Haiku 5.5 the latest
question, recent chat context, and up to 50 retrieved excerpts with source ID,
sender, date, and text. Claude uses history only to interpret the latest
question, answers only from the evidence, cites factual claims with
`[sourceId]`, and reports insufficient or conflicting evidence. Output is
limited to 512 tokens. With no matches, the app responds locally without a
remote request. The API key remains in secure storage and is never sent to the
renderer.

The latest turn's “Evidence sent to Claude” section appears below “New chat”,
collapsed by default, and expands to show excerpts and relevance controls.

<br />
</details>

<details>

<summary>Disclosure and local state</summary>
<br />

Before sending, the interface discloses that prompts, recent chat context, and
matching excerpts go to Anthropic; API usage may incur charges. The current
draft question and votes are stored locally. Chat history, answers, and
evidence remain in memory and are not persisted.

<br />
</details>

## Later features
Appointments, family-schedule extraction, job checks, reminders, and email
grouping. Calendar event drafts and Zod validation are represented in shared
code, but macOS Calendar access and reviewed event creation are not implemented.

## Design
Start with a small, native-feeling Mac app. Keep messages as source records; use the SQLite ledger to identify pending or changed messages, chunk each message once, embed locally, retrieve relevant chunks, and send only those to Claude with message IDs and timestamps for source references. Separate message monitoring, event extraction, and calendar updates so each can be tested independently. Handle ambiguous details safely rather than silently creating incorrect events.
