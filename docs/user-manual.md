# App Bubulia User Manual

## About this version

This is an early app foundation for a local-first macOS personal assistant. The iMessage screen can read a selected recent range. In the background, the app reads the rolling past 24 hours at startup and every hour while it is running. Message search combines semantic and keyword retrieval with sender/date filters and supports follow-up questions in a multi-turn chat whose Claude Haiku 5.5 answers stream into the conversation. Calendar integration is not implemented.

The planned product and features are described in the [design document](design.md). For developer setup and project checks, see the [README](../README.md).

## Launch the app

For development:

1. Use a Mac with Node.js 22.12 or later and pnpm 12.23.0 installed.
2. In the project directory, run `pnpm install` once.
3. Run `pnpm start` to open the app.

To build and open the packaged app, run `pnpm package`, then open
`out/App Bubulia-darwin-arm64/App Bubulia.app` from the project directory.
There is no signed or notarized installer configured yet.

## Navigate the app

Use the sidebar to switch between these sections:

- **Overview** — introduces the app and shows the app version. The setup cards are informational; they do not start an integration.
- **iMessage** — reads all available local messages from the past 24 hours on
  request and groups them
  by conversation. The source Messages database is not modified; read messages
  are also saved as local chunks for later processing. Choose a recent range
  from the selector before reading.
- **Family calendar** — explains that calendar permissions and event updates are not available.
- **Message search** — enter a question to retrieve relevant messages using
  semantic and exact-keyword matching, then continue with follow-up questions
  in the same chat. Questions and answers appear together in a scrollable
  conversation, and Claude's answer streams in as it is generated. The
  conversation remains available when navigating to another section and back,
  but is not restored after restarting the app. Up to the previous 10 exchanges
  are included as context. The current draft
  question is saved locally; generated answers and evidence are not persisted.
  Recognized contact names filter to incoming
  messages from that contact. “Last week” means the trailing seven days; “last
  month” means the trailing 30 days. Constrained searches refresh the
  corresponding message window first. Before sending, the interface discloses
  that each message, recent chat context, and up to 50 best-matching excerpts
  are sent to Anthropic for an answer from Claude Haiku 5.5. API usage may
  incur charges. Answers render Markdown formatting, including tables, and
  include source IDs when supported by the evidence. Results show the excerpts
  sent for the latest answer in an **Evidence sent to Claude** section below
  **New chat**, collapsed by default and expandable for inspection, and offer
  **Relevant**, **Not relevant**, and
  **Somewhat relevant** votes. Votes are saved locally and do not affect
  ranking yet. Press **Enter** to send a question; use **Shift+Enter** for a
  newline.
- **Settings** — save or remove a Claude API key. The key is encrypted by macOS secure storage and is never returned to the interface after saving.

The Overview page also shows a “Local-first” label. iMessage content is read locally on startup and hourly, as well as when you request a preview.

## Privacy and permissions

When you select a recent range, the app reads all available messages from that
rolling window in the local iMessage database. The background read uses the
same window at startup and every hour. Both read paths open the
Messages database read-only. Each successful read records
message IDs, a content hash, timestamps, and processing status in an app-owned
SQLite ledger under Electron's `userData` directory. It saves text chunks for
each previously unchunked message, splitting long messages into ordered chunks;
embeddings and vector records are stored locally for search. Search embeds the
question locally, searches text and vectors on this Mac, and does not send data
to Anthropic until you send a message-search prompt. Before submission, the
interface explains that the app sends the prompt, up to 10 previous chat
exchanges, and up to 50 highest-ranked message excerpts, including sender
names, dates, and source IDs, to Anthropic's Claude Haiku 5.5 API. The API key
remains in the main process and is not included in the renderer request.
Searches with sender/date constraints refresh the
relevant rolling message window from the local Messages database. Search votes
and sender/date metadata remain in the app-owned SQLite ledger.
The current draft question is kept in local app storage so it can be restored
after restart; chat history, generated answers, and evidence stay in memory
until the app closes. Preview results stay in memory until the app closes. The app also checks local
Contacts databases to replace matching phone numbers and email addresses with
saved contact names; contact data remains on this Mac. Calendar access is not
implemented. A Claude API key entered in Settings is encrypted with Electron's
secure storage and saved under the app's `userData` directory, so it remains
available after the app is restarted. An answer request uses the key only when
relevant local evidence is found.

Each message result includes a `sourceId` such as `imessage:123`, derived from
its row ID in the local Messages database. Use this as the record ID when
indexing messages in RAG, upserting by ID rather than appending duplicates.

macOS requires **Full Disk Access** to read the iMessage database. This is a
broad macOS permission; Bubulia queries the Messages database and uses local
Contacts databases to resolve names for messages it reads. Grant
access to the app identity you actually run:

- **Development (`pnpm start`)**: add
  `node_modules/electron/dist/Electron.app` from the project directory.
- **Packaged app**: add
  `out/App Bubulia-darwin-arm64/App Bubulia.app` from the project directory.

To grant it, open **System Settings → Privacy & Security → Full Disk Access**,
click **+**, select the relevant app bundle, and enable its toggle. In the file
picker, use **Go to Folder** (⌘⇧G) to enter the path if needed. Fully quit and
reopen that app after changing access.

## If something goes wrong

- If the app does not start, confirm Node.js and pnpm meet the requirements in the [README](../README.md), then run `pnpm install` and `pnpm start` from the project directory.
- If Messages reports a permission error, verify Full Disk Access is enabled for the same app identity you launched, then fully quit and reopen it.
- If the version is unavailable on Overview, restart the app. If the problem continues, report it with the error shown in the app.
