# TechBrainMaster — Arborescence des sources annotée

## Structure racine

```
TechBrainMaster/                          ← Racine monorepo
├── backend/                              ← Partie 1 : API FastAPI (Python)
├── techbrainmaster-app/                  ← Partie 2 : App Electron (TS/React)
├── mcp-server/                           ← Partie 3 : Serveur MCP stdio (Node.js)
├── docker-compose.yml                    ← Orchestration Qdrant + Backend (profils GPU)
├── README.md                             ← Démarrage rapide, prérequis, build
└── docs/                                 ← Documentation projet (ce dossier)
```

---

## Partie 1 — Backend FastAPI (`backend/`)

```
backend/
├── api/                                  ← Couche HTTP (FastAPI routers)
│   ├── main.py                           ← ✦ ENTRÉE : app FastAPI, lifespan, montage des routers
│   ├── routes/                           ← Endpoints REST par domaine
│   │   ├── buckets.py                    ← CRUD /buckets (Epic 7)
│   │   ├── chat.py                       ← POST /chat/ask — SSE streaming RAG
│   │   ├── config.py                     ← GET|PUT /config — paramètres LLM
│   │   ├── health.py                     ← GET /health — statut services
│   │   ├── models.py                     ← GET /models — liste modèles Ollama/LMStudio
│   │   ├── search.py                     ← POST /search — recherche sémantique directe
│   │   └── sources.py                    ← CRUD /sources, /sources/url, /sources/github
│   └── tests/                            ← Tests d'intégration FastAPI (TestClient)
│       └── test_sources_bucket.py
│
├── ingestion/                            ← Pipeline d'ingestion des sources
│   ├── pipeline.py                       ← ✦ Orchestrateur : ingest_file/url/github
│   ├── chunker.py                        ← Découpage en chunks sémantiques
│   ├── deduplication.py                  ← Hash-based dedup (Story 2.5)
│   ├── docling_parser.py                 ← Parsing PDF/DOCX/PPTX/MD (Docling)
│   ├── github_connector.py               ← Connecteur GitHub public (PyGitHub)
│   ├── web_scraper.py                    ← Crawl web (Scrapling + BeautifulSoup4)
│   └── tests/
│
├── rag/                                  ← Pipeline RAG (retrieval + génération)
│   ├── qdrant_client.py                  ← ✦ Client Qdrant : upsert, search, delete
│   ├── query_engine.py                   ← Orchestrateur RAG : retrieve → augment → generate
│   ├── retriever.py                      ← Recherche vectorielle dense+sparse (Qdrant)
│   └── tests/
│
├── llm/                                  ← Couche LLM (Ollama / LM Studio)
│   ├── provider.py                       ← Interface abstraite LLMProvider
│   ├── ollama.py                         ← Implémentation Ollama (HTTP streaming)
│   ├── lm_studio.py                      ← Implémentation LM Studio (OpenAI-compat)
│   └── tests/
│
├── models/                               ← ORM SQLAlchemy + Schémas Pydantic
│   ├── source.py                         ← Modèle Source (SQLite, avec bucket_id)
│   ├── bucket.py                         ← Modèle Bucket (Epic 7)
│   └── schemas.py                        ← Schémas Pydantic (Request/Response)
│
├── alembic/                              ← Migrations SQLite
│   ├── versions/
│   │   ├── 001_initial_sources_schema.py ← Schéma initial sources
│   │   ├── f3376fcfc953_add_buckets_table.py  ← Table buckets (Epic 7)
│   │   └── 1bfd7b636081_add_bucket_id_to_sources.py ← Colonne bucket_id
│   └── alembic.ini
│
├── shared/                               ← Utilitaires partagés backend
├── config.py                             ← ✦ Settings Pydantic (env vars + .env)
├── db.py                                 ← Moteur SQLAlchemy async, get_session
├── staleness.py                          ← Alertes fraîcheur des sources (FR-39)
├── pyproject.toml                        ← ✦ Dépendances Python (uv)
├── Dockerfile                            ← Image Docker backend
└── data/
    └── techbrainmaster.db                ← SQLite (runtime, ignoré par git)
```

---

## Partie 2 — App Electron (`techbrainmaster-app/`)

