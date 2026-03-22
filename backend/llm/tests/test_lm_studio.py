"""
Tests — LmStudioProvider (Story 3.4 — T10.2)
AC1 : liste modèles via /v1/models (OpenAI-compatible)
AC2 : is_available via /v1/models
"""
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from llm.lm_studio import LmStudioProvider


def test_get_model_prep_retourne_prep_model():
    """LmStudioProvider.get_model bascule identique à Ollama."""
    provider = LmStudioProvider("http://localhost:1234", "llama3.2:7b", "qwen2.5:14b")
    assert provider.get_model("prep") == "qwen2.5:14b"
    assert provider.get_model("live") == "llama3.2:7b"


def test_get_model_prep_fallback_live_si_prep_vide():
    """LmStudioProvider.get_model fallback si prep vide."""
    provider = LmStudioProvider("http://localhost:1234", "llama3.2:7b", "")
    assert provider.get_model("prep") == "llama3.2:7b"


@pytest.mark.asyncio
async def test_lm_studio_is_available_true():
    """T10.2a — mock httpx GET /v1/models → 200 → True (AC1)."""
    provider = LmStudioProvider("http://localhost:1234", "model", "")

    mock_response = MagicMock()
    mock_response.status_code = 200

    with patch("llm.lm_studio.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        result = await provider.is_available()

    assert result is True


@pytest.mark.asyncio
async def test_lm_studio_is_available_false_si_exception():
    """T10.2b — exception réseau → False."""
    provider = LmStudioProvider("http://localhost:1234", "model", "")

    with patch("llm.lm_studio.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(side_effect=httpx.ConnectError("refused"))
        mock_client_cls.return_value = mock_client

        result = await provider.is_available()

    assert result is False


@pytest.mark.asyncio
async def test_lm_studio_list_models():
    """T10.2c — mock GET /v1/models → liste model.id extraite (AC1)."""
    provider = LmStudioProvider("http://localhost:1234", "model", "")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "data": [
            {"id": "llama-3.2-7b", "object": "model"},
            {"id": "qwen2.5-14b", "object": "model"},
        ]
    }
    mock_response.raise_for_status = MagicMock()

    with patch("llm.lm_studio.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        models = await provider.list_available_models()

    assert models == ["llama-3.2-7b", "qwen2.5-14b"]
