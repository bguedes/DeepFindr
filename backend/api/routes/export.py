"""
Export / Import endpoints — sérialisation complète de la knowledge base
GET  /export        → gzip JSON (buckets + sources + vecteurs Qdrant) → .dfexport
POST /export/import → importe un fichier .dfexport dans cette instance
"""
import gzip
import json
from datetime import datetime, timezone
from uuid import uuid4

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from models.bucket import Bucket
from models.source import Source
from rag.qdrant_client import qdrant_manager

logger = structlog.get_logger(__name__)

router = APIRouter(prefix="/export", tags=["export"])


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

@router.get("")
async def export_knowledge_base(
    session: AsyncSession = Depends(get_session),
) -> StreamingResponse:
    """
    Export all ready sources with their Qdrant vectors as a gzip-compressed JSON file.
    Only sources with status='ready' are exported.
    """
    # Buckets
    buckets_result = await session.execute(select(Bucket).order_by(Bucket.name))
    buckets = buckets_result.scalars().all()

    # Sources (ready only — skip crawling/error/ingesting)
    sources_result = await session.execute(
        select(Source).where(Source.status == "ready").order_by(Source.ingested_at)
    )
    sources = sources_result.scalars().all()

    exported_sources = []
    for src in sources:
        vectors = await qdrant_manager.scroll_by_source(str(src.id))
        exported_sources.append({
            "id": src.id,
            "name": src.name,
            "type": src.type,
            "url": src.url,
            "ingested_at": src.ingested_at.isoformat() if src.ingested_at else None,
            "chunks_count": src.chunks_count,
            "quality_score": src.quality_score,
            "tags": src.tags or [],
            "hash": src.hash,
            "bucket_id": src.bucket_id,
            "vectors": vectors,
        })

    payload = {
        "version": "1.0",
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "buckets": [
            {"id": b.id, "name": b.name, "created_at": b.created_at.isoformat()}
            for b in buckets
        ],
        "sources": exported_sources,
    }

    json_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    gz_bytes = gzip.compress(json_bytes, compresslevel=6)

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    filename = f"deepfindr_{timestamp}.dfexport"

    logger.info(
        "export_done",
        buckets=len(buckets),
        sources=len(exported_sources),
        size_mb=round(len(gz_bytes) / 1_048_576, 2),
    )

    def _stream():
        yield gz_bytes

    return StreamingResponse(
        _stream(),
        media_type="application/gzip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

class ImportResult(BaseModel):
    buckets_imported: int
    sources_imported: int
    sources_skipped: int
    vectors_imported: int


@router.post("/import", response_model=ImportResult)
async def import_knowledge_base(
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> ImportResult:
    """
    Import a .tbmexport file (gzip JSON).
    - Buckets: created if name doesn't exist, otherwise mapped to existing.
    - Sources: skipped if same URL (url sources) or same hash (file sources) already exists.
    - Vectors: upserted with new source_id to avoid collisions.
    """
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="Empty request body")

    try:
        json_bytes = gzip.decompress(body)
        data: dict = json.loads(json_bytes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid export file: {exc}") from exc

    if data.get("version") != "1.0":
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported export format version: {data.get('version')}",
        )

    # --- Buckets ---
    bucket_id_map: dict[str, str] = {}
    buckets_imported = 0

    for b in data.get("buckets", []):
        existing = await session.execute(select(Bucket).where(Bucket.name == b["name"]))
        existing_bucket = existing.scalar_one_or_none()
        if existing_bucket:
            bucket_id_map[b["id"]] = existing_bucket.id
        else:
            new_id = str(uuid4())
            created_at = datetime.fromisoformat(b["created_at"]) if b.get("created_at") else datetime.now(timezone.utc)
            session.add(Bucket(id=new_id, name=b["name"], created_at=created_at))
            bucket_id_map[b["id"]] = new_id
            buckets_imported += 1

    await session.commit()

    # --- Sources ---
    sources_imported = 0
    sources_skipped = 0
    vectors_imported = 0

    for src in data.get("sources", []):
        # Duplicate detection
        is_duplicate = False
        if src.get("url"):
            res = await session.execute(select(Source).where(Source.url == src["url"]))
            if res.scalar_one_or_none():
                is_duplicate = True
        elif src.get("hash"):
            res = await session.execute(select(Source).where(Source.hash == src["hash"]))
            if res.scalar_one_or_none():
                is_duplicate = True

        if is_duplicate:
            sources_skipped += 1
            logger.info("import_source_skipped_duplicate", name=src.get("name"))
            continue

        new_source_id = str(uuid4())
        new_bucket_id = bucket_id_map.get(src["bucket_id"]) if src.get("bucket_id") else None
        ingested_at = datetime.fromisoformat(src["ingested_at"]) if src.get("ingested_at") else datetime.now(timezone.utc)

        session.add(Source(
            id=new_source_id,
            name=src["name"],
            type=src["type"],
            url=src.get("url"),
            ingested_at=ingested_at,
            chunks_count=src.get("chunks_count", 0),
            quality_score=src.get("quality_score"),
            tags=src.get("tags", []),
            hash=src.get("hash"),
            status="ready",
            bucket_id=new_bucket_id,
        ))
        await session.commit()

        # Upsert vectors with remapped source_id
        raw_vectors = src.get("vectors", [])
        if raw_vectors:
            chunks = [
                {
                    "id": str(uuid4()),
                    "dense": v["dense"],
                    "sparse_indices": v.get("sparse_indices", []),
                    "sparse_values": v.get("sparse_values", []),
                    "payload": {
                        **v.get("payload", {}),
                        "source_id": new_source_id,
                        "bucket_id": new_bucket_id,
                    },
                }
                for v in raw_vectors
            ]
            # Batch upsert (500 at a time to avoid Qdrant request size limits)
            batch_size = 500
            for i in range(0, len(chunks), batch_size):
                await qdrant_manager.upsert_chunks(chunks[i : i + batch_size])
            vectors_imported += len(chunks)

        sources_imported += 1
        logger.info("import_source_done", name=src.get("name"), vectors=len(raw_vectors))

    logger.info(
        "import_complete",
        buckets_imported=buckets_imported,
        sources_imported=sources_imported,
        sources_skipped=sources_skipped,
        vectors_imported=vectors_imported,
    )
    return ImportResult(
        buckets_imported=buckets_imported,
        sources_imported=sources_imported,
        sources_skipped=sources_skipped,
        vectors_imported=vectors_imported,
    )
