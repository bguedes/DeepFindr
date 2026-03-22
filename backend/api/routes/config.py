"""
Config router — lecture/écriture configuration backend (FR-34–35)
Implémentation complète : Story 1.5
"""
from fastapi import APIRouter

router = APIRouter(prefix="/config", tags=["config"])

# Routes implémentées dans Story 1.5
# GET /config → ConfigResponse
# PUT /config → ConfigResponse
