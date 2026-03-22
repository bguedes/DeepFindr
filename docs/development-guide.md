# TechBrainMaster — Guide de développement

---

## Prérequis

| Outil | Version minimale | Rôle |
|-------|-----------------|------|
| Docker Desktop | 4.28+ | Qdrant + Backend |
| Ollama | 0.3+ | LLM + Embeddings (hôte OS) |
| Node.js | 20+ | App Electron + MCP Server |
| npm | 10+ | Gestionnaire paquets JS |
| Python | 3.11+ | Backend FastAPI |
| uv | 0.5+ | Gestionnaire paquets Python |

**Modèles Ollama requis :**
```bash
ollama pull nomic-embed-text    # Embeddings (obligatoire)
ollama pull qwen2.5:7b          # Modèle live (recommandé)
ollama pull qwen2.5:14b         # Modèle prep (optionnel, + RAM)
```

---

## Installation

```bash
# 1. Cloner le dépôt
git clone <repo-url> TechBrainMaster
cd TechBrainMaster

# 2. Dépendances App Electron
cd techbrainmaster-app && npm install && cd ..

# 3. Dépendances Backend Python
cd backend && uv sync && cd ..

# 4. Dépendances MCP Server
cd mcp-server && npm install && cd ..
```

---

## Démarrage en développement

### Option A — Démarrage complet (3 terminaux)

```bash
# Terminal 1 — Services Docker (choisir le profil selon votre hardware)
docker compose --profile mps up       # macOS Apple Silicon (M1/M2/M3/M4)
# docker compose --profile cuda up    # Windows NVIDIA (RTX 4060+)
# docker compose --profile cpu up     # CPU only (fallback universel)

# Terminal 2 — Backend FastAPI (hot reload)
cd backend
uv run fastapi dev api/main.py
# → http://localhost:8000
# → http://localhost:8000/docs (Swagger UI)

# Terminal 3 — App Electron (HMR)
cd techbrainmaster-app
npm run dev
# → Electron window opens
```

### Option B — Via l'app Electron uniquement

L'app Electron peut démarrer les services Docker automatiquement (via le wizard ou l'écran de démarrage). Dans ce cas, seul le terminal 3 est nécessaire.

---

## Variables d'environnement (Backend)

Créer `backend/.env` :
```env
# LLM
LLM_PROVIDER=ollama
OLLAMA_HOST=http://localhost:11434
LIVE_MODEL=qwen2.5:7b
PREP_MODEL=qwen2.5:14b

# Optionnel
GITHUB_TOKEN=ghp_xxx          # Augmente rate limit GitHub 60→5000 req/h
MCP_TOKEN=                    # Généré automatiquement par l'app

# Crawl web (valeurs par défaut)
CRAWL_MAX_DEPTH=2
CRAWL_MAX_URLS_DEPTH1=50

# Fraîcheur sources (alertes)
STALENESS_THRESHOLD_DAYS=90
```

**En Docker :** les variables sont injectées via `docker-compose.yml` (DEVICE, QDRANT_HOST, OLLAMA_HOST).

---

## Commandes utiles

### Backend

```bash
cd backend

# Lancer les tests
uv run pytest                                    # Tous les tests
uv run pytest api/tests/ -v                      # Tests API seulement
uv run pytest api/tests/test_sources_bucket.py  # Test spécifique

# Migrations Alembic
uv run alembic upgrade head                      # Appliquer migrations
uv run alembic revision --autogenerate -m "desc" # Créer migration
uv run alembic history                           # Historique migrations

# Swagger UI
# → http://localhost:8000/docs (FastAPI auto-généré)
```

### App Electron

```bash
cd techbrainmaster-app

npm run dev          # Dev (HMR)
npm run build        # Build production
npm run build:mac    # Package macOS (dmg)
npm run build:win    # Package Windows (exe)
npm run typecheck    # Vérification TypeScript
npm run lint         # ESLint

# Tests renderer (happy-dom)
npx vitest run --config vitest.renderer.config.ts
npx vitest run --config vitest.renderer.config.ts src/renderer/__tests__/ChatWindow.test.tsx

# Tests main process
npx vitest run --config vitest.config.ts
```

### MCP Server

```bash
cd mcp-server

npm run build     # Compile TypeScript → dist/
npm run dev       # Démarrage direct (sans build, experimental-strip-types)
npm test          # Tests Vitest
npm run typecheck # Vérification TypeScript

# Test manuel
TBM_TOKEN=test TBM_API_URL=http://localhost:8000 node dist/server.js
```

---

## Architecture des tests

### Backend (pytest)

```
backend/
├── api/tests/test_sources_bucket.py  ← Tests intégration API (6 tests)
├── ingestion/tests/                  ← Tests unitaires pipeline ingestion
├── rag/tests/                        ← Tests unitaires RAG
└── llm/tests/                        ← Tests unitaires providers LLM
```

**Pattern :** `TestClient(app)` sans context manager (évite Qdrant en test), SQLite in-memory, `asyncio_mode = "auto"`.

### Frontend (Vitest)

```
techbrainmaster-app/src/renderer/__tests__/
├── setup.ts                          ← Mock window.api.invoke global
├── ChatWindow.test.tsx               ← 13 tests (streaming, badges, buckets)
├── BucketSelector.test.tsx
├── BucketManager.test.tsx
├── SourceManager.test.tsx
├── FilterPanel.test.tsx
├── FloatChat.test.tsx
├── ServicesStatus.test.tsx
├── SourceCard.test.tsx
└── ...
```

**Pattern :** `mockInvoke.mockImplementation()` pour simuler les appels IPC, `cleanup()` dans `afterEach`.

---

## Déploiement Docker

```bash
# Build image backend
docker build -t techbrainmaster-backend:latest ./backend

# Lancer avec profil spécifique
docker compose --profile mps up -d      # Détaché
docker compose --profile mps down       # Arrêt
docker compose --profile mps logs -f    # Logs

# Volume Qdrant (persist entre recreations)
docker volume ls | grep techbrainmaster
docker volume inspect techbrainmaster_qdrant_data
```

---

## Points d'attention

1. **Images Docker épinglées** — Ne jamais utiliser `:latest` (`qdrant:v1.12.1` fixé).
2. **Dimension embeddings IMMUABLE** — `QDRANT_DENSE_DIMENSION=768` (nomic-embed-text). Changer le modèle d'embedding nécessite de recréer la collection Qdrant.
3. **Logs MCP sur stderr** — Le stdout du serveur MCP est réservé au JSON-RPC. Tous les logs doivent aller sur `stderr`.
4. **TBM_TOKEN** — Généré une fois, stocké dans le keychain OS. Ne pas hardcoder.
5. **bucket_id sans FK** — La suppression d'un bucket laisse des sources orphelines (`bucket_id = null`). C'est intentionnel.
6. **asyncio_mode = "auto"** — Le `pyproject.toml` backend active le mode asyncio automatique pour pytest. Ne pas utiliser `asyncio.get_event_loop()` (déprécié Python 3.10+) — utiliser `asyncio.run()`.
