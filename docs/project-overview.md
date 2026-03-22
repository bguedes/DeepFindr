# TechBrainMaster — Vue d'ensemble du projet

> Oracle commercial IA — base de connaissances locale + RAG, 100% offline

## Résumé exécutif

TechBrainMaster est une application desktop cross-platform qui permet à des équipes commerciales de construire et interroger une base de connaissances privée via RAG (Retrieval-Augmented Generation). Entièrement offline, elle combine un pipeline d'ingestion multi-sources, un chat IA avec streaming SSE, et une intégration IDE via protocole MCP.

## Stack technique synthétique

| Couche | Technologie | Version |
|--------|-------------|---------|
| Desktop App | Electron + React + TypeScript | Electron 34+, React 18 |
| Build system | electron-vite + Vite | 4.x |
| UI | Tailwind CSS v4 | 4.x |
| State management | Zustand | 5.x |
| Backend API | FastAPI (Python) | 0.115+ |
| Runtime Python | uv | 0.5+ |
| Vector Store | Qdrant | v1.12.1 (épinglé) |
| Embeddings | nomic-embed-text (Ollama) | dim=768 |
| LLM | Ollama / LM Studio | Configurable |
| Base de données | SQLite (via SQLAlchemy async + Alembic) | — |
| MCP Server | Node.js + @modelcontextprotocol/sdk | stdio transport |
| Orchestration | Docker Compose (profils mps/cuda/cpu) | — |
| Tests backend | pytest + pytest-asyncio | — |
| Tests frontend | Vitest + Testing Library + happy-dom | — |

## Architecture

**Type :** `multi-part` — 3 parties distinctes dans un mono-dépôt

```
TechBrainMaster/
├── backend/          → API FastAPI (Python) — RAG + ingestion + LLM
├── techbrainmaster-app/ → Electron Desktop (React/TS) — UI + IPC
├── mcp-server/       → Serveur MCP stdio (Node.js/TS) — IDE integration
└── docker-compose.yml → Qdrant + Backend (profils mps/cuda/cpu)
```

**Pattern architectural :** Pipeline RAG (ingest → embed → store → retrieve → generate) + Desktop Shell avec IPC Electron pour orchestration Docker.

## Classification

| Attribut | Valeur |
|----------|--------|
| Type dépôt | Monorepo multi-parties |
| Contexte | Greenfield (Sprint 1 complet) |
| Connectivité | 100% offline (LLM/embeddings locaux) |
| Cible OS | macOS (Apple Silicon), Windows (NVIDIA), Linux (CPU) |
| Profils GPU | mps · cuda · cpu |

## Points d'entrée

| Partie | Fichier | Description |
|--------|---------|-------------|
| Backend | `backend/api/main.py` | Application FastAPI, lifespan, routers |
| App (main) | `techbrainmaster-app/src/main/index.ts` | Process principal Electron |
| App (renderer) | `techbrainmaster-app/src/renderer/main-window/main.tsx` | React root |
| MCP | `mcp-server/src/server.ts` | Serveur MCP stdio |

## Liens vers la documentation détaillée

- [Architecture Backend](./architecture-backend.md)
- [Architecture App Desktop](./architecture-app.md)
- [Architecture MCP Server](./architecture-mcp.md)
- [Arborescence des sources](./source-tree-analysis.md)
- [Intégration entre parties](./integration-architecture.md)
- [Contrats API Backend](./api-contracts-backend.md)
- [Modèles de données](./data-models-backend.md)
- [Guide de développement](./development-guide.md)
