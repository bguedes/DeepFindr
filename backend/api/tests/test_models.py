"""
Tests — GET /models endpoint (Story 3.4 — T10.3)
AC1 : liste modèles locaux retournée
AC4 : fournisseur indisponible → 200 avec models=[] + error
"""
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def mock_settings():
    """Settings minimaux pour tous les tests models."""
    with patch("api.routes.models.settings") as s:
        s.llm_provider = "ollama"
        s.live_model = "llama3.2:7b"
        s.prep_model = "qwen2.5:14b"
        yield s


def test_get_models_200():
    """T10.3a — GET /models retourne la liste des modèles avec provider (AC1)."""
    with patch("api.routes.models.get_provider") as mock_factory:
        mock_provider = AsyncMock()
        mock_provider.list_available_models = AsyncMock(
            return_value=["llama3.2:7b", "qwen2.5:14b"]
        )
        mock_factory.return_value = mock_provider

        response = client.get("/models")

    assert response.status_code == 200
    data = response.json()
    assert data["provider"] == "ollama"
    assert "llama3.2:7b" in data["models"]
    assert data["live_model"] == "llama3.2:7b"
    assert data["prep_model"] == "qwen2.5:14b"
    assert "error" not in data


def test_get_models_fournisseur_indisponible_retourne_200_avec_erreur():
    """T10.3b — fournisseur lève exception → 200 avec models=[] et error non-null (AC4)."""
    with patch("api.routes.models.get_provider") as mock_factory:
        mock_factory.side_effect = Exception("Ollama non disponible")

        response = client.get("/models")

    assert response.status_code == 200
    data = response.json()
    assert data["models"] == []
    assert "error" in data
    assert data["error"] != ""
