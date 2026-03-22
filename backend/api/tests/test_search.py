"""
Tests — POST /search chunks bruts (Story 5.1 — T10)
Utilise TestClient synchrone (FastAPI) avec mocks embed, hybrid_search et session.
"""
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from api.main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fake_chunks() -> list[dict]:
    return [
        {
            "id": "chunk-1",
            "score": 0.92,
            "payload": {
                "text": "OCI Object Storage est un service de stockage d'objets.",
                "source_id": "src-001",
                "type": "pdf",
                "ingested_at": "2026-01-15T10:00:00",
            },
        },
        {
            "id": "chunk-2",
            "score": 0.78,
            "payload": {
                "text": "Buckets et namespaces dans OCI.",
                "source_id": "src-001",
                "type": "pdf",
                "ingested_at": "2026-01-15T10:00:00",
            },
        },
    ]


def _make_mock_session(source_name: str = "OCI Docs PDF", source_type: str = "pdf"):
    from models.source import Source

    mock_source = MagicMock(spec=Source)
    mock_source.name = source_name
    mock_source.type = source_type
    mock_source.ingested_at = None

    mock_session = AsyncMock(spec=AsyncSession)
    mock_session.get = AsyncMock(return_value=mock_source)
    return mock_session


def _session_override(mock_session):
    async def override():
        yield mock_session
    return override


# ---------------------------------------------------------------------------
# T10.1a — POST /search 200 → retourne list[ChunkResult]
# ---------------------------------------------------------------------------

def test_post_search_200_retourne_chunks():
    """T10.1a — POST /search → 200 + liste de ChunkResult avec text/score/source_id."""
    from db import get_session

    mock_session = _make_mock_session()
    app.dependency_overrides[get_session] = _session_override(mock_session)

    try:
        with (
            patch("api.routes.search.embed_dense", new_callable=AsyncMock, return_value=[0.1] * 768),
            patch("api.routes.search.embed_sparse", return_value=([0, 1], [0.5, 0.5])),
            patch("api.routes.search.hybrid_search", new_callable=AsyncMock, return_value=_fake_chunks()),
        ):
            response = client.post(
                "/search",
                json={"query": "OCI Object Storage"},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == 2
    assert data[0]["text"] == "OCI Object Storage est un service de stockage d'objets."
    assert data[0]["score"] == pytest.approx(0.92)
    assert data[0]["source_id"] == "src-001"
    assert data[0]["source_name"] == "OCI Docs PDF"
    assert data[0]["source_type"] == "pdf"


# ---------------------------------------------------------------------------
# T10.1b — POST /search avec filters → transmis à hybrid_search
# ---------------------------------------------------------------------------

def test_post_search_avec_filters_transmis():
    """T10.1b — Les filtres fournis sont transmis tels quels à hybrid_search."""
    from db import get_session

    filters_payload = {"type": "pdf", "tags": ["OCI"]}
    captured: dict = {}

    async def _capture_search(*, question_vector, question_sparse_indices,
                               question_sparse_values, limit, filters=None,
                               bucket_ids=None):
        captured["filters"] = filters
        return _fake_chunks()

    mock_session = _make_mock_session()
    app.dependency_overrides[get_session] = _session_override(mock_session)

    try:
        with (
            patch("api.routes.search.embed_dense", new_callable=AsyncMock, return_value=[0.1] * 768),
            patch("api.routes.search.embed_sparse", return_value=([0], [1.0])),
            patch("api.routes.search.hybrid_search", side_effect=_capture_search),
        ):
            response = client.post(
                "/search",
                json={"query": "OCI", "filters": filters_payload},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert captured["filters"] == filters_payload


# ---------------------------------------------------------------------------
# T10.1c — POST /search query vide → 422
# ---------------------------------------------------------------------------

def test_post_search_query_vide_422():
    """T10.1c — query="" → 422 Unprocessable Entity (min_length=1)."""
    response = client.post(
        "/search",
        json={"query": ""},
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# T10.1d — POST /search limit hors borne → 422
# ---------------------------------------------------------------------------

def test_post_search_limit_trop_petit_422():
    """T10.1d — limit=0 (< ge=1) → 422 Unprocessable Entity."""
    response = client.post(
        "/search",
        json={"query": "OCI", "limit": 0},
    )
    assert response.status_code == 422


def test_post_search_limit_trop_grand_422():
    """T10.1d — limit=21 (> le=20) → 422 Unprocessable Entity."""
    response = client.post(
        "/search",
        json={"query": "OCI", "limit": 21},
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# T6.5 — bucket_ids transmis depuis body vers hybrid_search (Story 7.3 AC4)
# ---------------------------------------------------------------------------

def test_post_search_avec_bucket_ids():
    """T6.5 — bucket_ids dans le body sont transmis à hybrid_search (AC4)."""
    from db import get_session

    captured: dict = {}

    async def _capture_search(*, question_vector, question_sparse_indices,
                               question_sparse_values, limit, filters=None,
                               bucket_ids=None):
        captured["bucket_ids"] = bucket_ids
        return _fake_chunks()

    mock_session = _make_mock_session()
    app.dependency_overrides[get_session] = _session_override(mock_session)

    try:
        with (
            patch("api.routes.search.embed_dense", new_callable=AsyncMock, return_value=[0.1] * 768),
            patch("api.routes.search.embed_sparse", return_value=([0], [1.0])),
            patch("api.routes.search.hybrid_search", side_effect=_capture_search),
        ):
            response = client.post(
                "/search",
                json={"query": "OCI", "bucket_ids": ["b1"]},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert captured.get("bucket_ids") == ["b1"]


def test_post_search_bucket_ids_vide_transmet_none():
    """M3 — bucket_ids=[] dans le body → bucket_ids=None transmis à hybrid_search (AC2)."""
    from db import get_session

    captured: dict = {}

    async def _capture_search(*, question_vector, question_sparse_indices,
                               question_sparse_values, limit, filters=None,
                               bucket_ids=None):
        captured["bucket_ids"] = bucket_ids
        return _fake_chunks()

    mock_session = _make_mock_session()
    app.dependency_overrides[get_session] = _session_override(mock_session)

    try:
        with (
            patch("api.routes.search.embed_dense", new_callable=AsyncMock, return_value=[0.1] * 768),
            patch("api.routes.search.embed_sparse", return_value=([0], [1.0])),
            patch("api.routes.search.hybrid_search", side_effect=_capture_search),
        ):
            response = client.post(
                "/search",
                json={"query": "OCI", "bucket_ids": []},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert captured.get("bucket_ids") is None
