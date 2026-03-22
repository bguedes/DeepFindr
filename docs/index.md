# TechBrainMaster — Index de documentation

> 👆 **Point d'entrée principal pour le développement assisté par IA**
> Généré le : 2026-03-18 | Quick Scan | 3 parties documentées

---

## Vue d'ensemble du projet

- **Type :** Monorepo multi-parties (3 parties distinctes)
- **Langage principal :** Python (backend) + TypeScript (app + mcp)
- **Architecture :** Pipeline RAG + Desktop Shell Electron + MCP stdio
- **Cible :** macOS Apple Silicon · Windows NVIDIA · Linux CPU (100% offline)

---

## Référence rapide par partie

### 🐍 Backend FastAPI (`backend/`)
- **Type :** `backend`
- **Stack :** Python 3.11, FastAPI, Qdrant, SQLAlchemy async, Alembic, Ollama/LMStudio
- **Port :** `8000`
- **Entrée :** `backend/api/main.py`

### 🖥️ App Desktop (`techbrainmaster-app/`)
- **Type :** `desktop`
- **Stack :** Electron 34, React 18, TypeScript, Vite, Zustand, Tailwind CSS v4
- **Entrée :** `techbrainmaster-app/src/main/index.ts`

### 🔌 MCP Server (`mcp-server/`)
- **Type :** `cli` (stdio)
- **Stack :** Node.js 22, TypeScript, @modelcontextprotocol/sdk
- **Entrée :** `mcp-server/src/server.ts`

---

## Documentation générée

### Architecture
- [Vue d'ensemble du projet](./project-overview.md)
- [Architecture Backend FastAPI](./architecture-backend.md)
- [Architecture App Desktop Electron](./architecture-app.md)
- [Architecture MCP Server](./architecture-mcp.md)
- [Intégration entre parties](./integration-architecture.md)

### Référence technique
- [Arborescence des sources annotée](./source-tree-analysis.md)
- [Contrats API Backend](./api-contracts-backend.md)
- [Modèles de données (SQLite + Qdrant)](./data-models-backend.md)

### Guides
- [Guide de développement](./development-guide.md)

---

## Documentation existante (READMEs)

- [README Racine](../README.md) — Démarrage rapide, prérequis
- [README App Electron](../techbrainmaster-app/README.md)
- [README MCP Server](../mcp-server/README.md)

---

## Démarrage rapide

```bash
# 1. Services Docker (choisir profil GPU)
docker compose --profile mps up          # macOS Apple Silicon
# docker compose --profile cuda up       # Windows NVIDIA
# docker compose --profile cpu up        # CPU fallback

# 2. Backend FastAPI
cd backend && uv run fastapi dev api/main.py

# 3. App Electron
cd techbrainmaster-app && npm run dev
```

---

## Flux de données principaux

**Ingestion :** `SourceManager UI` → `IPC sources:ingest` → `FastAPI POST /sources` → `pipeline.ingest_*()` → `Qdrant upsert` + `SQLite commit`

**Chat RAG :** `ChatWindow` → `sseClient.streamQuery()` → `POST /chat/ask` → `retriever` (Qdrant) → `LLM` (Ollama) → SSE tokens → affichage progressif

**MCP :** `Cursor IDE` → `stdio JSON-RPC` → `mcp-server tools` → `HTTP Bearer` → `FastAPI` → `Qdrant` → réponse

---

## Conventions clés pour IA

1. **IPC channels** — toujours utiliser les constantes de `lib/constants.ts`, jamais de strings hardcodées
2. **Bucket filtering** — paramètre `bucket_ids: string[]` propagé de l'UI → sseClient → FastAPI → Qdrant filter
3. **SSE resilience** — si stream fermé sans `done` event, `onDone()` est appelé automatiquement
4. **TestClient sans lifespan** — les tests backend utilisent `TestClient(app)` sans context manager (évite Qdrant)
5. **asyncio.run()** — utiliser `asyncio.run()` dans les tests sync, jamais `get_event_loop().run_until_complete()`
6. **useRef pattern** — pour les callbacks dans `useEffect([], [])` sans violation exhaustive-deps
7. **bucket_id nullable** — pas de FK en SQLite, les sources orphelines tombent dans le pool global
8. **Dimension embeddings** — 768 (nomic-embed-text) — IMMUABLE, changer = recréer la collection Qdrant
9. **Images Docker épinglées** — jamais `:latest` (NFR-R5 : reproductibilité)
10. **MCP logs sur stderr** — stdout réservé au JSON-RPC stdio
