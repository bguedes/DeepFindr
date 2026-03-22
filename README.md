<p align="center">
  <img src="docs/logo.png" alt="DeepFindr" width="120" />
</p>

<h1 align="center">DeepFindr</h1>

<p align="center">A local, privacy-first AI knowledge base.</p> Add documents, web pages, and GitHub repositories — then ask questions and get accurate answers powered by local LLMs. Everything runs on your own machine. No cloud, no subscriptions, no data leaving your computer.

---

## How it works

```
Your documents / URLs / GitHub repos
         ↓
  FastAPI backend  ←→  Qdrant (vector DB)  ←→  Ollama or LM Studio (local LLM)
         ↓
  Electron desktop app  ←→  MCP server (Cursor / Claude Desktop)
```

1. You **add sources** (PDF, URL, GitHub repo) through the desktop app
2. The backend **indexes** them into Qdrant as vector embeddings
3. You **ask questions** — the app finds the most relevant chunks and feeds them to a local LLM
4. Optionally, **Cursor IDE and Claude Desktop** can query your knowledge base directly via the MCP server

---

## What you need before starting

| Tool | Minimum version | Where to get it |
|------|----------------|-----------------|
| Docker Desktop | 4.x | [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop/) |
| Ollama **or** LM Studio | Ollama 0.3+ / LM Studio 0.3+ | [ollama.com](https://ollama.com) / [lmstudio.ai](https://lmstudio.ai) |
| Node.js | 22.6+ | [nodejs.org](https://nodejs.org) |
| Python | 3.11+ | [python.org](https://www.python.org) |
| uv | 0.5+ | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |

> **LLM provider**: you can use **Ollama**, **LM Studio**, or both. DeepFindr auto-detects which provider is running at startup. If both are active, **LM Studio takes priority**. You can select the model in the app Settings.

> **Cross-platform**: DeepFindr runs on **macOS**, **Windows**, and **Linux**. Docker Desktop must be running before you launch the app. macOS Apple Silicon benefits from MLX-optimized models for faster inference.

---

## Quick start (5 minutes)

### Step 1 — Clone the project

```bash
git clone <repo-url> DeepFindr
cd DeepFindr
```

### Step 2 — Pull a chat model

Pull a chat model in **Ollama** or load one in **LM Studio**:

```bash
# Ollama example
ollama pull qwen2.5:7b
```

The embedding model for indexing is built-in and downloads automatically on first launch.

### Step 3 — Install and run everything

Open **three separate terminal windows** and run one command in each:

**Terminal 1 — Docker services (Qdrant vector database)**

```bash
# macOS Apple Silicon
docker compose --profile mps up

# Windows / Linux with NVIDIA GPU
# docker compose --profile cuda up

# Any machine (CPU only, slower)
# docker compose --profile cpu up
```

**Terminal 2 — Backend API**

```bash
cd backend
uv run fastapi dev api/main.py
```

**Terminal 3 — Desktop app**

```bash
cd deepfindr-app
npm install   # first time only
npm run dev
```

The desktop app opens automatically. On first launch, it walks you through a setup wizard.

---

## Automated setup script

If you prefer a single script for everything:

```bash
#!/bin/bash
# setup.sh — run once from the DeepFindr root directory

set -e

echo "=== DeepFindr Setup ==="

# 1. Check Docker Desktop is running
if ! docker info > /dev/null 2>&1; then
  echo "ERROR: Docker Desktop is not running. Please start it first."
  exit 1
fi

# 2. Pull a chat model (skip if using LM Studio)
echo "Pulling Ollama chat model..."
ollama pull qwen2.5:7b 2>/dev/null || echo "Ollama not installed — use LM Studio instead"

# 3. Install backend dependencies
echo "Installing backend dependencies..."
cd backend
uv sync
cd ..

# 4. Install Electron app dependencies
echo "Installing Electron app dependencies..."
cd deepfindr-app
npm install
cd ..

# 5. Install MCP server dependencies
echo "Installing MCP server dependencies..."
cd mcp-server
npm install
npm run build
cd ..

echo ""
echo "=== Setup complete! ==="
echo ""
echo "To start DeepFindr, open three terminals:"
echo "  Terminal 1 (Docker):   docker compose --profile mps up"
echo "  Terminal 2 (Backend):  cd backend && uv run fastapi dev api/main.py"
echo "  Terminal 3 (App):      cd deepfindr-app && npm run dev"
```

Save this as `setup.sh`, make it executable, and run it:

```bash
chmod +x setup.sh
./setup.sh
```

---

## Hardware profiles

DeepFindr automatically selects the right profile based on your hardware, but you can also specify it manually:

| Profile | Command | Who should use it |
|---------|---------|-------------------|
| `mps` | `docker compose --profile mps up` | macOS with Apple Silicon (M1/M2/M3/M4) |
| `cuda` | `docker compose --profile cuda up` | Windows/Linux with NVIDIA GPU |
| `cpu` | `docker compose --profile cpu up` | Any machine (fallback, slower) |

---

## Which LLM models to use

DeepFindr works with any model available in Ollama or LM Studio. The model is selected in the app **Settings → Models**.

> **Embedding model**: the embedding model (`nomic-embed-text-v1`) is built into the backend via ONNX and downloaded automatically on first launch. No setup needed — it works offline regardless of your LLM provider.

### Choosing the right model for your hardware

The model size you can run depends on your available memory (unified RAM on Mac, VRAM on NVIDIA GPUs):

| Available memory | Max model size | Example models | Notes |
|-----------------|---------------|----------------|-------|
| **8 GB** | 7B | Qwen 2.5 7B, Llama 3.1 8B, Mistral 7B | Basic quality, fast inference |
| **12 GB** (RTX 3060) | 7–8B | Qwen3 8B, Gemma 2 9B | Good for quick answers |
| **16–18 GB** | 14B | Qwen 2.5 14B, Phi-4 14B | Good balance of quality and speed |
| **24 GB** (RTX 3090/4090) | 14–22B | Mistral Small 24B, Qwen 2.5 14B (high quant) | Strong reasoning capability |
| **32–36 GB** (M4 Pro) | 30B | Qwen 2.5 32B (Q4), DeepSeek-R1 32B | Near expert-level answers |
| **48+ GB** (M4 Max, RTX 5090) | 70B | Qwen 2.5 72B (Q4), Llama 3.1 70B | Best quality available locally |

> **Tip**: on macOS with Apple Silicon, prefer **MLX-optimized** models in LM Studio for best performance. On Windows/Linux with NVIDIA GPUs, use **GGUF** models in Ollama or LM Studio.

### With Ollama

Pull any model that fits your hardware:

```bash
ollama pull qwen2.5:7b         # 8 GB+ RAM/VRAM
ollama pull qwen2.5:14b        # 16 GB+ RAM/VRAM
ollama pull qwen2.5:32b        # 32 GB+ RAM/VRAM
```

### With LM Studio

Download and load any model from the LM Studio model catalog. LM Studio shows compatible models based on your hardware and handles quantization automatically.

### Auto-detection

DeepFindr automatically detects which provider is running:

| Scenario | Provider used |
|----------|--------------|
| Only Ollama running | Ollama |
| Only LM Studio running | LM Studio |
| Both running | **LM Studio** (priority) |
| Neither running | Error — start one of them |

---

## Building a distributable app

```bash
cd deepfindr-app

# macOS — creates a .dmg
npm run build:mac

# Windows — creates an installer
npm run build:win

# Linux — creates AppImage
npm run build:linux
```

Output goes to `deepfindr-app/dist/`.

---

## Project structure

```
DeepFindr/
├── backend/          # FastAPI API + RAG pipeline + ingestion
├── deepfindr-app/    # Electron desktop app (React + TypeScript)
├── mcp-server/       # MCP server for Cursor IDE and Claude Desktop
└── docker-compose.yml
```

Each module has its own README with detailed setup instructions:

- [Backend README](backend/README.md)
- [Desktop App README](deepfindr-app/README.md)
- [MCP Server README](mcp-server/README.md)
