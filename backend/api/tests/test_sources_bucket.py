"""
Tests — Story 7.2 : bucket_id sur les sources (GET/POST /sources avec bucket_id)
Pattern : TestClient module-level sans context manager (pas de lifespan = pas de Qdrant requis).
Vérifie AC1-AC4 (bucket_id stocké et retourné) et AC6 (migration sans régression).
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

# Patch lifespan dependencies AVANT import de l'app
with patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock):
    with patch("ingestion.pipeline._get_sparse_model"):
        from api.main import app
        from db import get_session
        from models.source import Base

# TestClient module-level (sans lifespan — pas de connexion Qdrant nécessaire)
client = TestClient(app, raise_server_exceptions=True)

# ---------------------------------------------------------------------------
# Base SQLite in-memory pour les tests
# ---------------------------------------------------------------------------

_engine = create_async_engine(
    "sqlite+aiosqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
_SessionLocal = async_sessionmaker(_engine, expire_on_commit=False, class_=AsyncSession)


async def _override_get_session():
    async with _SessionLocal() as session:
        yield session


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
async def setup_db():
    """Crée les tables avant chaque test, les supprime après."""
    app.dependency_overrides[get_session] = _override_get_session
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_bucket(name: str = "Python") -> str:
    """Crée un bucket et retourne son id."""
    resp = client.post("/buckets", json={"name": name})
    assert resp.status_code == 201
    return resp.json()["id"]


def _mock_ingest_file(bucket_id=None):
    """Mock complet pour ingest_file — retourne un dict source valide."""
    from datetime import datetime, UTC
    import uuid
    return {
        "source_id": str(uuid.uuid4()),
        "name": "test.pdf",
        "type": "pdf",
        "chunks_count": 5,
        "quality_score": 8.5,
        "ingested_at": datetime.now(UTC),
        "suggested_tags": ["Python"],
        "already_exists": False,
        "bucket_id": bucket_id,
    }


# ---------------------------------------------------------------------------
# T5.1 — GET /sources retourne bucket_id et bucket_name quand assigné
# ---------------------------------------------------------------------------

def test_sources_list_avec_bucket():
    """T5.1 — GET /sources enrichit bucket_name depuis le bucket assigné."""
    bucket_id = _make_bucket("Python")

    # Insérer une source directement en SQLite avec bucket_id
    from models.source import Source
    import uuid
    from datetime import datetime, UTC

    async def _insert():
        async with _SessionLocal() as session:
            s = Source(
                id=str(uuid.uuid4()),
                name="test.pdf",
                type="pdf",
                ingested_at=datetime.now(UTC),
                chunks_count=3,
                quality_score=8.0,
                tags=[],
                hash="abc123",
                status="ready",
                bucket_id=bucket_id,
            )
            session.add(s)
            await session.commit()

    import asyncio
    asyncio.run(_insert())

    resp = client.get("/sources")
    assert resp.status_code == 200
    sources = resp.json()
    assert len(sources) == 1
    assert sources[0]["bucket_id"] == bucket_id
    assert sources[0]["bucket_name"] == "Python"


# ---------------------------------------------------------------------------
# T5.2 — GET /sources — source sans bucket → bucket_id null, bucket_name null
# ---------------------------------------------------------------------------

def test_sources_list_sans_bucket():
    """T5.2 — Source sans bucket → bucket_id=null, bucket_name=null."""
    from models.source import Source
    import uuid
    from datetime import datetime, UTC

    async def _insert():
        async with _SessionLocal() as session:
            s = Source(
                id=str(uuid.uuid4()),
                name="test2.pdf",
                type="pdf",
                ingested_at=datetime.now(UTC),
                chunks_count=2,
                quality_score=7.0,
                tags=[],
                hash="def456",
                status="ready",
                bucket_id=None,
            )
            session.add(s)
            await session.commit()

    import asyncio
    asyncio.run(_insert())

    resp = client.get("/sources")
    assert resp.status_code == 200
    sources = resp.json()
    assert len(sources) == 1
    assert sources[0]["bucket_id"] is None
    assert sources[0]["bucket_name"] is None


# ---------------------------------------------------------------------------
# T5.3 — POST /sources (fichier) avec bucket_id → stocké et retourné
# ---------------------------------------------------------------------------

def test_ingest_file_avec_bucket_id():
    """T5.3 — POST /sources avec bucket_id → bucket_id retourné dans la réponse."""
    bucket_id = _make_bucket("OCI")

    with patch("api.routes.sources.ingest_file", new_callable=AsyncMock) as mock_ingest:
        mock_ingest.return_value = _mock_ingest_file(bucket_id=bucket_id)

        import io
        resp = client.post(
            "/sources",
            files={"file": ("test.pdf", io.BytesIO(b"%PDF-1.4 fake"), "application/pdf")},
            data={"bucket_id": bucket_id},
        )

    assert resp.status_code == 201
    data = resp.json()
    assert data["bucket_id"] == bucket_id
    # Vérifier que ingest_file a bien reçu bucket_id
    mock_ingest.assert_called_once()
    call_kwargs = mock_ingest.call_args
    assert call_kwargs.kwargs.get("bucket_id") == bucket_id or (
        len(call_kwargs.args) >= 3 and call_kwargs.args[2] == bucket_id
    )


# ---------------------------------------------------------------------------
# T5.4 — POST /sources (fichier) sans bucket_id → bucket_id null OK
# ---------------------------------------------------------------------------

def test_ingest_file_sans_bucket_id():
    """T5.4 — POST /sources sans bucket_id → bucket_id null, pas d'erreur (AC4)."""
    with patch("api.routes.sources.ingest_file", new_callable=AsyncMock) as mock_ingest:
        mock_ingest.return_value = _mock_ingest_file(bucket_id=None)

        import io
        resp = client.post(
            "/sources",
            files={"file": ("test.pdf", io.BytesIO(b"%PDF-1.4 fake"), "application/pdf")},
        )

    assert resp.status_code == 201
    data = resp.json()
    assert data["bucket_id"] is None
    mock_ingest.assert_called_once()
    call_kwargs = mock_ingest.call_args
    # bucket_id doit être None (pas de valeur fournie)
    bucket_id_passed = call_kwargs.kwargs.get("bucket_id")
    assert bucket_id_passed is None


