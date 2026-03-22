"""
Pydantic schemas — API request/response models
Règle : snake_case dans les réponses Pydantic (conversion → camelCase dans apiClient.ts)
Implémenté dans Stories 2.1+ (SourceResponse) et 3.1+ (QueryResponse, ChunkResult)
"""
from datetime import datetime

from typing import Literal

from pydantic import BaseModel, Field


class SourceResponse(BaseModel):
    model_config = {"from_attributes": True}

    id: str
    name: str
    type: str
    url: str | None = None
    ingested_at: datetime | None = None
    chunks_count: int = 0
    quality_score: float | None = None
    tags: list[str] = []
    status: str = "pending"
    bucket_id: str | None = None    # Story 7.2
    bucket_name: str | None = None  # Story 7.2 — enrichi côté API (non ORM)
    pages_crawled: int = 0          # URL crawl progress
    pages_detected: int = 0         # Total URLs found during crawl
    failed_pages: int = 0           # Pages that failed to load/parse
    crawl_duration_s: int = 0       # Crawl duration in seconds
    sections: list[dict] | None = None  # [{section, count}] top URL path groups


class IngestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    chunks_count: int
    quality_score: float
    ingested_at: datetime
    suggested_tags: list[str] = []
    already_exists: bool = False
    bucket_id: str | None = None    # Story 7.2


class UrlIngestRequest(BaseModel):
    url: str
    depth: int = Field(default=1, ge=1, le=2)
    tags: list[str] = []
    bucket_id: str | None = None    # Story 7.2


class UrlIngestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    chunks_count: int
    pages_crawled: int
    pages_detected: int
    quality_score: float
    ingested_at: datetime
    suggested_tags: list[str] = []
    already_exists: bool = False
    test_query: str = ""
    bucket_id: str | None = None    # Story 7.2


class GitHubIngestRequest(BaseModel):
    repo_url: str
    tags: list[str] = []
    bucket_id: str | None = None    # Story 7.2


class GitHubIngestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    files_indexed: int
    chunks_count: int
    quality_score: float
    ingested_at: datetime
    suggested_tags: list[str] = []
    already_exists: bool = False
    bucket_id: str | None = None    # Story 7.2


# Story 2.4 — Dashboard test-query
class TestQueryRequest(BaseModel):
    question: str = Field(min_length=1)


class TestQueryResult(BaseModel):
    text: str
    score: float
    file_path: str | None = None


class TestQueryResponse(BaseModel):
    results: list[TestQueryResult]
    source_name: str


class YouTubeIngestRequest(BaseModel):
    url: str
    tags: list[str] = []
    bucket_id: str | None = None


class YouTubeIngestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    chunks_count: int
    quality_score: float
    ingested_at: datetime
    suggested_tags: list[str] = []
    already_exists: bool = False
    bucket_id: str | None = None


# Story 2.5 — Réingestion
class ReingestResponse(BaseModel):
    source_id: str
    name: str
    type: str
    chunks_count: int
    quality_score: float
    ingested_at: datetime
    chunks_updated: int    # MVP: = chunks_count (full delete + reinsert)
    chunks_unchanged: int  # MVP: always 0
    already_up_to_date: bool = False


# Story 3.1+
class QueryRequest(BaseModel):
    question: str = Field(min_length=1)
    client_profile: str = ""
    filters: dict = {}
    mode: Literal["live", "prep"] = "live"
    bucket_ids: list[str] = []  # Story 7.3 — filtre par bucket(s)
    model: str = ""             # Modèle LLM sélectionné dans l'UI (vide = auto-detect)


class QueryResponse(BaseModel):
    text: str
    sources: list[dict]
    rag_sourced: bool
    confidence_score: float


# Story 5.1 — MCP Server /search endpoint
class SearchRequest(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=5, ge=1, le=20)
    filters: dict = {}
    bucket_ids: list[str] = []  # Story 7.3 — filtre par bucket(s)


class ChunkResult(BaseModel):
    text: str
    score: float
    source_id: str
    source_name: str
    source_type: str
    ingested_at: str | None = None


# Story 7.1 — Bucket CRUD
class BucketResponse(BaseModel):
    model_config = {"from_attributes": True}

    id: str
    name: str
    created_at: datetime


class BucketCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)


class BucketUpdateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
