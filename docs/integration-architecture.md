# TechBrainMaster — Architecture d'intégration

> Comment les 3 parties communiquent entre elles et avec les services externes.

---

## Diagramme des flux

```
┌─────────────────────────────────────────────────────────┐
│                    UTILISATEUR                           │
└───────────────┬─────────────────────────────────────────┘
                │ Interaction UI (clics, formulaires)
                │ Raccourci global ⌘+Shift+Space
                ▼
┌─────────────────────────────────────────────────────────┐
│           ELECTRON DESKTOP APP                          │
│  ┌──────────────────┐   ┌──────────────────────────┐   │
│  │   Main Process   │   │   Renderer Process        │   │
│  │   (Node.js)      │◄──│   (React + Chromium)      │   │
│  │                  │   │                            │   │
│  │ - Docker mgmt    │   │ - ChatWindow               │   │
│  │ - IPC handlers   │   │ - SourceManager            │   │
│  │ - Keychain       │   │ - Dashboard                │   │
│  │ - Shortcuts      │   │ - FloatChat                │   │
│  │ - MCP spawn      │   │ - Onboarding Wizard        │   │
│  └────────┬─────────┘   └──────────────────────────┘   │
└───────────┼─────────────────────────────────────────────┘
            │
            │ HTTP REST + SSE (fetch via IPC relay)
            │ Port 8000
            ▼
┌─────────────────────────────────────────────────────────┐
│              FASTAPI BACKEND (Docker)                    │
│                                                          │
│  Routes: /health /config /models                        │
│          /sources /sources/url /sources/github          │
│          /chat/ask (SSE) /search /buckets               │
│                                                          │
│  Pipeline RAG:                                          │
│  Ingestion → Chunker → Embed → Qdrant                   │
│  Query → Retrieve → Augment → LLM → SSE stream          │
│                                                          │
└──────┬───────────────────────┬──────────────────────────┘
       │                       │
       │ HTTP API              │ Embeddings + Vector search
       │ Port 11434/1234       │ Port 6333
       ▼                       ▼
┌─────────────┐     ┌──────────────────────────────────┐
│  OLLAMA /   │     │          QDRANT v1.12.1           │
│  LM STUDIO  │     │  Collection: techbrainmaster      │
│  (hôte OS)  │     │  Dense 768d + Sparse hybrid       │
└─────────────┘     └──────────────────────────────────┘

                              ▲
                              │ HTTP REST (TBM_TOKEN Bearer)
                              │ Port 8000
┌─────────────────────────────────────────────────────────┐
│              MCP SERVER (stdio)                          │
│  Transport: stdio (JSON-RPC 2.0)                        │
│  Outils: ask · search · filter · sources                │
│  Lancé par: Cursor IDE / Claude Desktop                 │
│             OU Electron Main (mcp:spawn IPC)            │
└─────────────────────────────────────────────────────────┘
```

---

## Points d'intégration détaillés

### 1. App ↔ Backend (REST/SSE)

| Depuis | Vers | Protocole | Description |
|--------|------|-----------|-------------|
| App Main IPC | Backend `/chat/ask` | HTTP POST + SSE | Streaming tokens, sources, confidence |
| App Main IPC | Backend `/sources` | HTTP POST multipart | Ingestion fichier local |
| App Main IPC | Backend `/sources/url` | HTTP POST JSON | Ingestion URL web |
| App Main IPC | Backend `/sources/github` | HTTP POST JSON | Ingestion GitHub |
| App Main IPC | Backend `/sources` | HTTP GET | Liste sources |
| App Main IPC | Backend `/buckets` | HTTP CRUD | Gestion buckets |
| App Main IPC | Backend `/config` | HTTP GET/PUT | Paramètres LLM |
| App Main IPC | Backend `/models` | HTTP GET | Liste modèles |
| App Main IPC | Backend `/health` | HTTP GET | Healthchecks |

**Particularité SSE :** Le renderer envoie la requête via `sseClient.ts` → `fetch()` direct vers le backend (port 8000) sans passer par IPC. Le Main Process n'est pas intermédiaire pour le streaming.