# ---------------------------------------------------------------------------
# T5.5 — POST /sources/url avec bucket_id → stocké et retourné
# ---------------------------------------------------------------------------

def test_ingest_url_avec_bucket_id():
    """T5.5 — POST /sources/url avec bucket_id → retourné dans la réponse."""
    bucket_id = _make_bucket("Architecture")

    from datetime import datetime, UTC
    import uuid
    mock_result = {
        "source_id": str(uuid.uuid4()),
        "name": "docs.python.org",
        "type": "url",
        "chunks_count": 10,
        "pages_crawled": 3,
        "pages_detected": 3,
        "quality_score": 7.5,
        "ingested_at": datetime.now(UTC),
        "suggested_tags": ["Python"],
        "already_exists": False,
        "test_query": "What is Python?",
        "bucket_id": bucket_id,
    }

    with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
        mock_ingest.return_value = mock_result

        resp = client.post("/sources/url", json={
            "url": "https://docs.python.org",
            "depth": 1,
            "bucket_id": bucket_id,
        })

    assert resp.status_code == 201
    data = resp.json()
    assert data["bucket_id"] == bucket_id
    mock_ingest.assert_called_once_with(
        "https://docs.python.org",
        depth=1,
        tags=[],
        bucket_id=bucket_id,
    )


# ---------------------------------------------------------------------------
# T5.6 — POST /sources/github avec bucket_id → stocké et retourné
# ---------------------------------------------------------------------------

def test_ingest_github_avec_bucket_id():
    """T5.6 — POST /sources/github avec bucket_id → retourné dans la réponse."""
    bucket_id = _make_bucket("Go")

    from datetime import datetime, UTC
    import uuid
    mock_result = {
        "source_id": str(uuid.uuid4()),
        "name": "golang/go",
        "type": "github",
        "chunks_count": 20,
        "files_indexed": 5,
        "quality_score": 9.0,
        "ingested_at": datetime.now(UTC),
        "suggested_tags": ["Go"],
        "already_exists": False,
        "bucket_id": bucket_id,
    }

    with patch("api.routes.sources.ingest_github", new_callable=AsyncMock) as mock_ingest:
        mock_ingest.return_value = mock_result

        resp = client.post("/sources/github", json={
            "repo_url": "https://github.com/golang/go",
            "bucket_id": bucket_id,
        })

    assert resp.status_code == 201
    data = resp.json()
    assert data["bucket_id"] == bucket_id
    mock_ingest.assert_called_once_with(
        "https://github.com/golang/go",
        tags=[],
        bucket_id=bucket_id,
    )
