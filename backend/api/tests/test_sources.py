"""
Tests — Story 2.1 : POST /sources + GET /sources (FR-01 à FR-08)
Utilise TestClient synchrone (FastAPI) avec mocks DB et pipeline.
"""
import io
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime, timezone

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

# Patch les dépendances lourdes avant import de l'app
with patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock):
    with patch("ingestion.pipeline._get_sparse_model"):
        from api.main import app

client = TestClient(app, raise_server_exceptions=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def make_pdf_file(content: bytes = b"%PDF-1.4 test content") -> tuple:
    """Retourne (filename, file_obj, content_type) pour UploadFile."""
    return ("test.pdf", io.BytesIO(content), "application/pdf")


def make_ingest_result(already_exists: bool = False) -> dict:
    return {
        "source_id": "abc-123",
        "name": "test.pdf",
        "type": "pdf",
        "chunks_count": 5,
        "quality_score": 7.5,
        "ingested_at": datetime.now(timezone.utc),
        "suggested_tags": ["Python", "Testing"],
        "already_exists": already_exists,
    }


# ---------------------------------------------------------------------------
# POST /sources
# ---------------------------------------------------------------------------

class TestPostSources:
    def test_T5_1_format_non_supporte_retourne_422(self):
        """AC : format non supporté → 422 unsupported_format"""
        response = client.post(
            "/sources",
            files={"file": ("virus.exe", io.BytesIO(b"data"), "application/octet-stream")},
        )
        assert response.status_code == 422
        detail = response.json()["detail"]
        assert detail["error"] == "unsupported_format"

    def test_T5_2_ingestion_reussie_retourne_201(self):
        """AC : ingestion réussie → 201 IngestResponse"""
        result = make_ingest_result()
        with patch("api.routes.sources.ingest_file", new_callable=AsyncMock) as mock_ingest, \
             patch("api.routes.sources.get_session"):
            mock_ingest.return_value = result

            response = client.post(
                "/sources",
                files={"file": make_pdf_file()},
            )

        assert response.status_code == 201
        data = response.json()
        assert data["source_id"] == "abc-123"
        assert data["name"] == "test.pdf"
        assert data["type"] == "pdf"
        assert data["chunks_count"] == 5
        assert data["quality_score"] == 7.5
        assert data["suggested_tags"] == ["Python", "Testing"]
        assert data["already_exists"] is False

    def test_T5_2_ingestion_duplicate_retourne_201_avec_already_exists(self):
        """AC : fichier déjà indexé → 201 avec already_exists=True"""
        result = make_ingest_result(already_exists=True)
        with patch("api.routes.sources.ingest_file", new_callable=AsyncMock) as mock_ingest, \
             patch("api.routes.sources.get_session"):
            mock_ingest.return_value = result

            response = client.post(
                "/sources",
                files={"file": make_pdf_file()},
            )

        assert response.status_code == 201
        assert response.json()["already_exists"] is True

    def test_T5_3_runtime_error_retourne_500(self):
        """AC : RuntimeError (Docling échoue) → 500 docling_parse_failed"""
        with patch("api.routes.sources.ingest_file", new_callable=AsyncMock) as mock_ingest, \
             patch("api.routes.sources.get_session"):
            mock_ingest.side_effect = RuntimeError("Docling crashed")

            response = client.post(
                "/sources",
                files={"file": make_pdf_file()},
            )

        assert response.status_code == 500
        assert response.json()["detail"]["error"] == "docling_parse_failed"

    def test_T5_4_formats_supportes_acceptes(self):
        """AC : PDF, DOCX, PPTX, MD sont tous acceptés (validation extension)"""
        from api.routes.sources import SUPPORTED_EXTENSIONS
        assert ".pdf" in SUPPORTED_EXTENSIONS
        assert ".docx" in SUPPORTED_EXTENSIONS
        assert ".pptx" in SUPPORTED_EXTENSIONS
        assert ".md" in SUPPORTED_EXTENSIONS
        assert ".exe" not in SUPPORTED_EXTENSIONS
        assert ".txt" not in SUPPORTED_EXTENSIONS


# ---------------------------------------------------------------------------
# GET /sources
# ---------------------------------------------------------------------------

class TestGetSources:
    def test_T5_5_liste_vide_retourne_200_liste_vide(self):
        """AC : aucune source → 200 []"""
        from api.main import app
        from db import get_session

        mock_session = AsyncMock(spec=AsyncSession)
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = []
        mock_session.execute = AsyncMock(return_value=mock_result)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.get("/sources")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        assert response.json() == []

    def test_T5_6_liste_triee_par_ingested_at_desc(self):
        """AC : sources triées par ingested_at décroissant"""
        from api.main import app
        from db import get_session
        from models.source import Source

        now = datetime.now(timezone.utc)
        source1 = Source(
            id="s1", name="doc1.pdf", type="pdf", url=None,
            ingested_at=now, chunks_count=3, quality_score=8.0,
            tags=["AI"], status="ready",
        )
        source2 = Source(
            id="s2", name="doc2.md", type="md", url=None,
            ingested_at=None, chunks_count=1, quality_score=None,
            tags=[], status="ingesting",
        )

        mock_session = AsyncMock(spec=AsyncSession)
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = [source1, source2]
        mock_session.execute = AsyncMock(return_value=mock_result)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.get("/sources")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        data = response.json()
        assert len(data) == 2
        assert data[0]["id"] == "s1"
        assert data[0]["name"] == "doc1.pdf"
        assert data[0]["tags"] == ["AI"]
        assert data[1]["id"] == "s2"
        assert data[1]["quality_score"] is None


# ---------------------------------------------------------------------------
# POST /sources/url
# ---------------------------------------------------------------------------

class TestPostSourcesUrl:
    def make_url_result(self, already_exists: bool = False) -> dict:
        return {
            "source_id": "url-abc-123",
            "name": "https://example.com",
            "type": "url",
            "chunks_count": 12,
            "pages_crawled": 3,
            "pages_detected": 5,
            "quality_score": 8.0,
            "ingested_at": datetime.now(timezone.utc),
            "suggested_tags": ["Example", "Docs"],
            "already_exists": already_exists,
            "test_query": "What is example.com?",
        }

    def test_url_ingestion_reussie_retourne_201(self):
        """AC : ingestion URL réussie → 201 UrlIngestResponse"""
        result = self.make_url_result()
        with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.return_value = result

            response = client.post(
                "/sources/url",
                json={"url": "https://example.com", "depth": 1, "tags": []},
            )

        assert response.status_code == 201
        data = response.json()
        assert data["source_id"] == "url-abc-123"
        assert data["pages_crawled"] == 3
        assert data["pages_detected"] == 5
        assert data["chunks_count"] == 12
        assert data["quality_score"] == 8.0
        assert data["already_exists"] is False
        assert data["test_query"] == "What is example.com?"

    def test_url_duplicate_retourne_201_avec_already_exists(self):
        """AC : URL déjà indexée → 201 avec already_exists=True"""
        result = self.make_url_result(already_exists=True)
        with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.return_value = result

            response = client.post(
                "/sources/url",
                json={"url": "https://example.com", "depth": 1},
            )

        assert response.status_code == 201
        assert response.json()["already_exists"] is True

    def test_url_invalide_retourne_422(self):
        """AC : URL invalide (ValueError) → 422 invalid_url"""
        with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.side_effect = ValueError("URL invalide ou schéme non supporté")

            response = client.post(
                "/sources/url",
                json={"url": "not-a-url", "depth": 1},
            )

        assert response.status_code == 422
        assert response.json()["detail"]["error"] == "invalid_url"

    def test_crawl_echoue_retourne_500(self):
        """AC : RuntimeError (crawl échoue) → 500 crawl_failed"""
        with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.side_effect = RuntimeError("Aucun contenu crawlé")

            response = client.post(
                "/sources/url",
                json={"url": "https://example.com/empty", "depth": 1},
            )

        assert response.status_code == 500
        assert response.json()["detail"]["error"] == "crawl_failed"

    def test_depth_par_defaut_est_1(self):
        """AC : depth omis → défaut 1"""
        result = self.make_url_result()
        with patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.return_value = result

            response = client.post(
                "/sources/url",
                json={"url": "https://example.com"},
            )

        assert response.status_code == 201
        # Vérifier que ingest_url a été appelé avec depth=1
        call_kwargs = mock_ingest.call_args
        assert call_kwargs.kwargs.get("depth", call_kwargs.args[1] if len(call_kwargs.args) > 1 else 1) == 1


# ---------------------------------------------------------------------------
# DELETE /sources/{source_id} — Story 2.5
# ---------------------------------------------------------------------------

class TestDeleteSource:
    def _make_source(self, source_id: str = "src-to-delete", source_type: str = "pdf") -> MagicMock:
        source = MagicMock()
        source.id = source_id
        source.type = source_type
        return source

    def test_T15_1_204_succes(self):
        """AC1 — DELETE source existante → 204, qdrant delete_by_source appelé"""
        from api.main import app
        from db import get_session

        mock_source = self._make_source()
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)
        mock_session.delete = AsyncMock()
        mock_session.commit = AsyncMock()

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.qdrant_manager") as mock_qdrant:
                mock_qdrant.delete_by_source = AsyncMock()
                response = client.delete("/sources/src-to-delete")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 204
        mock_qdrant.delete_by_source.assert_called_once_with("src-to-delete")
        mock_session.delete.assert_called_once_with(mock_source)
        mock_session.commit.assert_called_once()

    def test_T15_2_404_source_introuvable(self):
        """AC1 — DELETE source_id inexistant → 404 source_not_found"""
        from api.main import app
        from db import get_session

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=None)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.delete("/sources/inexistant-id")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 404
        assert response.json()["detail"]["error"] == "source_not_found"


