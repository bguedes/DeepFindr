"""
Déduplication basée sur hash contenu (FR-08, Story 2.1) + hash URL normalisée (Story 2.2)
+ hash repo GitHub normalisé (Story 2.3).
SHA256 du contenu binaire → vérifié dans SQLite avant ingestion.
SHA256 de l'URL normalisée → vérifié avant crawl.
SHA256 du repo GitHub normalisé → vérifié avant fetch PyGitHub.
"""
import hashlib
import re
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.source import Source


def compute_file_hash(file_path: str) -> str:
    """
    Calcule le SHA256 d'un fichier (lecture binaire).
    Reproductible : même fichier → même hash.
    """
    sha256 = hashlib.sha256()
    with Path(file_path).open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            sha256.update(chunk)
    return sha256.hexdigest()


def compute_url_hash(url: str) -> str:
    """
    Calcule le SHA256 d'une URL normalisée.
    Normalisation : schéme lowercase, host lowercase, path lowercase, sans fragment ni trailing slash.
    Reproductible : même URL (variantes casse/fragment) → même hash.

    Note : schéme inclus → http:// et https:// produisent des hash différents intentionnellement.
    """
    parsed = urlparse(url)
    normalized = (
        parsed.scheme.lower()
        + "://"
        + parsed.netloc.lower()
        + parsed.path.lower().rstrip("/")
    )
    return hashlib.sha256(normalized.encode()).hexdigest()


def compute_repo_hash(repo_url: str) -> str:
    """
    Calcule le SHA256 d'un repo GitHub normalisé.
    Normalisation : supprime scheme (https://), lowercase, supprime .git et trailing slash.
    Reproductible : https://github.com/Owner/Repo.git → github.com/owner/repo → même hash.
    """
    normalized = repo_url.strip().lower()
    normalized = re.sub(r'^https?://', '', normalized)
    normalized = normalized.rstrip('/')
    if normalized.endswith('.git'):
        normalized = normalized[:-4]
    return hashlib.sha256(normalized.encode()).hexdigest()


async def check_duplicate(hash_value: str, session: AsyncSession) -> Source | None:
    """
    Vérifie si une source avec ce hash existe déjà dans SQLite.
    Retourne la Source existante si trouvée, None sinon.
    """
    result = await session.execute(
        select(Source).where(Source.hash == hash_value)
    )
    return result.scalar_one_or_none()
