"""
Source freshness checker — alerte visuelle sources > seuil configurable (FR-39)
Trigger : appelé au GET /sources (pas de scheduler en V1 — DÉCISION-1)
Implémentation complète : Story 2.4
"""
from datetime import datetime, timedelta, timezone


def is_source_stale(ingested_at: datetime, threshold_days: int = 90) -> bool:
    """
    Retourne True si la source n'a pas été réingérée depuis threshold_days jours.
    status = 'stale' déclenché dans SQLite → alimente le badge Dashboard (FR-39).
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=threshold_days)
    return ingested_at < cutoff
