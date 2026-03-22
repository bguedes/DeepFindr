<p align="center">
  <img src="../docs/logo.png" alt="DeepFindr" width="80" />
</p>

# DeepFindr — Desktop App

A cross-platform desktop application (macOS, Windows, Linux) for managing a personal AI knowledge base powered by RAG (Retrieval-Augmented Generation). The app orchestrates local Docker services (Qdrant, Ollama, FastAPI backend) and optionally integrates with Cursor IDE and Claude Desktop via the MCP protocol.

---

## Table of contents

- [What it does](#what-it-does)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Running in development](#running-in-development)
- [Production build](#production-build)
- [First launch walkthrough](#first-launch-walkthrough)
- [Project structure](#project-structure)
- [Technical architecture](#technical-architecture)
- [IPC channels reference](#ipc-channels-reference)
- [MCP integration](#mcp-integration)
- [Tests](#tests)
- [Code quality](#code-quality)

---

## What it does

- **Docker management**: starts, stops, and health-checks the local services (Qdrant, Ollama, FastAPI backend) using `docker-compose`
- **Source ingestion**: indexes local files, URLs, and GitHub repositories into Qdrant via the FastAPI backend
- **RAG chat interface**: asks questions to your knowledge base with SSE streaming answers, confidence badges, and client profiles
- **LLM model management**: switches between Ollama models (fast 7B / precise 14B)
- **MCP integration**: auto-generates the `mcp.json` config file for Cursor IDE and Claude Desktop, with tokens stored securely in the OS keychain
- **System diagnostics**: detects hardware profile (RAM, CPU, GPU) and selects the optimal Docker profile automatically
- **Guided startup**: health-checks all services with visual progress and automatic recovery

---

## Prerequisites

| Tool | Minimum version | Notes |
|------|----------------|-------|
| Node.js | 22.6.0+ | LTS recommended |
| npm | 10+ | Included with Node.js |
| Docker Desktop | 4.x | Required for RAG services |
| Docker Compose | v2 | Bundled with Docker Desktop |

> **macOS**: Docker Desktop must be running before launching the app.
> **Windows**: Docker Desktop with WSL2 backend is recommended.

---

## Installation

```bash
# From the DeepFindr monorepo root
cd deepfindr-app

# Install dependencies
npm install
```

The `postinstall` step automatically runs `electron-builder install-app-deps` to recompile native modules for the target Electron version.

---

## Running in development

```bash
# Start in development mode (hot-reload enabled)
npm run dev
```

This runs `electron-vite dev` which:
1. Compiles the main process (TypeScript → JS) in watch mode
2. Starts a Vite dev server for the renderer (React + HMR)
3. Launches Electron with both processes connected

### Preview a build

```bash
# Build and preview without recompiling on every change
npm run start
```

---

## Production build

```bash
# macOS — universal DMG (arm64)
npm run build:mac

# Windows — NSIS installer (x64)
npm run build:win

# Linux — AppImage + Snap + Deb
npm run build:linux

# Build without packaging (uncompressed directory)
npm run build:unpack
```

Build artifacts are generated in `dist/`.

> The macOS build produces a signed `.dmg` for arm64. Notarization is disabled by default (`notarize: false` in `electron-builder.yml`).

### TypeScript check before building

```bash
# Check both contexts (main + renderer)
npm run typecheck

# Main process only
npm run typecheck:node

# Renderer only
npm run typecheck:web
```

The `build` script automatically runs `typecheck` before compiling.

---

## First launch walkthrough

When you open DeepFindr for the first time:

1. **Startup screen** — the app checks all services (Docker, Qdrant, Ollama, backend). A progress indicator shows each step.
2. **Onboarding wizard** — prompts you to:
   - Select your hardware profile (auto-detected or manual)
   - Choose your LLM models
   - Start Docker services
3. **Dashboard** — once all services are healthy, you land on the main dashboard.

To add your first source:
1. Go to **Sources**
2. Click **Add source**
3. Choose a type (URL, file, GitHub repo) and provide the input
4. Wait for indexing to complete (progress shown in real time)

To ask a question:
1. Go to **Chat**
2. Type your question and press Enter
3. The answer streams in with citations from your sources

---

## Project structure

```
deepfindr-app/
├── src/
│   ├── main/                    # Electron main process (Node.js)
│   │   ├── index.ts             # Entry point — registers all IPC handlers
│   │   ├── docker.ts            # Docker management (start/stop/healthcheck)
│   │   ├── hardware.ts          # Hardware profile detection (RAM/CPU/GPU)
│   │   ├── keychain.ts          # Secure MCP token storage (electron.safeStorage)
│   │   ├── mcp-config.ts        # mcp.json generation for Cursor/Claude Desktop
│   │   ├── startup.ts           # Startup sequence and health checks
│   │   ├── shortcuts.ts         # Global keyboard shortcuts
│   │   ├── tray.ts              # System tray icon
│   │   ├── windows.ts           # Electron window management
│   │   └── ipc/                 # IPC handlers (one file per domain)
│   │       ├── chat-ipc.ts      # RAG streaming to renderer
│   │       ├── config-ipc.ts    # Read/write configuration
│   │       ├── dialog-ipc.ts    # System dialogs (file picker)
│   │       ├── docker-ipc.ts    # Docker control via IPC
│   │       ├── mcp-config-ipc.ts# mcp.json generation and MCP instructions
│   │       ├── mcp-ipc.ts       # Spawn/stop MCP server
│   │       ├── models-ipc.ts    # Ollama model management
│   │       ├── sources-ipc.ts   # Source ingestion and management
│   │       └── startup-ipc.ts   # Health checks and startup progress
│   ├── preload/
│   │   └── index.ts             # contextIsolation bridge — exposes window.api
│   └── renderer/
│       └── main-window/         # React application
│           ├── App.tsx           # Main router
│           ├── chat/             # RAG chat interface
│           ├── dashboard/        # Sources dashboard and metrics
│           ├── settings/         # Settings (Docker, MCP, models)
│           │   ├── Settings.tsx
│           │   └── MCPSetup.tsx  # MCP integration config
│           ├── sources/          # Indexed sources management
│           ├── startup/          # Startup screen with progress
│           └── onboarding/       # First-launch wizard
├── resources/
│   └── docker-compose.yml       # Docker services definition (bundled in app)
├── build/
│   └── entitlements.mac.plist   # macOS entitlements
├── electron-builder.yml         # Packaging configuration
├── electron.vite.config.ts      # electron-vite configuration
├── tsconfig.node.json           # TypeScript for main process
└── tsconfig.web.json            # TypeScript for renderer
```

---

## Technical architecture

### Tech stack

| Layer | Technology |
|-------|-----------|
| Desktop app | Electron 39 |
| Renderer | React 19, TypeScript 5, Tailwind CSS v4 |
| Build tool | electron-vite 5 (Vite 7 under the hood) |
| State management | Zustand 5 |
| Routing | react-router-dom 7 |
| Docker | dockerode 4, dockerode-compose |
| System info | systeminformation 5 |
| Logging | electron-log 5 |
| Tests | Vitest 4, @testing-library/react 16 |

### Security model

- **contextIsolation enabled**: the renderer has no direct access to Node.js or Electron APIs
- **window.api**: the only interface exposed to the renderer via `preload/index.ts` (contextBridge). All IPC calls go through `window.api.invoke(channel, ...args)`
- **MCP token**: a UUID4 generated on first launch, encrypted via `electron.safeStorage` (macOS Keychain / Windows DPAPI), stored in `userData/mcp-token.enc`. Never written in plaintext to disk.

### IPC communication flow

```
Renderer (React)
    │  window.api.invoke('channel', args)
    ▼
Preload (contextBridge)
    │  ipcRenderer.invoke(channel, args)
    ▼
Main Process
    │  ipcMain.handle(channel, handler)
    ▼
Services (Docker, filesystem, keychain, FastAPI...)
```

---

## IPC channels reference

### Docker

| Channel | Arguments | Return |
|---------|-----------|--------|
| `docker:start` | — | `{ success, error? }` |
| `docker:stop` | — | `{ success, error? }` |
| `docker:status` | — | `{ running, services }` |
| `docker:healthcheck` | — | `{ healthy, services }` |

### MCP

| Channel | Arguments | Return |
|---------|-----------|--------|
| `mcp:spawn` | — | `{ success, pid?, error? }` |
| `mcp:stop` | — | `{ success, error? }` |
| `mcp:status` | — | `{ running, pid? }` |
| `mcp:generate-config` | `outputPath?` | `{ success, configPath?, error? }` |
| `mcp:get-setup-instructions` | — | `{ cursorConfigPath, claudeDesktopConfigPath, hasTokenGenerated, instructions }` |

### Sources

| Channel | Arguments | Return |
|---------|-----------|--------|
| `sources:list` | — | `SourceResponse[]` |
| `sources:ingest-file` | `filePath` | `{ success, sourceId?, error? }` |
| `sources:ingest-url` | `url` | `{ success, sourceId?, error? }` |
| `sources:delete` | `sourceId` | `{ success, error? }` |

### Chat

| Channel | Arguments | Return (streaming SSE) |
|---------|-----------|----------------------|
| `chat:ask` | `{ question, clientProfile, mode }` | SSE events: `token / sources / confidence / done` |

### Configuration

| Channel | Arguments | Return |
|---------|-----------|--------|
| `config:get` | `key` | `value` |
| `config:set` | `key, value` | `{ success }` |

---

## MCP integration

DeepFindr automatically generates the MCP configuration file for Cursor IDE and Claude Desktop. Once configured, these tools can query your knowledge base directly.

### Setup via the app (recommended)

1. Open **Settings → MCP Configuration**
2. Click **"Generate Cursor configuration"**
3. The file `~/.cursor/mcp.json` is created (or updated, preserving existing servers)
4. Restart Cursor: `Cmd+Shift+P` → `Reload Window`
5. Verify: **Cursor Settings → MCP** — `deepfindr` should appear as connected

### Generated file format

```json
{
  "mcpServers": {
    "deepfindr": {
      "command": "node",
      "args": ["/path/to/mcp-server/dist/server.js"],
      "env": {
        "DEEPFINDR_TOKEN": "<uuid4-encrypted-in-keychain>",
        "DEEPFINDR_API_URL": "http://localhost:8000"
      }
    }
  }
}
```

### Default config paths

| Client | macOS | Windows |
|--------|-------|---------|
| Cursor | `~/.cursor/mcp.json` | `%USERPROFILE%\.cursor\mcp.json` |
| Claude Desktop | `~/Library/Application Support/Claude/claude_desktop_config.json` | `%APPDATA%\Claude\claude_desktop_config.json` |

### Token security

The MCP token (`DEEPFINDR_TOKEN`) is a UUID4 that:
1. Is generated once on first launch via `crypto.randomUUID()`
2. Is immediately encrypted via `electron.safeStorage.encryptString()` (using the OS keychain key)
3. Is stored encrypted in `userData/mcp-token.enc`
4. Is never written in plaintext to any config file
5. Is passed in plaintext only as an environment variable to the MCP process (local scope only)

If you reinstall your OS or migrate to a new machine, the `.enc` file is automatically regenerated with a new token.

---

## Tests

```bash
# Run all tests
npm test
# or
npx vitest run

# Watch mode (re-runs on file changes)
npx vitest

# Coverage report
npx vitest run --coverage
```

Tests are organized in:
- `src/main/__tests__/` — unit tests for the main process (Vitest, vi.mock/vi.doMock)
- `src/renderer/__tests__/` — React component tests (@testing-library/react, happy-dom)

**Current results**: 115 tests — 0 failures.

### Test environment

Electron modules (`ipcMain`, `safeStorage`, `app`) are fully mocked via `vi.mock('electron', ...)`. Main process tests run in Node.js without Electron.

---

## Code quality

```bash
# Lint (ESLint)
npm run lint

# Format (Prettier)
npm run format

# TypeScript type check (without building)
npm run typecheck
```

Configuration: `eslint.config.mjs` + `@electron-toolkit/eslint-config-ts` + `eslint-plugin-react-hooks`.
