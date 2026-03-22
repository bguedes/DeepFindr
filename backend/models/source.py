"""
Source SQLAlchemy model — schema SQLite (architecture décision)
SQLite = source de vérité. Qdrant payload = projection dénormalisée.
Migrations Alembic versionnées (NFR-M1). Implémenté dans Story 2.1.

Schema :
sources(id, name, type, url, ingested_at, chunks_count, quality_score,
        tags, hash, status, last_checked, bucket_id)
"""
from datetime import datetime

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[str] = mapped_column(String, primary_key=True)            # UUID4
    name: Mapped[str] = mapped_column(String, nullable=False)
    type: Mapped[str] = mapped_column(String, nullable=False)            # pdf|docx|pptx|md|url|github
    url: Mapped[str | None] = mapped_column(Text, nullable=True)
    ingested_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    chunks_count: Mapped[int] = mapped_column(Integer, default=0)
    quality_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    tags: Mapped[list] = mapped_column(JSON, default=list)
    hash: Mapped[str | None] = mapped_column(String, nullable=True)      # SHA256 pour déduplication (FR-08)
    status: Mapped[str] = mapped_column(String, default="pending")       # pending|ingesting|ready|error|stale
    last_checked: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    bucket_id: Mapped[str | None] = mapped_column(String, nullable=True, default=None)  # Story 7.2 — nullable, pas de FK
    pages_crawled: Mapped[int] = mapped_column(Integer, default=0)       # URL crawl progress (updated per BFS level)
    pages_detected: Mapped[int] = mapped_column(Integer, default=0)      # Total URLs discovered during crawl
    failed_pages: Mapped[int] = mapped_column(Integer, default=0)        # Pages that failed to load/parse
    crawl_duration_s: Mapped[int] = mapped_column(Integer, default=0)    # Total crawl duration in seconds
    sections: Mapped[list | None] = mapped_column(JSON, nullable=True)   # [{section, count}] top URL path groups
