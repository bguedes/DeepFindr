"""
Tests — Story 2.1 : ingestion pipeline (FR-01–08)
Couvre : deduplication, chunker, suggest_tags, quality_score, ingest_file flow.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from datetime import datetime, timezone


# ---------------------------------------------------------------------------
# Deduplication
# ---------------------------------------------------------------------------

class TestDeduplication:
    def test_T2_1_compute_file_hash_reproductible(self, tmp_path):
        """AC : même fichier → même hash SHA256"""
        from ingestion.deduplication import compute_file_hash

        f = tmp_path / "test.pdf"
        f.write_bytes(b"hello world")

        h1 = compute_file_hash(str(f))
        h2 = compute_file_hash(str(f))
        assert h1 == h2
        assert len(h1) == 64  # SHA256 hex

    def test_T2_2_compute_file_hash_different_pour_contenu_different(self, tmp_path):
        """AC : contenu différent → hash différent"""
        from ingestion.deduplication import compute_file_hash

        f1 = tmp_path / "a.pdf"
        f2 = tmp_path / "b.pdf"
        f1.write_bytes(b"content A")
        f2.write_bytes(b"content B")

        assert compute_file_hash(str(f1)) != compute_file_hash(str(f2))

    @pytest.mark.asyncio
    async def test_T2_3_check_duplicate_retourne_source_si_hash_existe(self):
        """AC : hash existant → retourne Source existante"""
        from ingestion.deduplication import check_duplicate
        from models.source import Source

        existing = Source(id="existing-id", name="doc.pdf", type="pdf",
                         hash="abc123", status="ready", chunks_count=5)

        mock_session = AsyncMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = existing
        mock_session.execute = AsyncMock(return_value=mock_result)

        result = await check_duplicate("abc123", mock_session)
        assert result is existing
        assert result.id == "existing-id"

    @pytest.mark.asyncio
    async def test_T2_4_check_duplicate_retourne_none_si_nouveau(self):
        """AC : hash nouveau → retourne None"""
        from ingestion.deduplication import check_duplicate

        mock_session = AsyncMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = None
        mock_session.execute = AsyncMock(return_value=mock_result)

        result = await check_duplicate("new-hash-xyz", mock_session)
        assert result is None


# ---------------------------------------------------------------------------
# Chunker
# ---------------------------------------------------------------------------

class TestChunker:
    def test_T3_1_chunk_documents_filtre_chunks_trop_courts(self):
        """AC : chunk < MIN_CHUNK_LENGTH → filtré"""
        from ingestion.chunker import chunk_documents, MIN_CHUNK_LENGTH
        from ingestion.docling_parser import Chunk

        short = Chunk(text="hi", title="", position=0)
        long_text = "x" * (MIN_CHUNK_LENGTH + 10)
        valid = Chunk(text=long_text, title="Section", position=1)

        result = chunk_documents([short, valid])
        assert len(result) == 1
        assert result[0].text == long_text

    def test_T3_2_chunk_documents_liste_vide(self):
        """AC : liste vide → retourne []"""
        from ingestion.chunker import chunk_documents
        assert chunk_documents([]) == []

    def test_T3_3_chunk_fixed_size_overlap(self):
        """AC : chunk_fixed_size → overlap correct"""
        from ingestion.chunker import chunk_fixed_size

        words = " ".join([f"word{i}" for i in range(100)])
        chunks = chunk_fixed_size(words, chunk_size=20, overlap=5)

        assert len(chunks) > 1
        # Vérifier que l'overlap est respecté
        first_words = chunks[0].text.split()
        second_words = chunks[1].text.split()
        # Les 5 derniers mots du 1er chunk doivent être les 5 premiers du 2ème
        overlap_words = first_words[-5:]
        assert second_words[:5] == overlap_words

    def test_T3_4_chunk_fixed_size_texte_vide(self):
        """AC : texte vide → []"""
        from ingestion.chunker import chunk_fixed_size
        assert chunk_fixed_size("") == []


# ---------------------------------------------------------------------------
# suggest_tags
# ---------------------------------------------------------------------------

class TestSuggestTags:
    def test_T4_1_retourne_max_5_tags(self):
        """AC : au plus 5 tags suggérés"""
        from ingestion.pipeline import suggest_tags

        text = "python python python machine learning deep learning neural network transformer transformer"
        tags = suggest_tags(text)
        assert len(tags) <= 5

    def test_T4_2_filtre_stopwords(self):
        """AC : stopwords non inclus dans les tags"""
        from ingestion.pipeline import suggest_tags, STOPWORDS

        # Texte avec seulement des stopwords
        text = " ".join(list(STOPWORDS) * 5)
        tags = suggest_tags(text)
        assert tags == []

    def test_T4_3_tags_capitalises(self):
        """AC : tags sont capitalisés"""
        from ingestion.pipeline import suggest_tags

        text = "python python python testing testing"
        tags = suggest_tags(text)
        for tag in tags:
            assert tag[0].isupper()

    def test_T4_4_retourne_liste_vide_si_texte_vide(self):
        """AC : texte vide → []"""
        from ingestion.pipeline import suggest_tags
        assert suggest_tags("") == []


# ---------------------------------------------------------------------------
# calculate_quality_score
# ---------------------------------------------------------------------------

class TestCalculateQualityScore:
    @pytest.mark.asyncio
    async def test_T4_5_score_zero_si_aucun_chunk(self):
        """AC : aucun chunk → quality_score = 0.0"""
        from ingestion.pipeline import calculate_quality_score
        score = await calculate_quality_score([], "source-id")
        assert score == 0.0

    @pytest.mark.asyncio
    async def test_T4_6_score_borne_entre_0_et_10(self):
        """AC : quality_score ∈ [0, 10]"""
        from ingestion.pipeline import calculate_quality_score
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="x" * 100, title="", position=i) for i in range(3)]

        with patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:
            mock_embed.return_value = [0.1] * 768
            mock_qdrant.search_by_source = AsyncMock(return_value=[{"score": 0.95}])

            score = await calculate_quality_score(chunks, "test-source")

        assert 0.0 <= score <= 10.0

    @pytest.mark.asyncio
    async def test_T4_7_score_arrondi_1_decimale(self):
        """AC : quality_score arrondi à 1 décimale"""
        from ingestion.pipeline import calculate_quality_score
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="x" * 100, title="", position=0)]

        with patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:
            mock_embed.return_value = [0.1] * 768
            mock_qdrant.search_by_source = AsyncMock(return_value=[{"score": 0.8}])

            score = await calculate_quality_score(chunks, "test-source")

        # Vérifier qu'il s'agit d'un float avec au plus 1 décimale
        assert score == round(score, 1)

    @pytest.mark.asyncio
    async def test_T4_8_qdrant_failure_ne_bloque_pas_score(self):
        """AC : si Qdrant échoue, test_score = 0 (pas d'exception levée)"""
        from ingestion.pipeline import calculate_quality_score
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="x" * 100, title="", position=0)]

        with patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:
            mock_embed.side_effect = Exception("Ollama unreachable")
            mock_qdrant.search_by_source = AsyncMock(side_effect=Exception("Qdrant down"))

            # Ne doit pas lever d'exception
            score = await calculate_quality_score(chunks, "test-source")

        assert 0.0 <= score <= 10.0


