# App Bubulia User Manual

## About this version

This is an early app foundation for a local-first macOS personal assistant. The iMessage screen can read messages from the past 24 hours and group them by conversation. In the background, the app also reads this rolling 24-hour window at startup and every hour while it is running. Calendar integration and message search are not implemented.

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
  are also saved as local chunks for later processing.
- **Family calendar** — explains that calendar permissions and event updates are not available.
- **Message search** — explains that keyword and semantic search are not implemented.

The Overview page also shows a “Local-first” label. iMessage content is read locally on startup and hourly, as well as when you request a preview.

## Privacy and permissions

When you select **Read past 24 hours**, the app reads all available messages
from the rolling past 24 hours in the local iMessage database. The background
read uses the same window at startup and every hour. Both read paths open the
Messages database read-only. Each successful manual or scheduled read records message
IDs, a content hash, timestamps, and processing status in an app-owned SQLite
ledger under Electron's `userData` directory. It saves text chunks for each
previously unchunked message, splitting long messages into ordered chunks;
embeddings and vector storage are not implemented yet. Preview results stay in
memory until the app closes. The app also checks
local Contacts databases to replace matching phone
numbers and email addresses with saved contact names;
contact data remains on this Mac. Calendar access is not implemented.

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
