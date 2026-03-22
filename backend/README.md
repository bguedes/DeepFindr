<p align="center">
  <img src="../docs/logo.png" alt="DeepFindr" width="80" />
</p>

# DeepFindr Backend

The FastAPI backend that powers DeepFindr. It handles document ingestion, vector indexing in Qdrant, and answering questions using local LLMs via the RAG (Retrieval-Augmented Generation) pipeline.

---

## Table of contents

- [Overview](#overview)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the server](#running-the-server)
- [API endpoints](#api-endpoints)
- [How ingestion works](#how-ingestion-works)
- [How the RAG pipeline works](#how-the-rag-pipeline-works)
- [Running tests](#running-tests)
- [Project structure](#project-structure)

---

## Overview

```
Your documents / URLs / GitHub repos
         ↓  (ingestion)
FastAPI backend
  ├── Chunks text into semantic sections
  ├── Creates vector embeddings (nomic-embed-text via Ollama)
  ├── Stores embeddings + metadata in Qdrant
  └── Serves the /chat/ask endpoint (SSE streaming)
         ↓  (retrieval)
Qdrant: find the top relevant chunks
         ↓  (generation)
Ollama: generate the answer using those chunks as context
```

---

## Prerequisites

You need these tools installed **before** setting up the backend:

| Tool | Version | Install |
|------|---------|---------|
| Python | 3.11+ | [python.org](https://www.python.org) |
| uv | 0.5+ | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Docker Desktop | 4.x | Required to run Qdrant |
| Ollama | 0.3+ | [ollama.com](https://ollama.com) |

**Pull the required Ollama model:**

```bash
ollama pull nomic-embed-text
```

---

## Installation

### Automated setup

Run this from the `backend/` directory:

```bash
#!/bin/bash
# Run from: DeepFindr/backend/

set -e

echo "Installing backend dependencies..."
uv sync

echo "Setting up crawl4ai browser (needed for web scraping)..."
uv run crawl4ai-setup

echo "Initializing the database..."
uv run alembic upgrade head

echo "Done! Backend is ready."
echo "Start it with: uv run fastapi dev api/main.py"
```

### Manual setup (step by step)

**Step 1 — Install Python dependencies**

```bash
cd backend
uv sync
```

This creates a `.venv/` folder and installs all packages listed in `pyproject.toml`. You do not need to activate the virtualenv — `uv run` handles it automatically.

**Step 2 — Set up the web crawler**

crawl4ai needs a headless browser for scraping JavaScript-rendered pages:

```bash
uv run crawl4ai-setup
```

This downloads Playwright's Chromium browser (~170 MB). Run it only once.

**Step 3 — Initialize the database**

```bash
uv run alembic upgrade head
```

This creates `data/deepfindr.db` (SQLite) with the required tables.

---

## Configuration

The backend reads configuration from a `.env` file or environment variables. All settings have sensible defaults, so you can start without creating a `.env` file.

**Create a `.env` file** (optional but recommended):

```bash
# Copy the example
cp .env.example .env
# Then edit it with your values
```

If `.env.example` doesn't exist, create `.env` with only the values you want to override:

```env
# Ollama models — set these to use the chat feature
LIVE_MODEL=qwen2.5:7b      # fast mode (7B)
PREP_MODEL=qwen2.5:14b     # precise mode (14B)

# Optional: GitHub token for higher rate limits (60 → 5000 req/hour)
# GITHUB_TOKEN=ghp_xxxxxxxxxxxx
```

### All available settings

| Setting | Default | Description |
|---------|---------|-------------|
| `PORT` | `8000` | API server port |
| `QDRANT_HOST` | `localhost` | Qdrant host |
| `QDRANT_PORT` | `6333` | Qdrant port |
| `QDRANT_COLLECTION` | `deepfindr` | Qdrant collection name |
| `OLLAMA_HOST` | `http://localhost:11434` | Ollama base URL |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | Embedding model name |
| `LIVE_MODEL` | *(empty)* | Fast LLM model (7B) |
| `PREP_MODEL` | *(empty)* | Precise LLM model (14B) |
| `SQLITE_PATH` | `./data/deepfindr.db` | Path to SQLite database |
| `GITHUB_TOKEN` | *(empty)* | GitHub personal access token |
| `CRAWL_MAX_DEPTH` | `2` | Max crawl depth for websites |
| `CRAWL_MAX_CONCURRENT` | `10` | Max parallel HTTP requests |
| `MCP_TOKEN` | *(empty)* | Auth token for MCP server |

---

## Running the server

**Development mode** (auto-reloads on file changes):

```bash
cd backend
uv run fastapi dev api/main.py
```

The API is available at `http://localhost:8000`.
Interactive docs: `http://localhost:8000/docs`

**Production mode:**

```bash
uv run fastapi run api/main.py --port 8000
```

> Make sure Docker Desktop is running and Qdrant is up (`docker compose --profile mps up` from the project root) before starting the backend.

---

## API endpoints

### Sources — manage your knowledge base

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/sources` | List all indexed sources |
| `POST` | `/ingest/url` | Index a website URL |
| `POST` | `/ingest/file` | Upload and index a document (PDF, DOCX, TXT...) |
| `POST` | `/ingest/github` | Index a GitHub repository |
| `DELETE` | `/sources/{id}` | Remove a source and its vectors |

### Chat — ask questions

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/chat/ask` | Ask a question (streaming SSE response) |

### Search — direct vector search

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/search` | Search the knowledge base directly (no LLM generation) |

### System

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check |
| `GET` | `/models` | List available Ollama models |

**Full interactive documentation:** open `http://localhost:8000/docs` while the server is running.

---

## How ingestion works

When you add a source, the backend:

1. **Downloads / reads** the content (web crawl, file parse, GitHub API)
2. **Cleans** the text (removes boilerplate, normalizes formatting)
3. **Chunks** the text into semantic sections (split at headings for Markdown, structural for PDFs)
4. **Embeds** each chunk using `nomic-embed-text` (768-dimensional vectors)
5. **Stores** vectors + metadata in Qdrant and records the source in SQLite

### Source types

| Type | How it works |
|------|-------------|
| **URL** | crawl4ai fetches pages — static LXML first, Playwright JS fallback for SPAs |
| **PDF / DOCX** | Docling parses the document preserving structure (headings, tables) |
| **GitHub** | PyGitHub API fetches repository files and README |
| **YouTube** | Transcript extracted directly (no API key needed) |

---

## How the RAG pipeline works

When you ask a question:

1. **Embed** your question using `nomic-embed-text`
2. **Search** Qdrant using hybrid search (dense + sparse/SPLADE vectors)
3. **Retrieve** the top relevant chunks (with a confidence score)
4. **Generate** an answer — the question + chunks are sent to Ollama as context
5. **Stream** the answer back as Server-Sent Events (SSE)

The confidence score reflects how well the retrieved chunks match your question. A low score usually means your knowledge base doesn't contain relevant information on the topic.

---

## Running tests

```bash
cd backend

# Run all tests
uv run pytest

# Run tests with verbose output
uv run pytest -v

# Run a specific test file
uv run pytest ingestion/tests/test_web_scraper.py -v
```

Tests are organized by module under `ingestion/tests/`, `api/tests/`, etc.

---

## Project structure

```
backend/
├── api/
│   ├── main.py           # FastAPI app entry point, routes registration
│   ├── routers/          # Route handlers (sources, chat, search, models)
│   └── schemas.py        # Pydantic request/response models
├── ingestion/
│   ├── pipeline.py       # Ingestion orchestration (entry point per source type)
│   ├── web_scraper.py    # crawl4ai web crawling (two-pass: LXML + Playwright)
│   ├── docling_parser.py # PDF/DOCX parsing via Docling
│   ├── github_loader.py  # GitHub repository ingestion
│   ├── chunker.py        # Text chunking (Markdown-aware, fixed-size)
│   ├── deduplication.py  # URL hash deduplication
│   └── tests/            # Unit tests (pytest + AsyncMock)
├── rag/
│   ├── embedder.py       # nomic-embed-text via Ollama
│   ├── vector_store.py   # Qdrant client (upsert, search, delete)
│   └── query_engine.py   # RAG pipeline (retrieve + generate + stream)
├── models/
│   └── source.py         # SQLAlchemy ORM models
├── shared/
│   └── db.py             # Async SQLAlchemy session
├── config.py             # All settings (pydantic-settings, reads .env)
├── pyproject.toml        # Dependencies and project metadata
└── alembic/              # Database migrations
    └── versions/         # Migration scripts
```

---

## Troubleshooting

**"Connection refused" when starting the backend**
- Make sure Docker Desktop is running
- Run `docker compose --profile mps up` first
- Check Qdrant is healthy: `curl http://localhost:6333/healthz`

**Embedding errors or slow indexing**
- Make sure Ollama is running: `ollama list`
- Check the model is downloaded: `ollama pull nomic-embed-text`

**Web scraping returns empty results**
- Run `uv run crawl4ai-setup` to install the browser
- Some sites block automated scraping — try a different URL

**Database errors**
- Run `uv run alembic upgrade head` to apply all migrations
- If the DB is corrupt: delete `data/deepfindr.db` and re-run the migrations