# ---------------------------------------------------------------------------
# POST /sources/{source_id}/reingest — Story 2.5
# ---------------------------------------------------------------------------

class TestReingestSource:
    def _make_url_source(self) -> MagicMock:
        source = MagicMock()
        source.id = "src-url-123"
        source.type = "url"
        source.url = "https://example.com"
        source.tags = ["Example"]
        return source

    def _make_github_source(self) -> MagicMock:
        source = MagicMock()
        source.id = "src-gh-456"
        source.type = "github"
        source.url = "https://github.com/owner/repo"
        source.tags = ["Python"]
        return source

    def _make_reingest_result(self, source_type: str = "url") -> dict:
        return {
            "source_id": "new-src-uuid",
            "name": "example.com" if source_type == "url" else "owner/repo",
            "type": source_type,
            "chunks_count": 10,
            "quality_score": 7.5,
            "ingested_at": datetime(2026, 3, 10, 12, 0, 0, tzinfo=timezone.utc),
            "suggested_tags": [],
            "already_exists": False,
            "pages_crawled": 3,
            "pages_detected": 3,
            "test_query": "",
            "files_indexed": 5,
        }

    def test_T16_1_200_url_reingere(self):
        """AC2 — POST reingest source URL → 200 ReingestResponse"""
        from api.main import app
        from db import get_session

        mock_source = self._make_url_source()
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)
        mock_session.delete = AsyncMock()
        mock_session.commit = AsyncMock()

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.qdrant_manager") as mock_qdrant, \
                 patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
                mock_qdrant.delete_by_source = AsyncMock()
                mock_ingest.return_value = self._make_reingest_result("url")

                response = client.post("/sources/src-url-123/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        data = response.json()
        assert data["source_id"] == "new-src-uuid"
        assert data["chunks_count"] == 10
        assert data["chunks_updated"] == 10
        assert data["chunks_unchanged"] == 0
        assert data["already_up_to_date"] is False
        mock_qdrant.delete_by_source.assert_called_once_with("src-url-123")
        mock_ingest.assert_called_once_with("https://example.com", depth=1, tags=["Example"])

    def test_T16_2_200_github_reingere(self):
        """AC2 — POST reingest source GitHub → 200 ReingestResponse"""
        from api.main import app
        from db import get_session

        mock_source = self._make_github_source()
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)
        mock_session.delete = AsyncMock()
        mock_session.commit = AsyncMock()

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.qdrant_manager") as mock_qdrant, \
                 patch("api.routes.sources.ingest_github", new_callable=AsyncMock) as mock_ingest:
                mock_qdrant.delete_by_source = AsyncMock()
                mock_ingest.return_value = self._make_reingest_result("github")

                response = client.post("/sources/src-gh-456/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        data = response.json()
        assert data["type"] == "github"
        assert data["chunks_updated"] == 10
        mock_ingest.assert_called_once_with("https://github.com/owner/repo", tags=["Python"])

    def test_T16_3_422_type_fichier(self):
        """AC2 — POST reingest source de type fichier → 422 file_reingest_not_supported"""
        from api.main import app
        from db import get_session

        mock_source = MagicMock()
        mock_source.id = "src-pdf"
        mock_source.type = "pdf"
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.post("/sources/src-pdf/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 422
        assert response.json()["detail"]["error"] == "file_reingest_not_supported"

    def test_T16_4_404_source_introuvable(self):
        """AC2 — POST reingest source_id inexistant → 404 source_not_found"""
        from api.main import app
        from db import get_session

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=None)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.post("/sources/inexistant/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 404
        assert response.json()["detail"]["error"] == "source_not_found"

    def test_T16_5_500_si_ingest_url_echoue_apres_delete(self):
        """AC2 — RuntimeError dans ingest_url après suppression Qdrant+SQLite → 500 reingest_failed
        Source déjà supprimée → erreur critique de perte de données."""
        from api.main import app
        from db import get_session

        mock_source = self._make_url_source()
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)
        mock_session.delete = AsyncMock()
        mock_session.commit = AsyncMock()

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.qdrant_manager") as mock_qdrant, \
                 patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
                mock_qdrant.delete_by_source = AsyncMock()
                mock_ingest.side_effect = RuntimeError("Backend LLM unavailable")

                response = client.post("/sources/src-url-123/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 500
        assert response.json()["detail"]["error"] == "reingest_failed"

    def test_T16_6_422_si_ingest_url_leve_value_error_apres_delete(self):
        """AC2 — ValueError dans ingest_url après suppression → 422 invalid_url"""
        from api.main import app
        from db import get_session

        mock_source = self._make_url_source()
        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=mock_source)
        mock_session.delete = AsyncMock()
        mock_session.commit = AsyncMock()

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.qdrant_manager") as mock_qdrant, \
                 patch("api.routes.sources.ingest_url", new_callable=AsyncMock) as mock_ingest:
                mock_qdrant.delete_by_source = AsyncMock()
                mock_ingest.side_effect = ValueError("URL invalide après re-résolution")

                response = client.post("/sources/src-url-123/reingest")
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 422
        assert response.json()["detail"]["error"] == "invalid_url"


# ---------------------------------------------------------------------------
# POST /sources/github — Story 2.3
# ---------------------------------------------------------------------------

def make_github_result(already_exists: bool = False) -> dict:
    """Helper — dict résultat ingest_github."""
    return {
        "source_id": "gh-uuid-123",
        "name": "owner/my-repo",
        "type": "github",
        "files_indexed": 12,
        "chunks_count": 45,
        "quality_score": 7.8,
        "ingested_at": datetime(2026, 3, 10, 10, 0, 0, tzinfo=timezone.utc),
        "suggested_tags": ["My-repo", "Python"],
        "already_exists": already_exists,
    }


class TestPostSourcesGithub:
    def test_T8_1_201_succes(self):
        """AC1 — POST /sources/github → 201 avec métadonnées complètes"""
        with patch("api.routes.sources.ingest_github", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.return_value = make_github_result()

            response = client.post(
                "/sources/github",
                json={"repo_url": "https://github.com/owner/my-repo"},
            )

        assert response.status_code == 201
        data = response.json()
        assert data["source_id"] == "gh-uuid-123"
        assert data["name"] == "owner/my-repo"
        assert data["type"] == "github"
        assert data["files_indexed"] == 12
        assert data["chunks_count"] == 45
        assert data["already_exists"] is False

    def test_T8_2_422_invalid_repo_url(self):
        """AC5 — URL invalide → 422 avec error=invalid_repo_url"""
        with patch("api.routes.sources.ingest_github", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.side_effect = ValueError("URL GitHub invalide")

            response = client.post(
                "/sources/github",
                json={"repo_url": "https://gitlab.com/owner/repo"},
            )

        assert response.status_code == 422
        assert response.json()["detail"]["error"] == "invalid_repo_url"

    def test_T8_3_422_repo_private(self):
        """AC3 — Repo privé → 422 avec error=repo_private"""
        with patch("api.routes.sources.ingest_github", new_callable=AsyncMock) as mock_ingest:
            mock_ingest.side_effect = PermissionError("Le repo est privé")

            response = client.post(
                "/sources/github",
                json={"repo_url": "https://github.com/owner/private-repo"},
            )

        assert response.status_code == 422
        assert response.json()["detail"]["error"] == "repo_private"


# ---------------------------------------------------------------------------
# POST /sources/{source_id}/test-query — Story 2.4
# ---------------------------------------------------------------------------

class TestPostSourcesTestQuery:
    def _make_source(self) -> MagicMock:
        source = MagicMock()
        source.name = "doc.pdf"
        source.id = "src-uuid-1"
        return source

    def _make_hits(self) -> list[dict]:
        return [
            {"id": "c1", "score": 0.92, "payload": {"title": "Introduction au Python", "source_id": "src-uuid-1", "type": "pdf"}},
            {"id": "c2", "score": 0.78, "payload": {"title": "Variables et types", "source_id": "src-uuid-1", "type": "pdf"}},
        ]

    def test_T14_1_200_succes_avec_resultats(self):
        """AC3 — requête test sur source existante → 200 avec résultats et source_name"""
        from api.main import app
        from db import get_session

        source = self._make_source()
        hits = self._make_hits()

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=source)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.embed_dense", new_callable=AsyncMock) as mock_embed, \
                 patch("api.routes.sources.qdrant_manager") as mock_qdrant:
                mock_embed.return_value = [0.1] * 768
                mock_qdrant.search_by_source = AsyncMock(return_value=hits)

                response = client.post(
                    "/sources/src-uuid-1/test-query",
                    json={"question": "Qu'est-ce que Python ?"},
                )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        data = response.json()
        assert data["source_name"] == "doc.pdf"
        assert len(data["results"]) == 2
        assert data["results"][0]["text"] == "Introduction au Python"
        assert data["results"][0]["score"] == 0.92
        assert data["results"][1]["score"] == 0.78

    def test_T14_2_404_source_introuvable(self):
        """AC3 — source_id inexistant → 404 source_not_found"""
        from api.main import app
        from db import get_session

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=None)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            response = client.post(
                "/sources/inexistant-id/test-query",
                json={"question": "Test ?"},
            )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 404
        assert response.json()["detail"]["error"] == "source_not_found"

    def test_T14_3_200_liste_vide_si_aucun_chunk(self):
        """AC3 — source existe mais aucun chunk retrouvé → 200 results:[]"""
        from api.main import app
        from db import get_session

        source = self._make_source()

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=source)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.embed_dense", new_callable=AsyncMock) as mock_embed, \
                 patch("api.routes.sources.qdrant_manager") as mock_qdrant:
                mock_embed.return_value = [0.0] * 768
                mock_qdrant.search_by_source = AsyncMock(return_value=[])

                response = client.post(
                    "/sources/src-uuid-1/test-query",
                    json={"question": "Question sans résultat"},
                )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 200
        data = response.json()
        assert data["results"] == []
        assert data["source_name"] == "doc.pdf"

    def test_T14_4_500_si_embed_echoue(self):
        """AC3 — embed_dense lève exception → 500 search_failed"""
        from api.main import app
        from db import get_session

        source = self._make_source()

        mock_session = AsyncMock(spec=AsyncSession)
        mock_session.get = AsyncMock(return_value=source)

        async def override():
            yield mock_session

        app.dependency_overrides[get_session] = override
        try:
            with patch("api.routes.sources.embed_dense", new_callable=AsyncMock) as mock_embed:
                mock_embed.side_effect = RuntimeError("Ollama not running")

                response = client.post(
                    "/sources/src-uuid-1/test-query",
                    json={"question": "Test ?"},
                )
        finally:
            app.dependency_overrides.clear()

        assert response.status_code == 500
        assert response.json()["detail"]["error"] == "search_failed"
