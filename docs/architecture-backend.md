# TechBrainMaster — Architecture Backend (FastAPI)

> **Partie :** `backend`
> **Type :** `backend` (API REST + pipeline RAG + ingestion)
> **Langage :** Python 3.11+
> **Framework :** FastAPI 0.115+

---

## Résumé exécutif

Le backend est une API FastAPI exécutée en conteneur Docker. Il orchestre le pipeline RAG complet : ingestion multi-sources → embedding → stockage Qdrant → retrieval → génération LLM avec streaming SSE. Il gère également la persistance des métadonnées (SQLite via SQLAlchemy async) et expose une API REST consommée par l'app Electron et le serveur MCP.

---

## Stack technique

| Catégorie | Technologie | Version |
|-----------|-------------|---------|
| Framework | FastAPI | 0.115+ |
| Serveur ASGI | Uvicorn | 0.32+ |
| ORM | SQLAlchemy (asyncio) | 2.0+ |
| Migrations | Alembic | 1.13+ |
| Base de données | SQLite (aiosqlite) | — |
| Vector Store | Qdrant Client | 1.17 (server 1.12.1) |
| Embeddings | nomic-embed-text (fastembed) | dim=768 |
| Validation config | Pydantic Settings | 2.6+ |
| Parser documents | Docling | 2.0+ |
| Web scraping | Scrapling + BeautifulSoup4 | — |
| GitHub | PyGitHub | 2.4+ |
| Logging structuré | structlog | 24.4+ |
| Tests | pytest + pytest-asyncio | mode=auto |

---

## Pattern architectural : Pipeline Layered

```
HTTP Layer (FastAPI routes)
        ↓
Service Layer (pipeline.py, query_engine.py)
        ↓
Data Access Layer (qdrant_client.py, SQLAlchemy ORM)
        ↓
Infrastructure (Qdrant, SQLite, Ollama/LMStudio)
```

### Couche HTTP (`api/routes/`)

7 routers FastAPI montés sur l'application principale :

| Router | Préfixe | Responsabilité |
|--------|---------|----------------|
| `health.py` | `/health` | Statut des services |
| `config.py` | `/config` | Paramètres LLM (GET/PUT) |
| `models.py` | `/models` | Liste modèles disponibles |
| `sources.py` | `/sources` | CRUD sources + ingestion |
| `chat.py` | `/chat` | Interrogation RAG (SSE) |
| `search.py` | `/search` | Recherche sémantique directe |
| `buckets.py` | `/buckets` | CRUD buckets thématiques |

### Couche ingestion (`ingestion/`)

Pipeline d'ingestion unifié pour 3 types de sources :

```
Source → Parser → Chunker → Embed → Qdrant upsert + SQLite commit
```

- `pipeline.py` — `ingest_file()`, `ingest_url()`, `ingest_github(bucket_id=None)`
- `docling_parser.py` — extraction texte PDF/DOCX/PPTX/MD (Docling)
- `web_scraper.py` — crawl récursif (Scrapling + BS4, depth configurable)
- `github_connector.py` — listing + téléchargement fichiers repo (PyGitHub)
- `chunker.py` — découpage sémantique en chunks
- `deduplication.py` — vérification hash avant réingestion

### Couche RAG (`rag/`)

```
Question + filters + bucket_ids
→ retriever.py (Qdrant hybrid dense+sparse, filtre bucket_id)
→ top-k chunks avec scores
→ query_engine.py (prompt assembly + confiance)
→ llm/provider.py (Ollama ou LMStudio)
→ tokens streamés → SSE events
```

**Niveaux de confiance :**
- `rag_sourced` — score retrieval ≥ seuil → sources fiables
- `llm_general` — score < seuil → génération depuis connaissances générales

### Couche LLM (`llm/`)

Interface abstraite `LLMProvider` avec 2 implémentations :
- `ollama.py` — Ollama local (HTTP streaming, `http://ollama_host:11434`)
- `lm_studio.py` — LM Studio (API OpenAI-compatible)

**Modes LLM :**
- `prep` (préparation) → `prep_model` (14B, qualité maximale)
- `live` (réunion) → `live_model` (7B, rapidité)

---

## Modèle de données

Voir [data-models-backend.md](./data-models-backend.md)

**Résumé :**
- Table `sources` — métadonnées des sources indexées (avec `bucket_id` nullable)
- Table `buckets` — buckets thématiques (Epic 7)
- Collection Qdrant `techbrainmaster` — vecteurs 768d + payload (source_id, bucket_id, tags...)

---

## Configuration

Gérée par `config.py` (pydantic-settings). Priorité : variables d'environnement > `.env` > valeurs défaut.

Variables critiques : `QDRANT_HOST`, `OLLAMA_HOST`, `LIVE_MODEL`, `PREP_MODEL`, `SQLITE_PATH`, `MCP_TOKEN`

---

## Démarrage (lifespan FastAPI)

Au démarrage de l'application :
1. Chargement configuration (`Settings`)
2. Initialisation engine SQLAlchemy async
3. Exécution migrations Alembic (`alembic upgrade head`)
4. Initialisation client Qdrant + création collection si absente
5. Chargement modèle d'embedding sparse (fastembed)

---

## Tests (`api/tests/`)

Pattern : `TestClient(app)` **sans context manager** (évite le démarrage Qdrant en test).

```python
# Fixture pattern (pyproject.toml : asyncio_mode = "auto")
@pytest.fixture(autouse=True)
async def setup_db():
    app.dependency_overrides[get_session] = _override_get_session  # SQLite in-memory
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    # cleanup...
```

Tests existants : `test_sources_bucket.py` (6 tests AC1-AC6 buckets), tests unitaires par module dans `ingestion/tests/`, `rag/tests/`, `llm/tests/`

---

## Déploiement (Docker)

```dockerfile
# backend/Dockerfile
FROM python:3.11-slim
# uv pour gestion dépendances
# Variable DEVICE : mps | cuda | cpu
```

3 profils Docker Compose :
- `mps` — macOS Apple Silicon (GPU Metal)
- `cuda` — Windows NVIDIA (nécessite `nvidia-container-toolkit`)
- `cpu` — Fallback universel

Healthcheck : `curl -sf http://localhost:8000/health`
