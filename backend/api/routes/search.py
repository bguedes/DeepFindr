"""
Search router — POST /search → chunks bruts sans LLM (Story 5.1)
Utilisé par le MCP Server (outils search et filter) via HTTP localhost:8000.
Boundary 5 : MCP server → FastAPI uniquement, jamais Qdrant direct.
"""
import structlog
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from ingestion.pipeline import embed_dense, embed_sparse
from models.schemas import ChunkResult, SearchRequest
from models.source import Source
from rag.retriever import hybrid_search

router = APIRouter(prefix="/search", tags=["search"])
logger = structlog.get_logger(__name__)


@router.post("", response_model=list[ChunkResult])
async def search_chunks(
    body: SearchRequest,
    session: AsyncSession = Depends(get_session),
) -> list[ChunkResult]:
    """
    Recherche vectorielle hybride (dense+sparse RRF) sans LLM.
    Retourne les chunks les plus pertinents avec métadonnées source.
    Accepte les mêmes filtres que POST /chat/ask (type, source_id, tags, date_from, date_to).
    """
    question_vector = await embed_dense(body.query)
    sparse_indices, sparse_values = embed_sparse(body.query)

    chunks = await hybrid_search(
        question_vector=question_vector,
        question_sparse_indices=sparse_indices,
        question_sparse_values=sparse_values,
        limit=body.limit,
        filters=body.filters or None,
        bucket_ids=body.bucket_ids or None,  # Story 7.3
    )

    results: list[ChunkResult] = []
    for chunk in chunks:
        payload = chunk.get("payload", {})
        source_id = payload.get("source_id", "")

        source_name = "Inconnu"
        source_type = payload.get("type", "")
        ingested_at: str | None = None

        if source_id:
            source = await session.get(Source, source_id)
            if source:
                source_name = source.name
                source_type = source.type
                ingested_at = source.ingested_at.isoformat() if source.ingested_at else None

        results.append(
            ChunkResult(
                text=payload.get("text", ""),
                score=chunk.get("score", 0.0),
                source_id=source_id,
                source_name=source_name,
                source_type=source_type,
                ingested_at=ingested_at,
            )
        )

    logger.info("search_chunks_done", count=len(results), limit=body.limit)
    return results
