"""
RAG Retriever — hybrid_search dense+sparse RRF via Qdrant (Story 3.1)
Un seul appel Qdrant avec prefetch — fusion RRF native.
Story 3.5 : filtres structurés (type, source_id, tags, date range).
"""
from datetime import datetime

import structlog
from qdrant_client.models import (
    DatetimeRange,
    FieldCondition,
    Filter,
    Fusion,
    FusionQuery,
    MatchAny,
    MatchValue,
    Prefetch,
    SparseVector,
)

from rag.qdrant_client import qdrant_manager

logger = structlog.get_logger(__name__)


async def hybrid_search(
    question_vector: list[float],
    question_sparse_indices: list[int],
    question_sparse_values: list[float],
    limit: int = 5,
    filters: dict | None = None,
    bucket_ids: list[str] | None = None,  # Story 7.3 — filtre par bucket(s)
) -> list[dict]:
    """
    Recherche hybride dense+sparse RRF dans Qdrant.
    Retourne list[{id, score, payload}].

    Args:
        question_vector: Vecteur dense 768d de la question
        question_sparse_indices: Indices sparse SPLADE de la question
        question_sparse_values: Valeurs sparse SPLADE de la question
        limit: Nombre max de résultats
        filters: Filtres metadata structurés (Story 3.5)
            - type?: str         — ex. "pdf", "url", "github"
            - source_id?: str    — identifiant source exact
            - tags?: list[str]   — OR match sur les tags
            - date_from?: str    — ISO 8601, borne inférieure ingestion_date
            - date_to?: str      — ISO 8601, borne supérieure ingestion_date
        bucket_ids: Liste d'IDs de buckets à filtrer (Story 7.3)
            - Si non vide → filtre MatchAny sur payload bucket_id
            - Si None ou [] → pas de filtre bucket (pool global)
    """
    # Construction du filtre Qdrant structuré (Story 3.5 + 7.3)
    conditions = []
    if filters:
        # Filtre par type de document (match exact)
        type_val = filters.get("type")
        if type_val:
            conditions.append(
                FieldCondition(key="type", match=MatchValue(value=type_val))
            )

        # Filtre par source_id (match exact)
        source_id = filters.get("source_id")
        if source_id:
            conditions.append(
                FieldCondition(key="source_id", match=MatchValue(value=source_id))
            )

        # Filtre par tags (OR match — au moins un tag présent)
        tags = filters.get("tags")
        if tags:
            conditions.append(
                FieldCondition(key="tags", match=MatchAny(any=tags))
            )

        # Filtre par plage de dates d'ingestion
        date_from = filters.get("date_from")
        date_to = filters.get("date_to")
        if date_from or date_to:
            range_kwargs: dict = {}
            if date_from:
                range_kwargs["gte"] = datetime.fromisoformat(
                    date_from.replace("Z", "+00:00")
                )
            if date_to:
                range_kwargs["lte"] = datetime.fromisoformat(
                    date_to.replace("Z", "+00:00")
                )
            conditions.append(
                FieldCondition(
                    key="ingestion_date",
                    range=DatetimeRange(**range_kwargs),
                )
            )

    # Filtre par bucket_ids (Story 7.3) — combiné avec les filtres existants
    if bucket_ids:
        conditions.append(
            FieldCondition(key="bucket_id", match=MatchAny(any=bucket_ids))
        )

    qdrant_filter = Filter(must=conditions) if conditions else None

    # Requête hybride avec prefetch dense + sparse, fusion RRF native
    results = await qdrant_manager.client.query_points(
        collection_name=qdrant_manager.collection_name,
        prefetch=[
            Prefetch(
                query=question_vector,
                using="dense",
                limit=limit * 2,
                filter=qdrant_filter,
            ),
            Prefetch(
                query=SparseVector(
                    indices=question_sparse_indices,
                    values=question_sparse_values,
                ),
                using="sparse",
                limit=limit * 2,
                filter=qdrant_filter,
            ),
        ],
        query=FusionQuery(fusion=Fusion.RRF),
        limit=limit,
        query_filter=qdrant_filter,
        with_payload=True,
    )

    chunks = [
        {"id": r.id, "score": r.score, "payload": r.payload or {}}
        for r in results.points
    ]
    logger.info("hybrid_search_done", count=len(chunks), limit=limit)
    return chunks
