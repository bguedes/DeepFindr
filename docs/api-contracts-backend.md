# TechBrainMaster — Contrats API Backend

> FastAPI — base URL : `http://localhost:8000`
> Tous les endpoints retournent du JSON sauf `/chat/ask` (SSE) et `/search` (JSON).

---

## Santé & Configuration

### `GET /health`
Vérifie l'état de tous les services.

**Réponse `200`**
```json
{
  "status": "ok",
  "services": {
    "qdrant": "ok",
    "ollama": "ok",
    "sqlite": "ok"
  }
}
```

### `GET /config`
Retourne la configuration LLM active.

**Réponse `200`**
```json
{
  "llm_provider": "ollama",
  "ollama_host": "http://localhost:11434",
  "live_model": "qwen2.5:7b",
  "prep_model": "qwen2.5:14b",
  "ollama_embed_model": "nomic-embed-text"
}
```

### `PUT /config`
Met à jour la configuration LLM.

---

## Modèles LLM

### `GET /models`
Liste les modèles disponibles sur le provider actif (Ollama ou LM Studio).

**Réponse `200`**
```json
{
  "models": ["qwen2.5:7b", "qwen2.5:14b", "llama3.2:3b"],
  "provider": "ollama"
}
```

---

## Chat RAG

### `POST /chat/ask`
Interroge la base de connaissances via RAG. Retourne un **stream SSE**.

**Corps de requête**
```json
{
  "question": "Qu'est-ce que l'API OCI ?",
  "client_profile": "banque régionale",
  "filters": { "type": "pdf", "tag": "OCI" },
  "mode": "prep",
  "bucket_ids": ["b1", "b2"]
}
```

| Champ | Type | Défaut | Description |
|-------|------|--------|-------------|
| `question` | string | — | Question en langage naturel |
| `client_profile` | string | `""` | Profil client pour personnalisation |
| `filters` | object | `{}` | Filtres sources (`type`, `tag`) |
| `mode` | `"prep"` \| `"live"` | `"prep"` | Modèle LLM utilisé |
| `bucket_ids` | string[] | `[]` | Filtrage par buckets thématiques |

**Événements SSE**
```
data: {"type": "token", "content": "Les services OCI..."}
data: {"type": "sources", "sources": [{"title": "...", "url": "...", "ingested_at": "..."}]}
data: {"type": "confidence", "level": "rag_sourced", "score": 0.87}
data: {"type": "done"}
data: {"type": "error", "message": "Service LLM indisponible"}
data: ping
```

**Niveaux de confiance**
- `rag_sourced` — réponse basée sur des sources indexées (badge ✅ Sourcé)
- `llm_general` — réponse depuis connaissance générale LLM (badge 🟡 Raisonnement LLM)

---

## Recherche sémantique

### `POST /search`
Recherche directe dans le vector store (sans génération LLM).

**Corps de requête**
```json
{
  "query": "API OCI Object Storage",
  "filters": { "type": "pdf" },
  "bucket_ids": [],
  "top_k": 10
}
```

**Réponse `200`**
```json
{
  "chunks": [
    {
      "content": "...",
      "score": 0.92,
      "source_id": "uuid",
      "title": "OCI Overview",
      "url": "https://..."
    }
  ]
}
```

---

## Sources (ingestion & gestion)

### `GET /sources`
Liste toutes les sources indexées avec enrichissement `bucket_name`.

**Réponse `200` — tableau de `SourceResponse`**
```json
[
  {
    "id": "uuid",
    "name": "oci-overview.pdf",
    "type": "pdf",
    "url": null,
    "ingested_at": "2026-03-01T10:00:00Z",
    "chunks_count": 42,
    "quality_score": 8.5,
    "tags": ["OCI"],
    "status": "ready",
    "bucket_id": "b1",
    "bucket_name": "Architecture"
  }
]
```

### `POST /sources`
Ingère un **fichier local** (multipart/form-data).

| Champ Form | Type | Description |
|-----------|------|-------------|
| `file` | File | Fichier PDF, DOCX, PPTX ou MD |
| `tags` | JSON string | `["tag1", "tag2"]` (optionnel) |
| `bucket_id` | string | UUID bucket (optionnel) |

**Réponse `201` — `IngestResponse`**

### `POST /sources/url`
Ingère une **URL web** avec crawl configurable.

```json
{
  "url": "https://docs.oracle.com/oci",
  "depth": 1,
  "tags": ["OCI"],
  "bucket_id": "b1"
}
```

### `POST /sources/github`
Ingère un **dépôt GitHub public**.

```json
{
  "repo_url": "https://github.com/oracle/oci-python-sdk",
  "tags": ["Python", "SDK"],
  "bucket_id": "b1"
}
```

### `DELETE /sources/{source_id}`
Supprime une source (SQLite + Qdrant).

### `POST /sources/{source_id}/reingest`
Réingère une source URL ou GitHub existante (préserve `bucket_id`).

---

## Buckets (Epic 7)

### `GET /buckets`
Liste tous les buckets triés par nom.

**Réponse `200`**
```json
[
  { "id": "uuid", "name": "Architecture", "created_at": "2026-03-17T10:00:00Z" }
]
```

### `POST /buckets`
Crée un nouveau bucket.

```json
{ "name": "Python" }
```
**Réponse `201`** — `BucketResponse`

### `PUT /buckets/{bucket_id}`
Renomme un bucket.

### `DELETE /buckets/{bucket_id}`
Supprime un bucket (sources orphelines → `bucket_id = null`, pool global).

---

## Codes d'erreur communs

| Code | `error` | Description |
|------|---------|-------------|
| 404 | `source_not_found` | Source inexistante |
| 409 | `source_already_exists` | Hash identique détecté |
| 422 | `invalid_url` | URL invalide ou inaccessible |
| 422 | `file_reingest_not_supported` | Fichiers locaux non réingérables |
| 500 | `reingest_failed` | Échec réingestion |
