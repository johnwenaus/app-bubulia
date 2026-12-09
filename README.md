# App Bubulia

Local-first macOS personal assistant starter. It provides an Electron app shell, a secure preload bridge, and feature-oriented React screens. The iMessage screen reads selected date ranges or all message history in batches, then locally indexes messages with Full Disk Access. Message search combines local semantic and keyword retrieval, filters by sender/date metadata, and supports multi-turn chats with streamed, evidence-grounded answers from Claude Haiku 5.5. Before sending, the interface discloses that the prompt, recent chat context, and matching excerpts go to Anthropic; API usage may incur charges. Calendar integration is not implemented.

## Documentation

- [User manual](docs/user-manual.md): how to launch and navigate the current starter app, and what is not implemented yet.
- [Design document](docs/design.md): product goals, proposed architecture, and planned features.

This README is the project entry point and developer setup guide. The design document describes the intended direction; it does not mean those features are available in the current app.

![App Bubulia demo](docs/app-demo.gif)

## Requirements

- macOS
- Node.js 22.12 or later
- pnpm 12.23.0

## Run locally

From the project directory:

```sh
pnpm install
pnpm start
```

`pnpm start` starts Electron Forge with Vite's development server. To read iMessage in development, grant Full Disk Access to `node_modules/electron/dist/Electron.app`. The packaged app requires access to its own app bundle instead. See the [user manual](docs/user-manual.md) for steps.

In development, **Use demo data** enables synthetic Messages and search-answer fixtures without reading the macOS Messages database or using the Claude API. The GIF walkthrough shows reading messages from the past month, viewing the Claude API settings without entering or saving a key, and searching the synthetic IXL messages. The demo answer renders a day-by-day table; the follow-up **“No need to cite data”** removes source references.

## Checks and packaging

```sh
pnpm typecheck
pnpm test
pnpm package
pnpm make
```

`pnpm make` creates a macOS ZIP package in `out/make`. Signing and notarization are not configured.

## Project layout

- `config`: Electron Forge and Vite configuration
- `src/main`: Electron lifecycle, windows, and privileged IPC handlers
- `src/preload`: the narrow, typed API exposed to the renderer
- `src/renderer`: React app shell, navigation, and feature pages
- `src/shared`: IPC contracts and validated domain schemas

Add new capabilities as feature modules, keep operating-system access in the main process, and expose only purpose-built methods through the preload API.