# ---------------------------------------------------------------------------
# ingest_file
# ---------------------------------------------------------------------------

class TestIngestFile:
    @pytest.mark.asyncio
    async def test_T5_7_retourne_already_exists_si_duplicate(self, tmp_path):
        """AC : fichier déjà indexé → already_exists=True, aucun upsert Qdrant"""
        from ingestion.pipeline import ingest_file
        from models.source import Source

        f = tmp_path / "test.pdf"
        f.write_bytes(b"%PDF test")

        existing = Source(
            id="existing-id", name="test.pdf", type="pdf",
            chunks_count=5, quality_score=7.0,
            ingested_at=datetime.now(timezone.utc),
            status="ready", tags=[],
        )

        with patch("ingestion.pipeline.compute_file_hash", return_value="known-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=existing), \
             patch("ingestion.pipeline.async_session") as mock_session_ctx:
            mock_session = AsyncMock()
            mock_session_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_session_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            result = await ingest_file(str(f))

        assert result["already_exists"] is True
        assert result["source_id"] == "existing-id"

    @pytest.mark.asyncio
    async def test_T5_9_flux_complet_status_ingesting_vers_ready(self, tmp_path):
        """AC T10.2 : flux complet → status 'ingesting' → chunks → quality_score → status 'ready'"""
        from ingestion.pipeline import ingest_file
        from ingestion.docling_parser import Chunk

        f = tmp_path / "test.pdf"
        f.write_bytes(b"%PDF test content")

        raw_chunks = [
            Chunk(text="This is a long enough text chunk for testing purposes. " * 3, title="Section 1", position=0),
            Chunk(text="Another substantial chunk of text content here. " * 3, title="Section 2", position=1),
        ]

        with patch("ingestion.pipeline.compute_file_hash", return_value="fresh-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.asyncio.to_thread", new_callable=AsyncMock, return_value=raw_chunks), \
             patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.embed_sparse", return_value=([1, 2], [0.5, 0.5])), \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_embed.return_value = [0.1] * 768
            mock_qdrant.upsert_chunks = AsyncMock()
            mock_qdrant.search_by_source = AsyncMock(return_value=[{"score": 0.85}])

            result = await ingest_file(str(f), tags=["Python"])

        assert result["already_exists"] is False
        assert result["chunks_count"] > 0
        assert 0.0 <= result["quality_score"] <= 10.0
        assert result["type"] == "pdf"
        assert result["name"] == "test.pdf"
        assert isinstance(result["suggested_tags"], list)
        mock_qdrant.upsert_chunks.assert_called_once()

    @pytest.mark.asyncio
    async def test_T5_8_status_error_si_docling_echoue(self, tmp_path):
        """AC : exception Docling → source.status='error', RuntimeError propagée"""
        from ingestion.pipeline import ingest_file

        f = tmp_path / "test.pdf"
        f.write_bytes(b"%PDF broken")

        mock_source = MagicMock()
        mock_source.status = "ingesting"

        with patch("ingestion.pipeline.compute_file_hash", return_value="new-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.DoclingParser") as mock_parser_cls:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_parser = MagicMock()
            mock_parser.parse.side_effect = RuntimeError("Docling crashed")
            mock_parser_cls.return_value = mock_parser

            with pytest.raises(RuntimeError, match="Docling crashed"):
                await ingest_file(str(f))


# ---------------------------------------------------------------------------
# suggest_tags_url
# ---------------------------------------------------------------------------

class TestSuggestTagsUrl:
    def test_extrait_marque_depuis_domaine(self):
        """AC : domaine contient marque → incluse dans les tags"""
        from ingestion.pipeline import suggest_tags_url
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="python library tutorial testing deployment", title="", position=0)]
        tags = suggest_tags_url(chunks, "docs.python.org")
        assert len(tags) > 0
        # "python" est dans le domaine → "Python" attendu
        assert any("python" in t.lower() for t in tags)

    def test_retourne_max_5_tags(self):
        """AC : au plus 5 tags suggérés"""
        from ingestion.pipeline import suggest_tags_url
        from ingestion.docling_parser import Chunk

        text = "machine learning deep learning neural network transformer architecture " * 3
        chunks = [Chunk(text=text, title="", position=0)]
        tags = suggest_tags_url(chunks, "example.com")
        assert len(tags) <= 5

    def test_ignore_bruit_domaine(self):
        """AC : 'www', 'docs', 'blog' ignorés dans la marque"""
        from ingestion.pipeline import suggest_tags_url
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="fastapi uvicorn testing rest api endpoints", title="", position=0)]
        tags = suggest_tags_url(chunks, "docs.fastapi.tiangolo.com")
        # "fastapi" ou "tiangolo" attendu, pas "docs"
        assert "Docs" not in tags
        assert "Www" not in tags

    def test_liste_vide_si_aucun_chunk_ni_domaine(self):
        """AC : aucun contenu → liste réduite (juste domaine si trouvé)"""
        from ingestion.pipeline import suggest_tags_url
        tags = suggest_tags_url([], "io")
        # Domaine "io" est dans noise → tags vides
        assert tags == []


