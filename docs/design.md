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
- **Permission needed:** macOS blocks access to the iMessage database until the app is granted Full Disk Access.
- **UI**
  - Use <span style="color: #ffff00">React</span>.
  - Use <span style="color: #ffff00">shadcn/ui</span> with <span style="color: #ffff00">Tailwind CSS</span> for customizable, non-native macOS controls.
- **<span style="color: #ffff00">RAG</span>**
  - Implement chat-aware chunking without an extra package initially.
  - Generate local embeddings with <span style="color: #ffff00">Xenova/all-MiniLM-L6-v2</span> via <span style="color: #ffff00">@huggingface/transformers</span>; run inference off the UI thread.
  - Store message records and chunk embeddings in <span style="color: #ffff00">LanceDB</span>, with full-text and vector indexes for keyword and semantic retrieval.
- **AI**
  - Use <span style="color: #ffff00">Vercel AI SDK</span> with <span style="color: #ffff00">@ai-sdk/anthropic</span> to call Claude.
  - Keep the API key out of the renderer and store it securely.
  - Claude requests send relevant message content to Anthropic; disclose this and get user consent.
- **Validation & testing**
  - Use <span style="color: #ffff00">Zod</span> to validate extracted event data.
  - Use <span style="color: #ffff00">Vitest</span> for unit tests.

## First feature
Read all iMessages from the rolling past 24 hours on app startup and every hour while the app is running. Later, store message content locally, support keyword and semantic search, identify family schedule changes, and update the family calendar. Make monitoring frequency and calendar access clear to the user.

## Later features
Appointments, job checks, reminders, and email grouping.

## Design
Start with a small, native-feeling Mac app. Keep messages as source records; group adjacent turns into context-bounded chunks, embed locally, retrieve relevant chunks, and send only those to Claude with message IDs and timestamps for source references. Separate message monitoring, event extraction, and calendar updates so each can be tested independently. Handle ambiguous details safely rather than silently creating incorrect events.
