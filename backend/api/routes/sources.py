"""
Sources router — ingestion, listing, suppression (FR-01–08, FR-37–40)
Implémentation complète : Stories 2.1 (fichiers), 2.2 (URLs), 2.3 (GitHub),
                           2.4 (dashboard), 2.5 (suppression + réingestion)
"""
import asyncio
import os
import shutil
import tempfile
from pathlib import Path

import structlog
from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from ingestion.docling_parser import UnsupportedFormatError
from ingestion.pipeline import embed_dense, execute_url_ingest, ingest_file, ingest_github, ingest_url, ingest_youtube, prepare_url_source
from models.bucket import Bucket
from models.schemas import (
    GitHubIngestRequest,
    GitHubIngestResponse,
    IngestResponse,
    YouTubeIngestRequest,
    YouTubeIngestResponse,
    ReingestResponse,
    SourceResponse,
    TestQueryRequest,
    TestQueryResponse,
    TestQueryResult,
    UrlIngestRequest,
    UrlIngestResponse,
)
from models.source import Source
from rag.qdrant_client import qdrant_manager

router = APIRouter(prefix="/sources", tags=["sources"])
logger = structlog.get_logger(__name__)

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".md"}


@router.post("", response_model=IngestResponse, status_code=201)
async def ingest_source(
    file: UploadFile,
    bucket_id: str | None = Form(None),
    session: AsyncSession = Depends(get_session),
) -> IngestResponse:
    """
    Ingère un fichier local (PDF, DOCX, PPTX, MD) via Docling.
    Retourne métadonnées + score qualité + tags suggérés.
    """
    filename = file.filename or "unknown"
    ext = Path(filename).suffix.lower()

    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "unsupported_format",
                "message": f"Format non supporté : {ext}. Formats acceptés : PDF, DOCX, PPTX, MD",
            },
        )

    # Sauvegarder le fichier dans un répertoire temporaire (mkstemp — atomique, pas de TOCTOU)
    os.makedirs("data/uploads", exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(suffix=ext, dir="data/uploads")

    try:
        with os.fdopen(fd, "wb") as tmp:
            shutil.copyfileobj(file.file, tmp)

        result = await ingest_file(tmp_path, tags=[], bucket_id=bucket_id or None)

        return IngestResponse(
            source_id=result["source_id"],
            name=filename,
            type=result["type"],
            chunks_count=result["chunks_count"],
            quality_score=result["quality_score"],
            ingested_at=result["ingested_at"],
            suggested_tags=result.get("suggested_tags", []),
            already_exists=result.get("already_exists", False),
            bucket_id=result.get("bucket_id"),
        )

    except UnsupportedFormatError as e:
        raise HTTPException(
            status_code=422,
            detail={"error": "unsupported_format", "message": str(e)},
        ) from e
    except RuntimeError as e:
        logger.error("ingest_source_failed", filename=filename, error=str(e))
        raise HTTPException(
            status_code=500,
            detail={"error": "docling_parse_failed", "message": f"Échec du parsing : {e}"},
        ) from e
    finally:
        # Nettoyer le fichier temporaire
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@router.get("", response_model=list[SourceResponse])
async def list_sources(
    session: AsyncSession = Depends(get_session),
) -> list[SourceResponse]:
    """
    Liste toutes les sources indexées, triées par date d'ingestion décroissante.
    Enrichit chaque source avec bucket_name (batch query — pas N+1).
    """
    result = await session.execute(
        select(Source).order_by(Source.ingested_at.desc())
    )
    sources = result.scalars().all()

    # Charger les noms de buckets en batch (évite N+1)
    bucket_ids = {s.bucket_id for s in sources if s.bucket_id}
    bucket_name_map: dict[str, str] = {}
    if bucket_ids:
        buckets_result = await session.execute(
            select(Bucket).where(Bucket.id.in_(bucket_ids))
        )
        for b in buckets_result.scalars().all():
            bucket_name_map[b.id] = b.name

    responses = []
    for s in sources:
        r = SourceResponse(
            id=s.id,
            name=s.name,
            type=s.type,
            url=s.url,
            ingested_at=s.ingested_at,
            chunks_count=s.chunks_count,
            quality_score=s.quality_score,
            tags=s.tags or [],
            status=s.status,
            bucket_id=s.bucket_id,
            bucket_name=bucket_name_map.get(s.bucket_id) if s.bucket_id else None,
            pages_crawled=s.pages_crawled,
            pages_detected=s.pages_detected,
            failed_pages=s.failed_pages or 0,
            crawl_duration_s=s.crawl_duration_s or 0,
            sections=s.sections,
        )
        responses.append(r)
    return responses


@router.post("/url", response_model=UrlIngestResponse, status_code=202)
async def ingest_source_url(
    body: UrlIngestRequest,
) -> UrlIngestResponse:
    """
    Démarre l'ingestion d'une URL en arrière-plan (background task).
    Retourne immédiatement avec source_id et status='crawling'.
    Le crawl + embedding tourne en arrière-plan — polluer GET /sources pour suivre l'avancement.
    depth=1 : page racine + liens directs (max 100 URLs).
    depth=2 : crawl récursif (max 3000 URLs — adapté à un site entier comme OCI docs).
    """
    try:
        result = await prepare_url_source(body.url, body.tags, body.bucket_id)

        if not result["already_exists"]:
            now = result.pop("_now")
            # Fire and forget — crawl runs in background, source status updated in DB
            asyncio.create_task(
                execute_url_ingest(
                    result["source_id"], body.url, body.depth, body.tags, body.bucket_id, now
                )
            )
        else:
            result.pop("_now", None)

        return UrlIngestResponse(
            source_id=result["source_id"],
            name=result["name"],
            type=result["type"],
            chunks_count=result["chunks_count"],
            pages_crawled=result["pages_crawled"],
            pages_detected=result["pages_detected"],
            quality_score=result["quality_score"],
            ingested_at=result["ingested_at"],
            suggested_tags=result.get("suggested_tags", []),
            already_exists=result.get("already_exists", False),
            test_query=result.get("test_query", ""),
            bucket_id=result.get("bucket_id"),
        )

    except ValueError as e:
        raise HTTPException(
            status_code=422,
            detail={"error": "invalid_url", "message": str(e)},
        ) from e


@router.post("/github", response_model=GitHubIngestResponse, status_code=201)
async def ingest_source_github(
    body: GitHubIngestRequest,
) -> GitHubIngestResponse:
    """
    Ingère un repo GitHub public via PyGitHub.
    Indexe les fichiers .md, .py, .js, .ts, .java, .go, .rs, .cpp, .c, .sh, .yml, .yaml, .json, .toml
    et les fichiers README. Exclut les fichiers > 1 Mo.
    """
    try:
        result = await ingest_github(body.repo_url, tags=body.tags, bucket_id=body.bucket_id)

        return GitHubIngestResponse(
            source_id=result["source_id"],
            name=result["name"],
            type=result["type"],
            files_indexed=result["files_indexed"],
            chunks_count=result["chunks_count"],
            quality_score=result["quality_score"],
            ingested_at=result["ingested_at"],
            suggested_tags=result.get("suggested_tags", []),
            already_exists=result.get("already_exists", False),
            bucket_id=result.get("bucket_id"),
        )

    except ValueError as e:
        raise HTTPException(
            status_code=422,
            detail={"error": "invalid_repo_url", "message": str(e)},
        ) from e
    except PermissionError as e:
        raise HTTPException(
            status_code=422,
            detail={"error": "repo_private", "message": str(e)},
        ) from e
    except RuntimeError as e:
        logger.error("ingest_github_failed", repo_url=body.repo_url, error=str(e))
        raise HTTPException(
            status_code=500,
            detail={"error": "github_fetch_failed", "message": f"Échec de l'ingestion GitHub : {e}"},
        ) from e


@router.post("/youtube", response_model=YouTubeIngestResponse, status_code=201)
async def ingest_source_youtube(
    body: YouTubeIngestRequest,
) -> YouTubeIngestResponse:
    """
    Ingère une vidéo YouTube via son transcript (sous-titres automatiques ou manuels).
    Aucune clé API requise. Échoue si la vidéo est privée ou sans sous-titres disponibles.
    """
    try:
        result = await ingest_youtube(body.url, body.tags, body.bucket_id)
    except ValueError as e:
        raise HTTPException(
            status_code=422,
            detail={"error": "youtube_invalid", "message": str(e)},
        ) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=500,
            detail={"error": "youtube_ingest_failed", "message": str(e)},
        ) from e

    return YouTubeIngestResponse(
        source_id=result["source_id"],
        name=result["name"],
        type=result["type"],
        chunks_count=result["chunks_count"],
        quality_score=result.get("quality_score") or 0.0,
        ingested_at=result["ingested_at"],
        suggested_tags=result.get("suggested_tags", []),
        already_exists=result.get("already_exists", False),
        bucket_id=result.get("bucket_id"),
    )


