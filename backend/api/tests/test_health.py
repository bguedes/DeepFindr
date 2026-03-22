"""
Tests — Story 1.1 AC#2 : GET /health répond 200 avec le bon format
"""
import pytest
from fastapi.testclient import TestClient
from api.main import app

client = TestClient(app)


def test_health_returns_200():
    """AC#2 : GET /health doit retourner 200."""
    response = client.get("/health")
    assert response.status_code == 200


def test_health_response_format():
    """AC#2 : Le corps de réponse doit correspondre au format défini."""
    response = client.get("/health")
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "deepfindr-backend"
    assert "version" in data


def test_health_content_type():
    """GET /health doit retourner du JSON."""
    response = client.get("/health")
    assert "application/json" in response.headers["content-type"]


def test_staleness_checker_logic():
    """Story 1.1 — staleness.py : logique de base testable sans DB."""
    from datetime import datetime, timedelta, timezone
    from staleness import is_source_stale

    now = datetime.now(timezone.utc)
    old = now - timedelta(days=91)
    fresh = now - timedelta(days=10)

    assert is_source_stale(old, threshold_days=90) is True
    assert is_source_stale(fresh, threshold_days=90) is False
