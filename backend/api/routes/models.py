"""
GET /models — liste les modèles LLM disponibles localement (Story 3.4, FR-20)
Retourne toujours 200 : models=[] + error si fournisseur indisponible.
"""
from fastapi import APIRouter

import structlog

from config import settings
from llm.provider import get_provider, auto_detect_provider
from llm.model_ranking import pick_best_model

router = APIRouter(prefix="/models", tags=["models"])
logger = structlog.get_logger(__name__)


@router.get("")
async def list_models(provider: str | None = None) -> dict:
    """
    Liste les modèles installés localement via le fournisseur spécifié (ou auto-détecté).
    Répond toujours 200 — error non-null si fournisseur indisponible.
    Le paramètre `provider` permet de lister les modèles d'un fournisseur non encore sauvegardé.
    """
    try:
        if provider:
            prov = get_provider(provider)
            effective_provider = provider
        else:
            prov = await auto_detect_provider()
            effective_provider = "lm-studio" if "LmStudio" in type(prov).__name__ else "ollama"
        models = await prov.list_available_models()
        return {
            "provider": effective_provider,
            "models": models,
            "best_model": pick_best_model(models),
        }
    except Exception as e:
        logger.warning("models_list_failed", error=str(e))
        return {
            "provider": provider or "auto",
            "models": [],
            "best_model": "",
            "error": str(e),
        }
