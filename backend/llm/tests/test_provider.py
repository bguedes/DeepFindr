"""
Tests — LLM Provider factory + OllamaProvider (Story 3.1 — T7)
"""
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from llm.ollama import OllamaProvider
from llm.provider import get_provider


# ---------------------------------------------------------------------------
# T7.1 — Factory ollama
# ---------------------------------------------------------------------------

def test_get_provider_ollama():
    """T7.1 — get_provider('ollama') retourne une instance OllamaProvider."""
    with patch("config.settings") as mock_settings:
        mock_settings.ollama_host = "http://localhost:11434"
        mock_settings.live_model = "llama3.2:3b"
        mock_settings.prep_model = ""
        provider = get_provider("ollama")

    assert isinstance(provider, OllamaProvider)


def test_get_provider_inconnu_leve_value_error():
    """T7.2 — get_provider('anthropic') → ValueError."""
    with pytest.raises(ValueError, match="Fournisseur inconnu"):
        get_provider("anthropic")


def test_get_provider_lm_studio_retourne_instance():
    """get_provider('lm-studio') → LmStudioProvider (Story 3.4)."""
    from llm.lm_studio import LmStudioProvider
    with patch("config.settings") as mock_settings:
        mock_settings.lm_studio_host = "http://localhost:1234"
        mock_settings.live_model = "llama3.2:3b"
        mock_settings.prep_model = ""
        provider = get_provider("lm-studio")
    assert isinstance(provider, LmStudioProvider)


# ---------------------------------------------------------------------------
# T7.3 — is_available True
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ollama_is_available_true():
    """T7.3 — mock httpx GET → 200 → True."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:3b", "")

    mock_response = MagicMock()
    mock_response.status_code = 200

    with patch("llm.ollama.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        result = await provider.is_available()

    assert result is True


# ---------------------------------------------------------------------------
# T7.4 — is_available False si connexion refusée
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ollama_is_available_false_si_connexion_refusee():
    """T7.4 — exception réseau → False."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:3b", "")

    with patch("llm.ollama.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(side_effect=httpx.ConnectError("refused"))
        mock_client_cls.return_value = mock_client

        result = await provider.is_available()

    assert result is False


# ---------------------------------------------------------------------------
# T7.5 — list_available_models
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_ollama_list_models():
    """T7.5 — mock GET tags → liste modèles extraite correctement."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:3b", "")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "models": [{"name": "llama3.2:3b"}, {"name": "qwen2.5:7b"}]
    }
    mock_response.raise_for_status = MagicMock()

    with patch("llm.ollama.httpx.AsyncClient") as mock_client_cls:
        mock_client = AsyncMock()
        mock_client.__aenter__ = AsyncMock(return_value=mock_client)
        mock_client.__aexit__ = AsyncMock(return_value=False)
        mock_client.get = AsyncMock(return_value=mock_response)
        mock_client_cls.return_value = mock_client

        models = await provider.list_available_models()

    assert models == ["llama3.2:3b", "qwen2.5:7b"]
