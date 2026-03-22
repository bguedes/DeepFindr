"""
LLM Provider abstraction — interface + factory (NFR-M2)
Permet d'ajouter un nouveau fournisseur sans modifier le code RAG.
Implémentations : Ollama (Story 3.1) + LM Studio (Story 3.4)
Bascule automatique 7B/14B selon mode (FR-21) : Story 3.4
Auto-détection du provider disponible : LM Studio prioritaire sur Ollama.
"""
from abc import ABC, abstractmethod
from typing import AsyncGenerator, AsyncIterator, Literal

import structlog

logger = structlog.get_logger(__name__)


class LLMProvider(ABC):
    """Interface commune pour les fournisseurs LLM locaux."""

    @abstractmethod
    def get_model(self, mode: Literal["live", "prep"]) -> str:
        """
        Retourne le modèle approprié selon le mode.
        live → 7B (rapide, pour fenêtre flottante)
        prep → 14B (précis, pour Chat principal)
        Bascule silencieuse sur 7B si 14B non installé.
        """

    @abstractmethod
    async def list_available_models(self) -> list[str]:
        """Retourne les modèles installés localement (FR-20)."""

    @abstractmethod
    async def is_available(self) -> bool:
        """Vérifie la disponibilité du fournisseur (FR-22, FR-23)."""

    @abstractmethod
    async def stream_generate(
        self, prompt: str, system_prompt: str = "", mode: str = "prep"
    ) -> AsyncGenerator[str, None]:
        """
        Génère une réponse en streaming token par token.
        mode : 'live' (7B) ou 'prep' (14B) — bascule via get_model(mode)
        IMPORTANT : les implémentations DOIVENT être des async generator functions (contenant yield).
        Le code appelant (query_engine.py) invoque stream_generate() SANS await et itère
        directement le générateur retourné — une async function retournant un AsyncIterator
        briserait ce contrat avec AttributeError sur __aiter__.
        """


def get_provider(provider_name: str) -> LLMProvider:
    """
    Factory — retourne l'implémentation correcte selon le fournisseur.
    """
    if provider_name == "ollama":
        from config import settings
        from llm.ollama import OllamaProvider
        return OllamaProvider(settings.ollama_host, settings.live_model, settings.prep_model)
    if provider_name == "lm-studio":
        from config import settings
        from llm.lm_studio import LmStudioProvider
        return LmStudioProvider(settings.lm_studio_host, settings.live_model, settings.prep_model)
    raise ValueError(f"Fournisseur inconnu : {provider_name}")


async def _resolve_models(provider: LLMProvider, live: str, prep: str) -> tuple[str, str]:
    """
    Si live_model est vide, auto-sélectionne le meilleur modèle disponible.
    Retourne (live_model, prep_model).
    """
    if live:
        return live, prep

    from llm.model_ranking import pick_best_model
    models = await provider.list_available_models()
    best = pick_best_model(models)
    if best:
        logger.info("llm_model_auto_selected", model=best)
    return best, prep or best


async def auto_detect_provider() -> LLMProvider:
    """
    Auto-détecte le provider LLM disponible.
    Priorité : LM Studio > Ollama.
    Auto-sélectionne le meilleur modèle si non configuré.
    Retourne le premier provider disponible.
    Lève RuntimeError si aucun provider n'est accessible.
    """
    from config import settings

    # LM Studio prioritaire
    from llm.lm_studio import LmStudioProvider
    lm = LmStudioProvider(settings.lm_studio_host, settings.live_model, settings.prep_model)
    if await lm.is_available():
        live, prep = await _resolve_models(lm, settings.live_model, settings.prep_model)
        lm.live_model = live
        lm.prep_model = prep
        logger.info("llm_provider_detected", provider="lm-studio", model=live, host=settings.lm_studio_host)
        return lm

    # Fallback Ollama
    from llm.ollama import OllamaProvider
    ollama = OllamaProvider(settings.ollama_host, settings.live_model, settings.prep_model)
    if await ollama.is_available():
        live, prep = await _resolve_models(ollama, settings.live_model, settings.prep_model)
        ollama.live_model = live
        ollama.prep_model = prep
        logger.info("llm_provider_detected", provider="ollama", model=live, host=settings.ollama_host)
        return ollama

    raise RuntimeError(
        "Aucun provider LLM disponible. "
        f"LM Studio ({settings.lm_studio_host}) et Ollama ({settings.ollama_host}) sont inaccessibles."
    )
