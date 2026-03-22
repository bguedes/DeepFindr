"""
Tests — POST /chat/ask SSE streaming (Story 3.1 — T8)
"""
import json
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def _fake_sse_events():
    """Générateur SSE factice simulant un pipeline RAG complet."""
    return [
        {"type": "token", "content": "Bonjour"},
        {"type": "token", "content": " monde"},
        {"type": "sources", "sources": [{"title": "Doc A", "url": "http://example.com", "ingested_at": "2026-01-01"}]},
        {"type": "confidence", "level": "rag_sourced", "score": 0.87},
        {"type": "done"},
    ]


async def _fake_query(*args, **kwargs):
    """Mock async generator pour query_engine.query."""
    for event in _fake_sse_events():
        yield event


# ---------------------------------------------------------------------------
# T8.1 — POST /chat/ask → 200 + Content-Type text/event-stream
# ---------------------------------------------------------------------------

def test_post_chat_ask_200_streaming():
    """T8.1 — POST /chat/ask retourne 200 avec Content-Type text/event-stream."""
    with patch("rag.query_engine.query", side_effect=_fake_query):
        response = client.post(
            "/chat/ask",
            json={"question": "Qu'est-ce que OCI Object Storage ?"},
        )

    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]


# ---------------------------------------------------------------------------
# T8.2 — Payload SSE contient type: token
# ---------------------------------------------------------------------------

def test_post_chat_ask_contient_token_event():
    """T8.2 — La réponse SSE contient au moins un événement type=token."""
    with patch("rag.query_engine.query", side_effect=_fake_query):
        response = client.post(
            "/chat/ask",
            json={"question": "Qu'est-ce que OCI ?"},
        )

    # Parser les events SSE
    events = _parse_sse(response.text)
    token_events = [e for e in events if e.get("type") == "token"]
    assert len(token_events) > 0


# ---------------------------------------------------------------------------
# T8.3 — Payload SSE contient type: done
# ---------------------------------------------------------------------------

def test_post_chat_ask_contient_done_event():
    """T8.3 — La réponse SSE contient un événement type=done."""
    with patch("rag.query_engine.query", side_effect=_fake_query):
        response = client.post(
            "/chat/ask",
            json={"question": "Qu'est-ce que OCI ?"},
        )

    events = _parse_sse(response.text)
    done_events = [e for e in events if e.get("type") == "done"]
    assert len(done_events) == 1


# ---------------------------------------------------------------------------
# T8.4 — question="" → 422 validation error
# ---------------------------------------------------------------------------

def test_post_chat_ask_question_vide_422():
    """T8.4 — question vide → 422 Unprocessable Entity (Field min_length=1)."""
    response = client.post(
        "/chat/ask",
        json={"question": ""},
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _parse_sse(text: str) -> list[dict]:
    """Parse les lignes SSE → liste de dicts JSON."""
    events = []
    for line in text.splitlines():
        if line.startswith("data: "):
            payload = line[6:].strip()
            if payload == "ping":
                continue
            try:
                events.append(json.loads(payload))
            except json.JSONDecodeError:
                pass
    return events


# ---------------------------------------------------------------------------
# T6.4 — bucket_ids transmis depuis body vers query_engine.query
# ---------------------------------------------------------------------------

def test_chat_ask_transmet_bucket_ids():
    """T6.4 — bucket_ids dans le body sont transmis à query_engine.query (AC3)."""
    captured: dict = {}

    async def _fake_query_capture(*args, **kwargs):
        captured.update(kwargs)
        for event in _fake_sse_events():
            yield event

    with patch("rag.query_engine.query", side_effect=_fake_query_capture):
        response = client.post(
            "/chat/ask",
            json={"question": "OCI ?", "bucket_ids": ["b1", "b2"]},
        )

    assert response.status_code == 200
    assert captured.get("bucket_ids") == ["b1", "b2"]


def test_chat_ask_bucket_ids_vide_transmet_none():
    """M3 — bucket_ids=[] dans le body → bucket_ids=None transmis à query_engine.query (AC2)."""
    captured: dict = {}

    async def _fake_query_capture(*args, **kwargs):
        captured.update(kwargs)
        for event in _fake_sse_events():
            yield event

    with patch("rag.query_engine.query", side_effect=_fake_query_capture):
        response = client.post(
            "/chat/ask",
            json={"question": "OCI ?", "bucket_ids": []},
        )

    assert response.status_code == 200
    assert captured.get("bucket_ids") is None