# ---------------------------------------------------------------------------
# ingest_url
# ---------------------------------------------------------------------------

class TestIngestUrl:
    @pytest.mark.asyncio
    async def test_url_invalide_leve_value_error(self):
        """AC : URL sans schéme HTTP → ValueError"""
        from ingestion.pipeline import ingest_url

        with pytest.raises(ValueError, match="invalide"):
            await ingest_url("not-a-url")

    @pytest.mark.asyncio
    async def test_url_ftp_leve_value_error(self):
        """AC : schéme ftp:// → ValueError"""
        from ingestion.pipeline import ingest_url

        with pytest.raises(ValueError):
            await ingest_url("ftp://example.com/file")

    @pytest.mark.asyncio
    async def test_retourne_already_exists_si_duplicate(self):
        """AC : URL déjà indexée → already_exists=True"""
        from ingestion.pipeline import ingest_url
        from models.source import Source

        existing = Source(
            id="existing-url-id", name="https://example.com", type="url",
            chunks_count=10, quality_score=8.5,
            ingested_at=datetime.now(timezone.utc),
            status="ready", tags=[],
        )

        with patch("ingestion.pipeline.compute_url_hash", return_value="known-url-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=existing), \
             patch("ingestion.pipeline.async_session") as mock_ctx:

            mock_session = AsyncMock()
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            result = await ingest_url("https://example.com")

        assert result["already_exists"] is True
        assert result["source_id"] == "existing-url-id"

    @pytest.mark.asyncio
    async def test_crawl_vide_leve_runtime_error(self):
        """AC : crawl retourne [] → RuntimeError"""
        from ingestion.pipeline import ingest_url

        with patch("ingestion.pipeline.compute_url_hash", return_value="new-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.WebScraper") as mock_scraper_cls:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_scraper = AsyncMock()
            mock_scraper.crawl = AsyncMock(return_value=([], 0, 0, {}))
            mock_scraper_cls.return_value = mock_scraper

            with pytest.raises(RuntimeError, match="Aucun contenu"):
                await ingest_url("https://example.com/empty")

    @pytest.mark.asyncio
    async def test_ingestion_reussie_retourne_dict_complet(self):
        """AC : crawl réussi → dict avec source_id, chunks_count, pages_crawled, etc."""
        from ingestion.pipeline import ingest_url
        from ingestion.docling_parser import Chunk

        page_chunks = [
            Chunk(
                text="This is a long page content with many words about Python programming and testing frameworks. " * 5,
                title="https://example.com/",
                position=0,
            )
        ]

        with patch("ingestion.pipeline.compute_url_hash", return_value="fresh-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.WebScraper") as mock_scraper_cls, \
             patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.embed_sparse", return_value=([1, 2], [0.5, 0.5])), \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_scraper = AsyncMock()
            mock_scraper.crawl = AsyncMock(return_value=(
                page_chunks, 1, 1, {"https://example.com/": "Example Page"}
            ))
            mock_scraper.get_test_query = AsyncMock(return_value="What is Python?")
            mock_scraper_cls.return_value = mock_scraper

            mock_embed.return_value = [0.1] * 768
            mock_qdrant.upsert_chunks = AsyncMock()
            mock_qdrant.search_by_source = AsyncMock(return_value=[{"score": 0.85}])

            result = await ingest_url("https://example.com", depth=1, tags=["Python"])

        assert result["already_exists"] is False
        assert result["pages_crawled"] == 1
        assert result["pages_detected"] == 1
        assert result["chunks_count"] > 0
        assert result["quality_score"] >= 0.0
        assert result["test_query"] == "What is Python?"
        assert "Python" in result["suggested_tags"] or len(result["suggested_tags"]) > 0

    @pytest.mark.asyncio
    async def test_mostly_failed_leve_runtime_error(self):
        """AC6 : >80% des URLs échouent (1/10 pages) → RuntimeError crawl_mostly_failed"""
        from ingestion.pipeline import ingest_url
        from ingestion.docling_parser import Chunk

        one_chunk = [Chunk(text="Content from the only successful page.", title="https://example.com/", position=0)]

        with patch("ingestion.pipeline.compute_url_hash", return_value="new-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.WebScraper") as mock_scraper_cls:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_scraper = AsyncMock()
            # 1 page crawlée / 10 détectées = 10% → >80% en échec
            mock_scraper.crawl = AsyncMock(return_value=(one_chunk, 1, 10, {}))
            mock_scraper_cls.return_value = mock_scraper

            with pytest.raises(RuntimeError, match="Taux d'échec"):
                await ingest_url("https://example.com")

    @pytest.mark.asyncio
    async def test_timeout_global_leve_runtime_error(self):
        """AC7 : timeout global dépassé → RuntimeError avec message timeout"""
        import asyncio
        from ingestion.pipeline import ingest_url

        with patch("ingestion.pipeline.compute_url_hash", return_value="new-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.WebScraper") as mock_scraper_cls:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_scraper = AsyncMock()
            mock_scraper.crawl = AsyncMock(side_effect=asyncio.TimeoutError())
            mock_scraper_cls.return_value = mock_scraper

            with patch("ingestion.pipeline.asyncio.wait_for", new_callable=AsyncMock,
                       side_effect=asyncio.TimeoutError()):
                with pytest.raises(RuntimeError, match="Timeout global"):
                    await ingest_url("https://example.com")


# ---------------------------------------------------------------------------
# suggest_tags_github
# ---------------------------------------------------------------------------

class TestSuggestTagsGithub:
    def test_inclut_repo_name_en_premier(self):
        """AC : repo_name → premier tag capitalisé"""
        from ingestion.pipeline import suggest_tags_github
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="python library testing deployment", title="", position=0)]
        tags = suggest_tags_github(chunks, "transformers")
        assert len(tags) > 0
        assert tags[0] == "Transformers"

    def test_retourne_max_5_tags(self):
        """AC : au plus 5 tags suggérés"""
        from ingestion.pipeline import suggest_tags_github
        from ingestion.docling_parser import Chunk

        text = "machine learning deep learning neural network transformer architecture " * 3
        chunks = [Chunk(text=text, title="", position=0)]
        tags = suggest_tags_github(chunks, "ml-repo")
        assert len(tags) <= 5

    def test_repo_name_vide_ignore(self):
        """AC : repo_name vide → pas de tag vide"""
        from ingestion.pipeline import suggest_tags_github
        from ingestion.docling_parser import Chunk

        chunks = [Chunk(text="python library testing", title="", position=0)]
        tags = suggest_tags_github(chunks, "")
        # Pas de tag vide dans la liste
        assert "" not in tags
        assert "." not in tags


