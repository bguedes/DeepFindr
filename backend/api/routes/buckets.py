"""
Buckets router — CRUD buckets thématiques (Story 7.1)
Endpoints : GET /buckets, POST /buckets, PATCH /buckets/{id}, DELETE /buckets/{id}
"""
from datetime import datetime, timezone
from uuid import uuid4

import structlog
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_session
from models.bucket import Bucket
from models.schemas import BucketCreateRequest, BucketResponse, BucketUpdateRequest

router = APIRouter(prefix="/buckets", tags=["buckets"])
logger = structlog.get_logger(__name__)


@router.get("", response_model=list[BucketResponse])
async def list_buckets(
    session: AsyncSession = Depends(get_session),
) -> list[BucketResponse]:
    """Liste tous les buckets triés par nom ASC (AC1)."""
    result = await session.execute(select(Bucket).order_by(Bucket.name))
    buckets = result.scalars().all()
    return [BucketResponse.model_validate(b) for b in buckets]


@router.post("", response_model=BucketResponse, status_code=201)
async def create_bucket(
    req: BucketCreateRequest,
    session: AsyncSession = Depends(get_session),
) -> BucketResponse:
    """Crée un nouveau bucket (AC2, AC5, AC6)."""
    bucket = Bucket(id=str(uuid4()), name=req.name, created_at=datetime.now(timezone.utc))
    session.add(bucket)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(
            status_code=409,
            detail={"error": "duplicate_name", "message": f"Un bucket nommé '{req.name}' existe déjà"},
        )
    logger.info("bucket_created", bucket_id=bucket.id, name=bucket.name)
    return BucketResponse.model_validate(bucket)


@router.patch("/{bucket_id}", response_model=BucketResponse)
async def rename_bucket(
    bucket_id: str,
    req: BucketUpdateRequest,
    session: AsyncSession = Depends(get_session),
) -> BucketResponse:
    """Renomme un bucket existant (AC3, AC5, AC6)."""
    bucket = await session.get(Bucket, bucket_id)
    if bucket is None:
        raise HTTPException(status_code=404, detail={"error": "not_found", "message": f"Bucket '{bucket_id}' introuvable"})

    bucket.name = req.name
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(
            status_code=409,
            detail={"error": "duplicate_name", "message": f"Un bucket nommé '{req.name}' existe déjà"},
        )
    logger.info("bucket_renamed", bucket_id=bucket_id, new_name=req.name)
    return BucketResponse.model_validate(bucket)


@router.delete("/{bucket_id}", status_code=204)
async def delete_bucket(
    bucket_id: str,
    session: AsyncSession = Depends(get_session),
) -> None:
    """Supprime un bucket (AC4). Retourne 204 No Content."""
    bucket = await session.get(Bucket, bucket_id)
    if bucket is None:
        raise HTTPException(status_code=404, detail={"error": "not_found", "message": f"Bucket '{bucket_id}' introuvable"})

    await session.delete(bucket)
    await session.commit()
    logger.info("bucket_deleted", bucket_id=bucket_id)
