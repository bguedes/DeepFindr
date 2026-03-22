"""
Tests — OllamaProvider bascule 7B/14B (Story 3.4 — T10.1)
AC3 : mode prep + prep_model → prep_model
AC4 : mode prep + prep_model vide → live_model (bascule silencieuse)
"""
import pytest

from llm.ollama import OllamaProvider


def test_get_model_prep_retourne_prep_model_si_configure():
    """T10.1a — prep_model configuré → get_model('prep') retourne prep_model (AC3)."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:7b", "qwen2.5:14b")
    assert provider.get_model("prep") == "qwen2.5:14b"


def test_get_model_prep_fallback_live_si_prep_vide():
    """T10.1b — prep_model vide → get_model('prep') retourne live_model (AC4, bascule silencieuse)."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:7b", "")
    assert provider.get_model("prep") == "llama3.2:7b"


def test_get_model_live_retourne_toujours_live_model():
    """T10.1c — mode 'live' → toujours live_model, même si prep_model configuré."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:7b", "qwen2.5:14b")
    assert provider.get_model("live") == "llama3.2:7b"


def test_get_model_prep_sans_prep_model_arg():
    """T10.1d — OllamaProvider sans prep_model (défaut '') → fallback live."""
    provider = OllamaProvider("http://localhost:11434", "llama3.2:7b")
    assert provider.get_model("prep") == "llama3.2:7b"