# Story 2.4 — Dashboard test-query
@router.post("/{source_id}/test-query", response_model=TestQueryResponse, status_code=200)
async def test_query_source(
    source_id: str,
    body: TestQueryRequest,
    session: AsyncSession = Depends(get_session),
) -> TestQueryResponse:
    """
    Lance une requête de test sur une source indexée.
    Embedding dense de la question → recherche Qdrant filtrée sur source_id → top 3 chunks.
    Valide que la source est correctement indexée.
    """
    source = await session.get(Source, source_id)
    if not source:
        raise HTTPException(
            status_code=404,
            detail={"error": "source_not_found", "message": f"Source introuvable : {source_id}"},
        )

    try:
        question_vector = await embed_dense(body.question)
        hits = await qdrant_manager.search_by_source(
            source_id=source_id,
            query_vector=question_vector,
            limit=3,
        )
        results = [
            TestQueryResult(
                text=(
                    r["payload"].get("title")
                    or r["payload"].get("page_title")
                    or r["payload"].get("file_path")
                    or ""
                ),
                score=round(float(r["score"]), 3),
                file_path=r["payload"].get("file_path"),
            )
            for r in hits
        ]
        return TestQueryResponse(results=results, source_name=source.name)
    except Exception as e:
        logger.error("test_query_failed", source_id=source_id, error=str(e))
        raise HTTPException(
            status_code=500,
            detail={"error": "search_failed", "message": str(e)},
        ) from e