**IPC Channels** (définis dans `lib/constants.ts`) :
```
BUCKETS_LIST, BUCKETS_CREATE, BUCKETS_UPDATE, BUCKETS_DELETE
SOURCES_LIST, SOURCES_INGEST, SOURCES_INGEST_URL, SOURCES_INGEST_GITHUB
SOURCES_DELETE, SOURCES_REINGEST
MODELS_LIST, CONFIG_GET, CONFIG_SET
STARTUP_CHECK, DOCKER_START, HEALTH_CHECK
MCP_SPAWN, MCP_KILL, MCP_CONFIG_GENERATE
WIZARD_COMPLETE
```

### 2. App ↔ Docker

| Depuis | Vers | Mécanisme | Description |
|--------|------|-----------|-------------|
| App Main | Docker Engine | dockerode API | Démarrage `docker compose --profile {mps\|cuda\|cpu} up` |
| App Main | Docker Engine | dockerode API | Monitoring statut conteneurs |
| App Main | Backend (healthcheck) | HTTP GET /health | Confirmation démarrage complet |

### 3. MCP Server ↔ Backend

| Depuis | Vers | Protocole | Description |
|--------|------|-----------|-------------|
| MCP `ask` tool | Backend `/chat/ask` | HTTP POST + SSE | Interrogation RAG depuis Cursor |
| MCP `search` tool | Backend `/search` | HTTP POST | Recherche sémantique |
| MCP `sources` tool | Backend `/sources` | HTTP GET | Listage sources |
| MCP `filter` tool | Backend `/search` | HTTP POST | Filtrage par critères |

**Authentification MCP :** Bearer token `TBM_TOKEN` (stocké dans keychain OS via Electron, exposé en env var au process MCP).

### 4. App ↔ MCP Server

| Depuis | Vers | Mécanisme | Description |
|--------|------|-----------|-------------|
| App Main (`mcp-ipc.ts`) | MCP Server | `child_process.spawn` | Lancement/arrêt du serveur MCP |
| App Main (`mcp-config.ts`) | Système fichiers | Write JSON | Génération `~/.cursor/mcp.json` |

### 5. Backend ↔ Services externes (ingestion)

| Depuis | Vers | Protocole | Description |
|--------|------|-----------|-------------|
| `web_scraper.py` | URL cible | HTTP | Crawl web (Scrapling + BeautifulSoup4) |
| `github_connector.py` | GitHub API | HTTPS | Listing/téléchargement fichiers repo public |
| `ollama.py` | Ollama (`OLLAMA_HOST`) | HTTP streaming | Génération LLM + embeddings |
| `lm_studio.py` | LM Studio (`LM_STUDIO_HOST`) | HTTP (OpenAI-compat) | Alternative LLM |
| `qdrant_client.py` | Qdrant (`QDRANT_HOST:6333`) | gRPC/REST | Upsert/search/delete vecteurs |

---

## Flux principal : Question utilisateur → Réponse

```
1. Renderer → sseClient.streamQuery(question, profile, filters, mode, bucketIds)
2. sseClient → fetch POST http://localhost:8000/chat/ask {question, filters, bucket_ids}
3. Backend route chat.py → query_engine.query(...)
4. query_engine → retriever.retrieve(question, bucket_ids) → Qdrant search
5. Qdrant → top-k chunks avec scores
6. query_engine → LLM provider (Ollama/LMStudio) → génération avec contexte
7. LLM → tokens streamés → SSE events: token, sources, confidence, done
8. sseClient → callbacks onToken/onSources/onConfidence/onDone
9. useChatStore.setState → message.content += token
10. React re-render → affichage progressif dans ChatWindow
```

## Flux ingestion fichier

```
1. Renderer → IPC sources:ingest {filePath, tags, bucketId}
2. Main ipc handler → lire fichier → FormData → POST /sources
3. Backend → ingest_file(path, tags, bucket_id)
4. pipeline.py → docling_parser → chunks → embed → Qdrant upsert
5. pipeline.py → Source ORM → SQLite commit
6. Réponse IngestResponse → IPC reply → Renderer affiche résultat
```
