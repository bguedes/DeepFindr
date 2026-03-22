"""
Tests — Story 7.1 : Bucket CRUD (GET/POST/PATCH/DELETE /buckets)
Utilise TestClient synchrone (FastAPI) avec base SQLite in-memory.
Pattern : TestClient module-level sans context manager (pas de lifespan = pas de Qdrant requis).
"""
import pytest
from unittest.mock import AsyncMock, patch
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
# T4.1 — GET /buckets → liste vide
# ---------------------------------------------------------------------------

def test_list_buckets_vide():
    """T4.1 — GET /buckets retourne [] si aucun bucket."""
    response = client.get("/buckets")
    assert response.status_code == 200
    assert response.json() == []


# ---------------------------------------------------------------------------
# T4.2 — POST /buckets → création
# ---------------------------------------------------------------------------

def test_create_bucket():
    """T4.2 — POST /buckets crée un bucket avec UUID et nom."""
    response = client.post("/buckets", json={"name": "Python"})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Python"
    assert len(data["id"]) == 36  # UUID4
    assert "created_at" in data


# ---------------------------------------------------------------------------
# T4.3 — Duplicate name → 409
# ---------------------------------------------------------------------------

def test_create_bucket_nom_duplique():
    """T4.3 — Créer deux buckets avec le même nom → 2e retourne 409."""
    client.post("/buckets", json={"name": "Python"})
    response = client.post("/buckets", json={"name": "Python"})
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "duplicate_name"


# ---------------------------------------------------------------------------
# T4.4 — PATCH /buckets/{id} → renommage
# ---------------------------------------------------------------------------

def test_rename_bucket():
    """T4.4 — PATCH /buckets/{id} renomme le bucket."""
    create_resp = client.post("/buckets", json={"name": "Python"})
    bucket_id = create_resp.json()["id"]

    response = client.patch(f"/buckets/{bucket_id}", json={"name": "Python 3.12"})
    assert response.status_code == 200
    assert response.json()["name"] == "Python 3.12"


# ---------------------------------------------------------------------------
# T4.4b — PATCH /buckets/{id} → nom déjà existant → 409
# ---------------------------------------------------------------------------

def test_rename_bucket_nom_duplique():
    """T4.4b — Renommer un bucket avec un nom déjà pris → 409 duplicate_name."""
    client.post("/buckets", json={"name": "Python"})
    create_resp = client.post("/buckets", json={"name": "OCI"})
    bucket_id = create_resp.json()["id"]

    response = client.patch(f"/buckets/{bucket_id}", json={"name": "Python"})
    assert response.status_code == 409
    assert response.json()["detail"]["error"] == "duplicate_name"


# ---------------------------------------------------------------------------
# T4.5 — DELETE /buckets/{id} → suppression
# ---------------------------------------------------------------------------

def test_delete_bucket():
    """T4.5 — DELETE /buckets/{id} supprime le bucket → liste vide."""
    create_resp = client.post("/buckets", json={"name": "Python"})
    bucket_id = create_resp.json()["id"]

    response = client.delete(f"/buckets/{bucket_id}")
    assert response.status_code == 204

    list_resp = client.get("/buckets")
    assert list_resp.json() == []


# ---------------------------------------------------------------------------
# T4.6 — Validation nom vide → 422
# ---------------------------------------------------------------------------

def test_validation_nom_vide():
    """T4.6 — POST avec name="" → 422 validation error."""
    response = client.post("/buckets", json={"name": ""})
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# T4.7 — Validation nom trop long → 422
# ---------------------------------------------------------------------------

def test_validation_nom_trop_long():
    """T4.7 — POST avec nom 65 caractères → 422 validation error."""
    response = client.post("/buckets", json={"name": "A" * 65})
    assert response.status_code == 422
