"""
Database engine — SQLite via aiosqlite + SQLAlchemy async
SQLite = source de vérité pour les métadonnées sources (architecture décision)
Qdrant payload = projection dénormalisée optimisée retrieval
Migration Alembic appliquée automatiquement au démarrage (NFR-M1)
Implémentation complète : Story 2.1
"""
from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from config import settings

DATABASE_URL = f"sqlite+aiosqlite:///{settings.sqlite_path}"

engine = create_async_engine(DATABASE_URL, echo=settings.debug)
async_session = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency — yields an async SQLAlchemy session."""
    async with async_session() as session:
        yield session
