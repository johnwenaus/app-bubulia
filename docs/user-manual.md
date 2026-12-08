# App Bubulia User Manual

## About this version

This is an early app foundation for a local-first macOS personal assistant. It currently provides a navigable interface, but it does not connect to iMessage or Calendar, read or store messages, or provide message search. No account or system permissions are needed to explore the current screens.

The planned product and features are described in the [design document](design.md). For developer setup and project checks, see the [README](../README.md).

## Launch the app

The current version is run from the project source:

1. Use a Mac with Node.js 22.12 or later and pnpm 12.23.0 installed.
2. In the project directory, run `pnpm install` once.
3. Run `pnpm start` to open the app.

There is no signed or notarized installer configured yet.

## Navigate the app

Use the sidebar to switch between these sections:

- **Overview** — introduces the app and shows the app version. The setup cards are informational; they do not start an integration.
- **iMessage** — explains that message access and local archiving are not connected.
- **Family calendar** — explains that calendar permissions and event updates are not available.
- **Message search** — explains that keyword and semantic search are not implemented.

The Overview page also shows a “Local-first” label. This describes the product direction, not a guarantee that message data is currently being processed locally: this starter app does not read or store messages.

## Privacy and permissions

The current starter app does not request iMessage or Calendar access and does not send message content to an AI service. Those integrations and their permission and consent flows are planned, not implemented.

## If something goes wrong

- If the app does not start, confirm Node.js and pnpm meet the requirements in the [README](../README.md), then run `pnpm install` and `pnpm start` from the project directory.
- If the version is unavailable on Overview, restart the app. If the problem continues, report it with the error shown in the app.
