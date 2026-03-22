"""
OllamaProvider — implémentation LLMProvider pour Ollama local (Story 3.1 + Story 3.4)
Bascule automatique 7B/14B selon mode (FR-21) : Story 3.4.
Utilise httpx.AsyncClient pour ne pas bloquer l'event loop.
"""
import json
from typing import AsyncIterator, Literal

import httpx
import structlog

from llm.provider import LLMProvider

logger = structlog.get_logger(__name__)


class OllamaProvider(LLMProvider):
    """Fournisseur LLM local via Ollama (port 11434)."""

    def __init__(self, base_url: str, live_model: str, prep_model: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.live_model = live_model
        self.prep_model = prep_model

    def get_model(self, mode: Literal["live", "prep"]) -> str:
        """
        Bascule automatique 7B/14B :
        - mode "prep" + prep_model configuré → prep_model (14B)
        - sinon → live_model (7B, bascule silencieuse)
        """
        if mode == "prep" and self.prep_model:
            return self.prep_model
        return self.live_model

    async def list_available_models(self) -> list[str]:
        """GET {base_url}/api/tags → liste model["name"]."""
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{self.base_url}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            return [m["name"] for m in data.get("models", [])]

    async def is_available(self) -> bool:
        """GET {base_url}/api/tags → True si 200 OK."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                return resp.status_code == 200
        except Exception:
            return False

    async def stream_generate(
        self, prompt: str, system_prompt: str = "", mode: str = "prep"
    ) -> AsyncIterator[str]:
        """
        POST {base_url}/api/generate avec stream=True.
        Yield token par token depuis response["response"].
        Utilise get_model(mode) pour la bascule 7B/14B.
        """
        model = self.get_model(mode)  # type: ignore[arg-type]
        payload: dict = {
            "model": model,
            "prompt": prompt,
            "stream": True,
            "options": {"num_predict": 4096},
        }
        if system_prompt:
            payload["system"] = system_prompt

        async with httpx.AsyncClient(timeout=300.0) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/api/generate",
                json=payload,
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    data = json.loads(line)
                    token = data.get("response", "")
                    if token:
                        yield token
                    if data.get("done", False):
                        break