# Story 2.5 — Suppression
@router.delete("/{source_id}", status_code=204)
async def delete_source(
    source_id: str,
    session: AsyncSession = Depends(get_session),
) -> None:
    """
    Supprime une source et tous ses chunks Qdrant associés.
    1. Vérifie existence SQLite → 404 si absent
    2. Supprime les chunks dans Qdrant (delete_by_source)
    3. Supprime l'enregistrement SQLite → 204 No Content
    """
    source = await session.get(Source, source_id)
    if not source:
        raise HTTPException(
            status_code=404,
            detail={"error": "source_not_found", "message": f"Source introuvable : {source_id}"},
        )

    await qdrant_manager.delete_by_source(source_id)
    await session.delete(source)
    await session.commit()
    logger.info("source_deleted", source_id=source_id)


# Story 2.5 — Réingestion
@router.post("/{source_id}/reingest", response_model=ReingestResponse, status_code=202)
async def reingest_source(
    source_id: str,
    session: AsyncSession = Depends(get_session),
) -> ReingestResponse:
    """
    Réingère une source URL ou GitHub existante.
    URL  : supprime Qdrant+SQLite, démarre re-crawl en arrière-plan (202 immédiat).
    GitHub : idem mais synchrone (petits repos, pas de risque timeout).
    1. Vérifie existence → 404 si absent
    2. Types fichier (pdf/docx/pptx/md) → 422 file_reingest_not_supported
    3. Supprime anciens chunks Qdrant + enregistrement SQLite
    4. Réingère depuis l'URL stockée → nouveau source_id
    """
    from config import settings
    from datetime import UTC, datetime

    source = await session.get(Source, source_id)
    if not source:
        raise HTTPException(
            status_code=404,
            detail={"error": "source_not_found", "message": f"Source introuvable : {source_id}"},
        )

    if source.type in {"pdf", "docx", "pptx", "md"}:
        raise HTTPException(
            status_code=422,
            detail={
                "error": "file_reingest_not_supported",
                "message": "Les fichiers doivent être réingérés via upload — le fichier original n'est plus stocké côté serveur.",
            },
        )

    # Sauvegarder avant modification
    url = source.url
    tags = source.tags or []
    source_type = source.type
    bucket_id = source.bucket_id

    if source_type == "url":
        # Checkpoint/resume : conserver les chunks Qdrant + source SQLite existants.
        # On remet le status à "crawling" et on relance le crawl avec resume=True.
        # Le crawler sautera les URLs déjà indexées dans Qdrant.
        source.status = "crawling"
        now = datetime.now(UTC)
        source.ingested_at = now
        await session.commit()

        asyncio.create_task(
            execute_url_ingest(
                source_id, url, settings.crawl_max_depth, tags, bucket_id, now,
                resume=True,
            )
        )
        logger.info("reingest_url_resume_started", source_id=source_id)

        return ReingestResponse(
            source_id=source_id,
            name=source.name,
            type="url",
            chunks_count=source.chunks_count,
            quality_score=source.quality_score or 0.0,
            ingested_at=now.isoformat(),
            chunks_updated=0,
            chunks_unchanged=source.chunks_count,
            already_up_to_date=False,
        )

    else:  # github — small repos, delete + re-ingest synchrone
        await qdrant_manager.delete_by_source(source_id)
        await session.delete(source)
        await session.commit()
        try:
            result = await ingest_github(url, tags=tags, bucket_id=bucket_id)
            logger.info("source_reingested", old_source_id=source_id, new_source_id=result["source_id"])
            return ReingestResponse(
                source_id=result["source_id"],
                name=result["name"],
                type=result["type"],
                chunks_count=result["chunks_count"],
                quality_score=result["quality_score"],
                ingested_at=result["ingested_at"],
                chunks_updated=result["chunks_count"],
                chunks_unchanged=0,
                already_up_to_date=result.get("already_exists", False),
            )
        except (ValueError, RuntimeError) as e:
            logger.error("reingest_github_failed", source_id=source_id, error=str(e))
            raise HTTPException(
                status_code=500,
                detail={"error": "reingest_failed", "message": str(e)},
            ) from e
