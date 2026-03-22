"""
Tests — RAG retriever hybrid_search (Story 3.1 — T6)
"""
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from rag.retriever import hybrid_search


def _make_point(id_: str, score: float, payload: dict):
    """Helper — crée un mock de ScoredPoint Qdrant."""
    pt = MagicMock()
    pt.id = id_
    pt.score = score
    pt.payload = payload
    return pt


@pytest.mark.asyncio
async def test_hybrid_search_retourne_chunks_scored():
    """T6.1 — hybrid_search retourne list[dict] avec clés id/score/payload."""
    fake_result = MagicMock()
    fake_result.points = [
        _make_point("abc", 0.9, {"title": "Doc A", "text": "contenu A"}),
        _make_point("def", 0.7, {"title": "Doc B", "text": "contenu B"}),
    ]

    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "test_col"
        mock_manager.client.query_points = AsyncMock(return_value=fake_result)

        results = await hybrid_search(
            question_vector=[0.1] * 768,
            question_sparse_indices=[1, 2, 3],
            question_sparse_values=[0.5, 0.3, 0.2],
        )

    assert len(results) == 2
    assert all(k in results[0] for k in ("id", "score", "payload"))
    assert results[0]["id"] == "abc"
    assert results[0]["score"] == 0.9


@pytest.mark.asyncio
async def test_rag_sourced_true_si_score_superieur_0_6():
    """T6.2 — score > 0.6 → rag_sourced doit être True."""
    fake_result = MagicMock()
    fake_result.points = [_make_point("x", 0.8, {})]

    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "test_col"
        mock_manager.client.query_points = AsyncMock(return_value=fake_result)

        results = await hybrid_search(
            question_vector=[0.0] * 768,
            question_sparse_indices=[],
            question_sparse_values=[],
        )

    rag_sourced = any(r["score"] > 0.6 for r in results)
    assert rag_sourced is True


@pytest.mark.asyncio
async def test_rag_sourced_false_si_score_inferieur_0_6():
    """T6.3 — score < 0.6 → rag_sourced doit être False."""
    fake_result = MagicMock()
    fake_result.points = [_make_point("x", 0.4, {})]

    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "test_col"
        mock_manager.client.query_points = AsyncMock(return_value=fake_result)

        results = await hybrid_search(
            question_vector=[0.0] * 768,
            question_sparse_indices=[],
            question_sparse_values=[],
        )

    rag_sourced = any(r["score"] > 0.6 for r in results)
    assert rag_sourced is False


@pytest.mark.asyncio
async def test_hybrid_search_avec_filtres():
    """T6.4 — filtres {type: pdf} → Filter Qdrant construit correctement."""
    fake_result = MagicMock()
    fake_result.points = []

    with patch("rag.retriever.qdrant_manager") as mock_manager:
        mock_manager.collection_name = "test_col"
        mock_manager.client.query_points = AsyncMock(return_value=fake_result)

        await hybrid_search(
            question_vector=[0.0] * 768,
            question_sparse_indices=[],
            question_sparse_values=[],
            filters={"type": "pdf"},
        )

    call_kwargs = mock_manager.client.query_points.call_args.kwargs
    # Vérifier qu'un filtre a bien été passé
    assert call_kwargs.get("filter") is not None
