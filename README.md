# App Bubulia

Local-first macOS personal assistant starter. The current scaffold provides the Electron app shell, a secure preload bridge, feature-oriented React screens, and shared event validation. iMessage, Calendar, and message search integrations are not connected yet.

## Documentation

- [User manual](docs/user-manual.md): how to launch and navigate the current starter app, and what is not implemented yet.
- [Design document](docs/design.md): product goals, proposed architecture, and planned features.

This README is the project entry point and developer setup guide. The design document describes the intended direction; it does not mean those features are available in the current app.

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

`pnpm start` starts Electron Forge with Vite's development server.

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
