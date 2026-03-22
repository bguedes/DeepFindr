"""
Tests — hybrid_search filtres structurés (Story 3.5 — T7)
AC2 : type, source_id, tags, date range transmis correctement à Qdrant.
"""
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from qdrant_client.models import DatetimeRange, FieldCondition, MatchAny, MatchValue

from rag.retriever import hybrid_search

_EMPTY_RESULT = MagicMock()
_EMPTY_RESULT.points = []

_BASE_KWARGS = dict(
    question_vector=[0.0] * 768,
    question_sparse_indices=[],
    question_sparse_values=[],
)


def _get_filter_conditions(mock_manager) -> list:
    """Helper — extrait la liste des conditions du filtre Qdrant passé à query_points."""
    call_kwargs = mock_manager.client.query_points.call_args.kwargs
    qdrant_filter = call_kwargs.get("filter")
    assert qdrant_filter is not None, "Aucun filtre Qdrant construit"
    return qdrant_filter.must


@pytest.mark.asyncio
async def test_filtrage_par_type():
    """T7.1 — filters={type:'pdf'} → FieldCondition(key='type', match=MatchValue('pdf'))."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, filters={"type": "pdf"})

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 1
    cond = conditions[0]
    assert isinstance(cond, FieldCondition)
    assert cond.key == "type"
    assert isinstance(cond.match, MatchValue)
    assert cond.match.value == "pdf"


@pytest.mark.asyncio
async def test_filtrage_par_source_id():
    """T7.2 — filters={source_id:'abc'} → FieldCondition(key='source_id', match=MatchValue('abc'))."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, filters={"source_id": "abc"})

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 1
    cond = conditions[0]
    assert cond.key == "source_id"
    assert isinstance(cond.match, MatchValue)
    assert cond.match.value == "abc"


@pytest.mark.asyncio
async def test_filtrage_par_tags_liste():
    """T7.3 — filters={tags:['Python','OCI']} → MatchAny(any=[...]) sur key='tags'."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, filters={"tags": ["Python", "OCI"]})

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 1
    cond = conditions[0]
    assert cond.key == "tags"
    assert isinstance(cond.match, MatchAny)
    assert set(cond.match.any) == {"Python", "OCI"}


@pytest.mark.asyncio
async def test_filtrage_par_date_range():
    """T7.4 — date_from + date_to → DatetimeRange(gte=..., lte=...) sur key='ingestion_date'."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(
            **_BASE_KWARGS,
            filters={
                "date_from": "2026-01-01T00:00:00Z",
                "date_to": "2026-03-01T00:00:00Z",
            },
        )

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 1
    cond = conditions[0]
    assert cond.key == "ingestion_date"
    assert isinstance(cond.range, DatetimeRange)
    assert cond.range.gte is not None
    assert cond.range.lte is not None


@pytest.mark.asyncio
async def test_filtres_cumules():
    """T7.5 — filters={type:'pdf', tags:['OCI']} → 2 conditions dans Filter(must=[...])."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(
            **_BASE_KWARGS,
            filters={"type": "pdf", "tags": ["OCI"]},
        )

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 2

    keys = {c.key for c in conditions}
    assert keys == {"type", "tags"}


# ---------------------------------------------------------------------------
# Tests Story 7.3 — Filtrage par bucket_ids
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_filtrage_par_bucket_ids():
    """T6.1 — bucket_ids=['b1','b2'] → FieldCondition(key='bucket_id', MatchAny)."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, bucket_ids=["b1", "b2"])

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 1
    cond = conditions[0]
    assert isinstance(cond, FieldCondition)
    assert cond.key == "bucket_id"
    assert isinstance(cond.match, MatchAny)
    assert set(cond.match.any) == {"b1", "b2"}


@pytest.mark.asyncio
async def test_bucket_ids_vide_aucune_condition_bucket():
    """T6.2 — bucket_ids=[] → aucune condition bucket_id dans le filtre Qdrant (AC2)."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, bucket_ids=[])

    call_kwargs = mock_manager.client.query_points.call_args.kwargs
    qdrant_filter = call_kwargs.get("filter")
    # bucket_ids=[] → aucune condition → pas de filtre du tout
    assert qdrant_filter is None


@pytest.mark.asyncio
async def test_bucket_ids_combine_avec_type():
    """T6.3 — bucket_ids=['b1'] + filters={type:'pdf'} → 2 conditions dans Filter(must=[...]) (AC6)."""
    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "col"
        mock_manager.client.query_points = AsyncMock(return_value=_EMPTY_RESULT)

        await hybrid_search(**_BASE_KWARGS, filters={"type": "pdf"}, bucket_ids=["b1"])

    conditions = _get_filter_conditions(mock_manager)
    assert len(conditions) == 2
    keys = {c.key for c in conditions}
    assert keys == {"type", "bucket_id"}