```
techbrainmaster-app/
├── src/
│   ├── main/                             ← ✦ Process principal Electron (Node.js)
│   │   ├── index.ts                      ← ✦ ENTRÉE : création fenêtres, app lifecycle
│   │   ├── ipc/                          ← Handlers IPC (pont main ↔ renderer)
│   │   │   ├── buckets-ipc.ts            ← IPC CRUD buckets
│   │   │   ├── chat-ipc.ts               ← IPC chat (SSE relay)
│   │   │   ├── config-ipc.ts             ← IPC configuration LLM
│   │   │   ├── dialog-ipc.ts             ← IPC file dialogs natifs
│   │   │   ├── docker-ipc.ts             ← IPC Docker (démarrage, healthcheck)
│   │   │   ├── float-ipc.ts              ← IPC fenêtre flottante
│   │   │   ├── mcp-config-ipc.ts         ← IPC génération config MCP
│   │   │   ├── mcp-ipc.ts                ← IPC spawn/kill serveur MCP
│   │   │   ├── models-ipc.ts             ← IPC liste modèles LLM
│   │   │   ├── sources-ipc.ts            ← IPC ingestion sources (file/url/github)
│   │   │   ├── startup-ipc.ts            ← IPC séquence démarrage services
│   │   │   └── wizard-ipc.ts             ← IPC wizard onboarding
│   │   ├── docker.ts                     ← Orchestration Docker Compose (dockerode)
│   │   ├── hardware.ts                   ← Détection profil matériel (GPU)
│   │   ├── keychain.ts                   ← Stockage sécurisé tokens (keychain OS)
│   │   ├── mcp-config.ts                 ← Génération fichier mcp.json Cursor
│   │   ├── python.ts                     ← Lancement backend Python (dev mode)
│   │   ├── shortcuts.ts                  ← Raccourci global ⌘+Shift+Space
│   │   ├── startup.ts                    ← Séquence démarrage + healthchecks
│   │   ├── tray.ts                       ← Icône tray système
│   │   └── windows.ts                    ← Gestion fenêtres (main + float)
│   │
│   ├── renderer/                         ← ✦ Process renderer React (Chromium)
│   │   ├── main-window/                  ← Fenêtre principale
│   │   │   ├── App.tsx                   ← ✦ Root React + routing React Router
│   │   │   ├── chat/                     ← Interface chat RAG
│   │   │   │   ├── ChatWindow.tsx        ← Chat principal (streaming, badges, filtres)
│   │   │   │   ├── BucketMultiSelect.tsx ← Sélecteur multi-bucket (Epic 7.4)
│   │   │   │   └── FilterPanel.tsx       ← Filtres sources (type, tag)
│   │   │   ├── dashboard/                ← Dashboard (sources + buckets)
│   │   │   │   ├── Dashboard.tsx
│   │   │   │   ├── BucketManager.tsx     ← CRUD buckets UI (Epic 7.1)
│   │   │   │   └── SourcesTable.tsx      ← Tableau sources indexées
│   │   │   ├── sources/                  ← Panneau ingestion
│   │   │   │   ├── SourceManager.tsx     ← Orchestrateur ingestion (file/url/github)
│   │   │   │   ├── BucketSelector.tsx    ← Sélecteur bucket à l'ingestion (Epic 7.2)
│   │   │   │   ├── SourceCard.tsx        ← Carte source avec badge bucket
│   │   │   │   ├── UrlInput.tsx          ← Formulaire ingestion URL
│   │   │   │   └── GitHubInput.tsx       ← Formulaire connecteur GitHub
│   │   │   ├── settings/                 ← Paramètres LLM
│   │   │   ├── startup/                  ← Écran démarrage (healthchecks)
│   │   │   └── onboarding/               ← Wizard premier lancement (Epic 6)
│   │   ├── float-window/                 ← Fenêtre flottante globale (Epic 4)
│   │   │   └── FloatChat.tsx             ← Chat RAG compact (raccourci ⌘+Shift+Space)
│   │   └── shared/                       ← Composants UI réutilisables
│   │       └── Badge.tsx
│   │
│   └── preload/                          ← Script preload (contextBridge)
│       └── index.ts                      ← Exposition window.api au renderer
│
├── stores/                               ← État global Zustand
│   ├── useChatStore.ts                   ← Messages, streaming, profil client
│   ├── useConfigStore.ts                 ← Configuration LLM persistée
│   ├── useFloatChatStore.ts              ← État chat flottant
│   ├── useServicesStore.ts               ← Statut services (Docker, backend)
│   └── useSourcesStore.ts                ← Cache liste sources
│
├── lib/                                  ← Utilitaires renderer/shared
│   ├── sseClient.ts                      ← ✦ Client SSE : streamQuery() avec bucket_ids
│   ├── apiClient.ts                      ← Client HTTP backend (fetch wrapper)
│   └── constants.ts                      ← IPC_CHANNELS, constantes partagées
│
├── package.json                          ← ✦ Dépendances npm
├── electron-builder.yml                  ← Config packaging distribution
├── electron.vite.config.ts               ← Config Vite (main + renderer + preload)
├── vitest.config.ts                      ← Tests main process
└── vitest.renderer.config.ts             ← Tests renderer (happy-dom)
```

---

## Partie 3 — MCP Server (`mcp-server/`)

```
mcp-server/
├── src/
│   ├── server.ts                         ← ✦ ENTRÉE : McpServer stdio, auth TBM_TOKEN
│   ├── auth.ts                           ← Validation token Bearer
│   └── tools/                            ← 4 outils MCP exposés
│       ├── ask.ts                        ← askRag(question, clientProfile, mode)
│       ├── search.ts                     ← searchChunks(query, filters, bucketIds)
│       ├── filter.ts                     ← filterChunks(criteria)
│       └── sources.ts                    ← listSources()
├── tests/                                ← Tests Vitest
├── package.json                          ← Dépendances (@modelcontextprotocol/sdk, zod)
├── tsconfig.json                         ← Config TypeScript
└── dist/                                 ← Build compilé (gitignored)
```

---

## Dossiers non-source (racine)

```
_bmad/                                    ← Moteur workflow BMAD (framework PM/dev)
_bmad-output/
├── planning-artifacts/                   ← PRD, Architecture, Épics, UX design
└── implementation-artifacts/             ← Stories, sprint-status, rétrospectives
docs/                                     ← ← Documentation projet (CE DOSSIER)
```
