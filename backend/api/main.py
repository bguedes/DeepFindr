"""
DeepFindr FastAPI application — entry point
Architecture : monolithe modulaire, 4 routers montés ici
Démarrage : uv run fastapi dev api/main.py (dev) | uvicorn api.main:app (prod/Docker)
"""
import asyncio
import os
from contextlib import asynccontextmanager
from typing import AsyncGenerator

import structlog
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import update

from api.routes import health, sources, chat, config, models, search, buckets, export
from db import async_session
from models.source import Source
from rag.qdrant_client import qdrant_manager

logger = structlog.get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("deepfindr_api_started", version="0.1.0")

    # Ensure data directory exists
    os.makedirs("data", exist_ok=True)

    # Apply Alembic migrations — run in thread pool to avoid event loop conflict
    # (env.py uses asyncio.run() which requires no running loop in the calling thread)
    alembic_cfg = Config("alembic.ini")
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, command.upgrade, alembic_cfg, "head")
    logger.info("db_migrations_applied")

    # Ensure Qdrant collection exists (idempotent)
    await qdrant_manager.ensure_collection_exists()
    logger.info("qdrant_collection_ready")

    # Reset sources stuck in 'crawling'/'ingesting' from a previous interrupted run
    async with async_session() as session:
        result = await session.execute(
            update(Source)
            .where(Source.status.in_(["crawling", "ingesting"]))
            .values(status="error")
            .returning(Source.id)
        )
        stuck = result.scalars().all()
        if stuck:
            await session.commit()
            logger.warning("startup_reset_stuck_sources", count=len(stuck), ids=stuck)

    yield
    logger.info("deepfindr_api_stopped")


app = FastAPI(
    title="DeepFindr API",
    version="0.1.0",
    description="Local RAG pipeline API — 100% local inference, zero external traffic",
    docs_url="/docs",
    redoc_url=None,
    lifespan=lifespan,
)

# CORS — Electron renderer (dev: Vite port 5173, prod: file:// → null origin)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",    # Vite dev renderer
        "http://localhost:4173",    # Vite preview
        "null",                     # Electron packaged app (file:// origin)
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)

# Mount routers
app.include_router(health.router)
app.include_router(sources.router)
app.include_router(chat.router)
app.include_router(config.router)
app.include_router(models.router)
app.include_router(search.router)
app.include_router(buckets.router)
app.include_router(export.router)
