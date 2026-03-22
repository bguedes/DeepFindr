"""
Health check endpoint (FR-28)
GET /health → {"status": "ok", "service": "deepfindr-backend", "version": "0.1.0"}
Vérifié par Electron dans la séquence de démarrage (Story 1.3) et Docker healthcheck.
"""
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Service health check — used by Electron startup sequence and Docker healthcheck."""
    return HealthResponse(
        status="ok",
        service="deepfindr-backend",
        version="0.1.0",
    )