# ---------------------------------------------------------------------------
# ingest_github
# ---------------------------------------------------------------------------

class TestIngestGithub:
    @pytest.mark.asyncio
    async def test_url_invalide_leve_value_error(self):
        """AC : URL non-GitHub → ValueError"""
        from ingestion.pipeline import ingest_github

        with pytest.raises(ValueError, match="invalide"):
            await ingest_github("https://gitlab.com/owner/repo")

    @pytest.mark.asyncio
    async def test_retourne_already_exists_si_duplicate(self):
        """AC : repo déjà indexé → already_exists=True"""
        from ingestion.pipeline import ingest_github
        from models.source import Source

        existing = Source(
            id="existing-gh-id", name="owner/repo", type="github",
            chunks_count=50, quality_score=8.0,
            ingested_at=datetime.now(timezone.utc),
            status="ready", tags=[],
        )

        with patch("ingestion.pipeline.compute_repo_hash", return_value="known-repo-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=existing), \
             patch("ingestion.pipeline.async_session") as mock_ctx:

            mock_session = AsyncMock()
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            result = await ingest_github("https://github.com/owner/repo")

        assert result["already_exists"] is True
        assert result["source_id"] == "existing-gh-id"

    @pytest.mark.asyncio
    async def test_fetch_vide_leve_runtime_error(self):
        """AC : fetch_repo_files retourne [] → RuntimeError"""
        from ingestion.pipeline import ingest_github

        with patch("ingestion.pipeline.compute_repo_hash", return_value="new-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.GitHubConnector") as mock_connector_cls:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_connector = MagicMock()
            mock_connector.fetch_repo_files.return_value = ([], 0)
            mock_connector_cls.return_value = mock_connector

            with pytest.raises(RuntimeError, match="Aucun fichier"):
                await ingest_github("https://github.com/owner/empty-repo")

    @pytest.mark.asyncio
    async def test_ingestion_reussie_retourne_dict_complet(self):
        """AC : fetch réussi → dict avec tous les champs attendus"""
        from ingestion.pipeline import ingest_github
        from ingestion.docling_parser import Chunk

        file_chunks = [
            Chunk(
                text="# README\nThis is a Python library for machine learning and testing. " * 5,
                title="README.md",
                position=0,
            )
        ]

        with patch("ingestion.pipeline.compute_repo_hash", return_value="fresh-hash"), \
             patch("ingestion.pipeline.check_duplicate", new_callable=AsyncMock, return_value=None), \
             patch("ingestion.pipeline.async_session") as mock_ctx, \
             patch("ingestion.pipeline.GitHubConnector") as mock_connector_cls, \
             patch("ingestion.pipeline.embed_dense", new_callable=AsyncMock) as mock_embed, \
             patch("ingestion.pipeline.embed_sparse", return_value=([1, 2], [0.5, 0.5])), \
             patch("ingestion.pipeline.qdrant_manager") as mock_qdrant:

            mock_session = AsyncMock()
            mock_session.add = MagicMock()
            mock_session.commit = AsyncMock()
            mock_session.refresh = AsyncMock(side_effect=lambda s: None)
            mock_ctx.return_value.__aenter__ = AsyncMock(return_value=mock_session)
            mock_ctx.return_value.__aexit__ = AsyncMock(return_value=False)

            mock_connector = MagicMock()
            mock_connector.fetch_repo_files.return_value = (file_chunks, 1)
            mock_connector_cls.return_value = mock_connector

            mock_embed.return_value = [0.1] * 768
            mock_qdrant.upsert_chunks = AsyncMock()
            mock_qdrant.search_by_source = AsyncMock(return_value=[{"score": 0.85}])

            result = await ingest_github("https://github.com/owner/my-repo", tags=["Python"])

        assert result["already_exists"] is False
        assert result["name"] == "owner/my-repo"
        assert result["type"] == "github"
        assert result["files_indexed"] == 1
        assert result["chunks_count"] > 0
        assert result["quality_score"] >= 0.0
        assert len(result["suggested_tags"]) > 0
