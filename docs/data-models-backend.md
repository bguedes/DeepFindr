# TechBrainMaster — Modèles de données (Backend)

> SQLite (via SQLAlchemy async) + Qdrant vector store
> Migrations gérées par Alembic — appliquées automatiquement au démarrage via lifespan FastAPI

---

## Schéma SQLite

### Table `sources`

Stocke les métadonnées de chaque source ingérée.

| Colonne | Type SQLite | Nullable | Description |
|---------|-------------|----------|-------------|
| `id` | TEXT | NOT NULL PK | UUID v4 (généré à l'ingestion) |
| `name` | TEXT | NOT NULL | Nom de la source (filename ou titre URL) |
| `type` | TEXT | NOT NULL | `pdf` \| `docx` \| `pptx` \| `md` \| `url` \| `github` |
| `url` | TEXT | NULL | URL source (NULL pour fichiers locaux) |
| `ingested_at` | DATETIME | NOT NULL | Timestamp d'ingestion (UTC) |
| `chunks_count` | INTEGER | NOT NULL | Nombre de chunks Qdrant créés |
| `quality_score` | FLOAT | NULL | Score qualité estimé (0-10) |
| `tags` | JSON | NOT NULL | Liste de tags `["tag1", "tag2"]` |
| `status` | TEXT | NOT NULL | `ready` \| `ingesting` \| `error` |
| `hash` | TEXT | NOT NULL | Empreinte contenu (dedup Story 2.5) |
| `bucket_id` | TEXT | NULL | FK logique vers `buckets.id` (sans contrainte FK) |

**Migrations :**
1. `001_initial_sources_schema.py` — schéma initial
2. `f3376fcfc953_add_buckets_table.py` — ajout table buckets
3. `1bfd7b636081_add_bucket_id_to_sources.py` — ajout colonne `bucket_id`

**Décision architecturale :** Pas de contrainte FK sur `bucket_id`. Si un bucket est supprimé, les sources orphelines tombent dans le pool global (`bucket_id = NULL`).

---

### Table `buckets`

Buckets thématiques pour l'organisation de la base de connaissances (Epic 7).

| Colonne | Type SQLite | Nullable | Description |
|---------|-------------|----------|-------------|
| `id` | TEXT | NOT NULL PK | UUID v4 |
| `name` | TEXT | NOT NULL UNIQUE | Nom du bucket (ex: "Python", "OCI") |
| `created_at` | DATETIME | NOT NULL | Timestamp de création (UTC) |

---

## Schéma Qdrant (Vector Store)

**Collection :** `techbrainmaster` (unique — pas de multi-collection)
**Dimension vecteurs denses :** 768 (nomic-embed-text — IMMUABLE)
**Vecteurs sparse :** activés (recherche hybride dense + sparse)

### Payload par point (chunk)

```json
{
  "source_id": "uuid-source",
  "title": "Nom de la source",
  "url": "https://... ou null",
  "ingestion_date": "2026-03-01T10:00:00Z",
  "tags": ["OCI", "Architecture"],
  "bucket_id": "uuid-bucket ou null",
  "chunk_index": 0,
  "content": "texte du chunk"
}
```

**Filtrage :** Les requêtes RAG filtrent les chunks par `bucket_id` (si `bucket_ids` non vide) via les filtres Qdrant. Si `bucket_ids = []`, tous les chunks sont interrogés (pool global).

---

## Schémas Pydantic (`models/schemas.py`)

### Réponses

**`SourceResponse`** (GET /sources)
```python
class SourceResponse(BaseModel):
    id: str
    name: str
    type: str
    url: str | None
    ingested_at: datetime
    chunks_count: int
    quality_score: float | None
    tags: list[str]
    status: str
    bucket_id: str | None = None
    bucket_name: str | None = None   # Enrichi à la volée (batch, sans N+1)
    model_config = {"from_attributes": True}
```

**`IngestResponse`** (POST /sources)
```python
class IngestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    chunks_count: int
    quality_score: float
    ingested_at: datetime
    suggested_tags: list[str]
    already_exists: bool
    bucket_id: str | None = None
```

**`BucketResponse`**
```python
class BucketResponse(BaseModel):
    id: str
    name: str
    created_at: datetime
```

### Requêtes ingestion

**`UrlIngestRequest`** (POST /sources/url)
```python
class UrlIngestRequest(BaseModel):
    url: str
    depth: int = 1
    tags: list[str] = []
    bucket_id: str | None = None
```

**`GitHubIngestRequest`** (POST /sources/github)
```python
class GitHubIngestRequest(BaseModel):
    repo_url: str
    tags: list[str] = []
    bucket_id: str | None = None
```

---

## Configuration (`config.py` — pydantic-settings)

Variables d'environnement clés :

| Variable | Défaut | Description |
|----------|--------|-------------|
| `QDRANT_HOST` | `localhost` | Hôte Qdrant |
| `QDRANT_PORT` | `6333` | Port Qdrant |
| `QDRANT_COLLECTION` | `techbrainmaster` | Nom collection |
| `QDRANT_DENSE_DIMENSION` | `768` | Dimension embeddings (IMMUABLE) |
| `LLM_PROVIDER` | `ollama` | `ollama` \| `lm-studio` |
| `OLLAMA_HOST` | `http://localhost:11434` | URL Ollama |
| `LIVE_MODEL` | `""` | Modèle 7B (mode live/réunion) |
| `PREP_MODEL` | `""` | Modèle 14B (mode prep/approfondissement) |
| `SQLITE_PATH` | `./data/techbrainmaster.db` | Chemin base SQLite |
| `MCP_TOKEN` | `""` | Token auth serveur MCP |
| `STALENESS_THRESHOLD_DAYS` | `90` | Seuil alerte fraîcheur sources |
| `GITHUB_TOKEN` | `""` | Token GitHub (optionnel, augmente rate limit) |
| `CRAWL_MAX_DEPTH` | `2` | Profondeur max crawl web |
