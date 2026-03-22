"""
Application configuration — pydantic-settings
Lit depuis les variables d'environnement ou .env
"""
import os

import psutil
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _compute_max_concurrent() -> int:
    """
    Compute safe crawl parallelism from available system resources.

    Formula: min((total_ram_gb - 3) * 1.5, cpu_count / 2, 10)
      - Reserve 3 GB for OS + Qdrant + embedding model baseline.
      - Each Playwright session needs ~400 MB; 1.5 slots/GB as heuristic.
      - Cap at half the CPU count (I/O-bound task, not CPU-bound).
      - Hard cap at 10 to stay within crawl4ai dispatcher limits.
    Falls back to 4 if psutil is unavailable.
    """
    try:
        total_mb = psutil.virtual_memory().total // 1024 // 1024
        cpu = os.cpu_count() or 4
        usable_gb = max(0.0, total_mb / 1024 - 3.0)
        return max(2, min(int(usable_gb * 1.5), cpu // 2, 10))
    except Exception:
        return 4


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Server
    port: int = 8000
    debug: bool = False

    # Qdrant vector store
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    qdrant_collection: str = "deepfindr"
    qdrant_dense_dimension: int = 768  # nomic-embed-text — IMMUABLE

    # LLM Provider
    llm_provider: str = "ollama"  # "ollama" | "lm-studio"

    # Ollama LLM
    ollama_host: str = "http://localhost:11434"
    ollama_embed_model: str = "nomic-embed-text"
    live_model: str = ""   # 7B — vide = pas de modèle configuré
    prep_model: str = ""   # 14B — vide = fallback sur live_model

    # LM Studio (optional)
    lm_studio_host: str = "http://localhost:1234"

    # SQLite (Story 2.1+)
    sqlite_path: str = "./data/deepfindr.db"

    # MCP auth (Story 5.2+)
    mcp_token: str = ""

    # Source freshness alert threshold (FR-39)
    staleness_threshold_days: int = 90

    # GitHub Connector — Story 2.3
    github_token: str = ""             # Token optionnel (augmente rate limit 60 → 5000 req/h)
    github_max_file_size_mb: int = 1   # Taille max fichier (Mo) — fichiers > seuil ignorés

    # Web Crawl — Story 2.2
    crawl_max_depth: int = 2
    crawl_max_urls_depth1: int = 100
    crawl_max_urls_depth2: int = 50000  # Effectively unlimited — full-site crawl
    crawl_max_content_mb: int = 100     # Raised: large doc sites
    crawl_timeout_page: int = 30        # seconds per page
    crawl_timeout_global: int = 14400   # 4h max — background task, no HTTP timeout constraint
    crawl_max_concurrent: int = Field(default_factory=_compute_max_concurrent)  # auto-tuned to RAM/CPU


settings = Settings()
