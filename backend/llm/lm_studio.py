"""
LmStudioProvider — implémentation LLMProvider pour LM Studio (Story 3.4)
API OpenAI-compatible sur le port 1234.
"""
import json
from typing import AsyncIterator, Literal

import httpx
import structlog

from llm.provider import LLMProvider

logger = structlog.get_logger(__name__)


class LmStudioProvider(LLMProvider):
    """Fournisseur LLM local via LM Studio (port 1234) — API OpenAI-compatible."""

    def __init__(self, base_url: str, live_model: str, prep_model: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.live_model = live_model
        self.prep_model = prep_model

    def get_model(self, mode: Literal["live", "prep"]) -> str:
        """
        Bascule automatique 7B/14B :
        - mode "prep" + prep_model configuré → prep_model
        - sinon → live_model (bascule silencieuse)
        """
        if mode == "prep" and self.prep_model:
            return self.prep_model
        return self.live_model

    async def list_available_models(self) -> list[str]:
        """GET {base_url}/v1/models → liste model["id"] (API OpenAI-compatible)."""
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(f"{self.base_url}/v1/models")
            resp.raise_for_status()
            data = resp.json()
            return [m["id"] for m in data.get("data", [])]

    async def is_available(self) -> bool:
        """GET {base_url}/v1/models → True si 200 OK."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.base_url}/v1/models")
                return resp.status_code == 200
        except Exception:
            return False

    async def stream_generate(
        self, prompt: str, system_prompt: str = "", mode: str = "prep"
    ) -> AsyncIterator[str]:
        """
        POST {base_url}/v1/chat/completions avec stream=True.
        Format OpenAI messages : system + user.
        Yield tokens depuis delta.content.
        """
        model = self.get_model(mode)  # type: ignore[arg-type]
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})

        payload = {
            "model": model,
            "messages": messages,
            "stream": True,
            "temperature": 0.2,
            "max_tokens": 4096,
        }

        async with httpx.AsyncClient(timeout=300.0) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/v1/chat/completions",
                json=payload,
            ) as response:
                if response.status_code >= 400:
                    body = await response.aread()
                    logger.error("lm_studio_request_failed",
                                 status=response.status_code,
                                 model=model,
                                 body=body.decode(errors="replace")[:500])
                    response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    if not line.startswith("data: "):
                        continue
                    payload_str = line[6:].strip()
                    if payload_str == "[DONE]":
                        break
                    data = json.loads(payload_str)
                    choices = data.get("choices", [])
                    if not choices:
                        continue
                    delta = choices[0].get("delta", {})
                    token = delta.get("content", "")
                    if token:
                        yield token
