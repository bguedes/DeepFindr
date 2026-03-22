"""
Tests — Story 2.2 : WebScraper + compute_url_hash (FR-02)
Couvre : URL hash dedup, crawl_stream/crawl success/failure/fallback, get_test_query.

WebScraper utilise maintenant arun_many(stream=True) + SemaphoreDispatcher.
Les mocks retournent des async generators pour simuler le streaming crawl4ai.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch


# ---------------------------------------------------------------------------
# Helpers — construction d'un CrawlResult mock crawl4AI
# ---------------------------------------------------------------------------

def _make_crawl_result(
    url: str = "https://example.com/",
    success: bool = True,
    status_code: int = 200,
    fit_markdown: str = "",
    title: str = "Test Page",
    internal_links: list[dict] | None = None,
    error_message: str | None = None,
) -> MagicMock:
    """Construit un CrawlResult mock compatible avec l'API crawl4AI."""
    result = MagicMock()
    result.url = url
    result.success = success
    result.status_code = status_code
    result.error_message = error_message
    result.metadata = {"title": title}
    result.links = {
        "internal": internal_links or [],
        "external": [],
    }
    if fit_markdown:
        result.markdown = MagicMock()
        result.markdown.fit_markdown = fit_markdown
    else:
        result.markdown = None
    return result


def _make_arun_many_mock(results: list) -> AsyncMock:
    """
    Crée un mock pour crawler.arun_many() qui retourne un async generator.
    arun_many est une coroutine qui retourne un async generator (stream=True).
    Usage : crawler.arun_many = _make_arun_many_mock([result1, result2, ...])
    """
    async def _arun_many(*args, **kwargs):
        async def _gen():
            for r in results:
                yield r
        return _gen()

    return _arun_many


def _make_crawler_mock(arun_many_results: list) -> MagicMock:
    """Construit un AsyncWebCrawler mock avec __aenter__/__aexit__ et arun_many."""
    crawler = MagicMock()
    crawler.arun_many = _make_arun_many_mock(arun_many_results)
    crawler.__aenter__ = AsyncMock(return_value=crawler)
    crawler.__aexit__ = AsyncMock(return_value=False)
    return crawler


# ---------------------------------------------------------------------------
# compute_url_hash
# ---------------------------------------------------------------------------

class TestComputeUrlHash:
    def test_hash_reproductible(self):
        """Même URL → même hash."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("https://docs.python.org/3/library/")
        h2 = compute_url_hash("https://docs.python.org/3/library/")
        assert h1 == h2
        assert len(h1) == 64  # SHA256 hex

    def test_hash_normalise_trailing_slash(self):
        """Trailing slash supprimé → même hash."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("https://docs.python.org/3/library")
        h2 = compute_url_hash("https://docs.python.org/3/library/")
        assert h1 == h2

    def test_hash_normalise_case(self):
        """Host en majuscules → même hash qu'en minuscules."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("https://Docs.Python.Org/3/library")
        h2 = compute_url_hash("https://docs.python.org/3/library")
        assert h1 == h2

    def test_hash_fragment_ignore(self):
        """Fragment (#section) non inclus dans hash — même page, ancre différente."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("https://example.com/page#section-2")
        h2 = compute_url_hash("https://example.com/page")
        assert h1 == h2

    def test_hash_different_pour_urls_differentes(self):
        """URLs différentes → hashs différents."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("https://example.com/page-a")
        h2 = compute_url_hash("https://example.com/page-b")
        assert h1 != h2

    def test_hash_http_vs_https_different(self):
        """http:// et https:// → hashs différents (intentionnel)."""
        from ingestion.deduplication import compute_url_hash
        h1 = compute_url_hash("http://example.com/page")
        h2 = compute_url_hash("https://example.com/page")
        assert h1 != h2


# ---------------------------------------------------------------------------
# _is_crawlable_url
# ---------------------------------------------------------------------------

class TestIsCrawlableUrl:
    def test_meme_domaine_crawlable(self):
        from ingestion.web_scraper import _is_crawlable_url
        assert _is_crawlable_url("https://example.com/page", "example.com") is True

    def test_domaine_different_non_crawlable(self):
        from ingestion.web_scraper import _is_crawlable_url
        assert _is_crawlable_url("https://other.com/page", "example.com") is False

    def test_extension_exclue_non_crawlable(self):
        from ingestion.web_scraper import _is_crawlable_url
        assert _is_crawlable_url("https://example.com/file.pdf", "example.com") is False
        assert _is_crawlable_url("https://example.com/img.png", "example.com") is False

    def test_scheme_non_http_non_crawlable(self):
        from ingestion.web_scraper import _is_crawlable_url
        assert _is_crawlable_url("ftp://example.com/page", "example.com") is False
        assert _is_crawlable_url("mailto:user@example.com", "example.com") is False


# ---------------------------------------------------------------------------
# _normalize_url
# ---------------------------------------------------------------------------

class TestNormalizeUrl:
    def test_supprime_fragment(self):
        from ingestion.web_scraper import _normalize_url
        result = _normalize_url("https://example.com/page#section")
        assert "#section" not in result

    def test_supprime_query_string(self):
        from ingestion.web_scraper import _normalize_url
        result = _normalize_url("https://example.com/page?foo=bar")
        assert "foo=bar" not in result


# ---------------------------------------------------------------------------
# WebScraper.crawl_stream — teste le générateur async directement
# ---------------------------------------------------------------------------

class TestCrawlStream:
    @pytest.mark.asyncio
    async def test_yielde_page_valide(self):
        """Page avec contenu → yielde (url, markdown, title)."""
        from ingestion.web_scraper import WebScraper

        md = "# Hello world\n\nContent here for testing purposes."
        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=True,
            fit_markdown=md,
            title="Test Page",
        )
        crawler = _make_crawler_mock([mock_result])

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            pages = []
            async for page_url, markdown, title in scraper.crawl_stream(
                "https://example.com/", depth=1
            ):
                pages.append((page_url, markdown, title))

        assert len(pages) == 1
        assert pages[0][0] == "https://example.com/"
        assert "Hello world" in pages[0][1]
        assert pages[0][2] == "Test Page"

    @pytest.mark.asyncio
    async def test_page_echec_non_yielde(self):
        """Page avec success=False → pas yielded, comptée comme failed."""
        from ingestion.web_scraper import WebScraper

        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=False,
            status_code=404,
        )
        crawler = _make_crawler_mock([mock_result])
        out_stats: dict = {}

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            pages = []
            async for item in scraper.crawl_stream(
                "https://example.com/", depth=1, _out_stats=out_stats
            ):
                pages.append(item)

        assert pages == []
        assert out_stats.get("failed_pages", 0) >= 1

    @pytest.mark.asyncio
    async def test_contenu_vide_non_yielde(self):
        """Contenu vide après extraction → pas yielded."""
        from ingestion.web_scraper import WebScraper

        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=True,
            fit_markdown="",
        )
        crawler = _make_crawler_mock([mock_result])

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            pages = []
            async for item in scraper.crawl_stream("https://example.com/", depth=1):
                pages.append(item)

        assert pages == []

    @pytest.mark.asyncio
    async def test_stats_renseignees(self):
        """Les stats pages_crawled / url_to_html_title sont correctement renseignées."""
        from ingestion.web_scraper import WebScraper

        md = "# Documentation\n\nContent here for testing with sufficient length."
        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=True,
            fit_markdown=md,
            title="Docs Home",
        )
        crawler = _make_crawler_mock([mock_result])
        out_stats: dict = {}

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            async for _ in scraper.crawl_stream(
                "https://example.com/", depth=1, _out_stats=out_stats
            ):
                pass

        assert out_stats["pages_crawled"] == 1
        assert "https://example.com/" in out_stats["url_to_html_title"]
        assert out_stats["url_to_html_title"]["https://example.com/"] == "Docs Home"

    @pytest.mark.asyncio
    async def test_fallback_browser_si_contenu_trop_court(self):
        """Contenu LXML trop court → fallback Pass 2 Playwright avec contenu enrichi."""
        from ingestion.web_scraper import WebScraper, _JS_FALLBACK_THRESHOLD

        sparse_url = "https://docs.oracle.com/page"

        # Pass 1 (LXML) : contenu trop court — doit être mis en fallback_urls
        sparse_result = _make_crawl_result(
            url=sparse_url,
            success=True,
            fit_markdown="x" * (_JS_FALLBACK_THRESHOLD - 1),
        )
        # Pass 2 (Playwright) : contenu enrichi
        rich_md = "# Oracle Documentation\n\n" + "Content. " * 100
        rich_result = _make_crawl_result(
            url=sparse_url,
            success=True,
            fit_markdown=rich_md,
            title="Oracle Docs",
        )

        call_count = 0

        async def _arun_many_two_passes(*args, **kwargs):
            nonlocal call_count
            call_count += 1

            async def _gen():
                if call_count == 1:
                    yield sparse_result
                else:
                    yield rich_result
            return _gen()

        crawler = MagicMock()
        crawler.arun_many = _arun_many_two_passes
        crawler.__aenter__ = AsyncMock(return_value=crawler)
        crawler.__aexit__ = AsyncMock(return_value=False)

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            pages = []
            async for item in scraper.crawl_stream(sparse_url, depth=1):
                pages.append(item)

        assert len(pages) == 1
        assert "Oracle Documentation" in pages[0][1]
        # Pass 1 ET Pass 2 ont bien été appelés
        assert call_count == 2

    @pytest.mark.asyncio
    async def test_on_progress_appele_par_page(self):
        """on_progress est appelé après chaque page yielded (stream=True)."""
        from ingestion.web_scraper import WebScraper

        md = "# Page\n\nContent here for testing purposes."
        results = [
            _make_crawl_result(url=f"https://example.com/page{i}", success=True, fit_markdown=md)
            for i in range(3)
        ]
        crawler = _make_crawler_mock(results)

        progress_calls = []

        async def _on_progress(crawled, detected):
            progress_calls.append((crawled, detected))

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            async for _ in scraper.crawl_stream(
                "https://example.com/", depth=1, on_progress=_on_progress
            ):
                pass

        # on_progress appelé après chaque page (pas seulement en fin de niveau)
        assert len(progress_calls) == 3


# ---------------------------------------------------------------------------
# WebScraper.crawl — API legacy qui wrappe crawl_stream
# ---------------------------------------------------------------------------

class TestCrawl:
    @pytest.mark.asyncio
    async def test_crawl_retourne_chunks_pages(self):
        """Crawl réussi → retourne (chunks, pages_crawled > 0, pages_detected > 0)."""
        from ingestion.web_scraper import WebScraper

        md = "# Documentation Home\n\nBienvenue dans la documentation. " * 10
        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=True,
            fit_markdown=md,
            title="Docs Home",
        )
        crawler = _make_crawler_mock([mock_result])

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            chunks, pages_crawled, pages_detected, url_to_title, failed_pages = await scraper.crawl(
                "https://example.com/", depth=1
            )

        assert pages_crawled >= 1
        assert pages_detected >= 1
        assert len(chunks) >= 1
        assert chunks[0].title == "https://example.com/"
        assert "https://example.com/" in url_to_title
        assert url_to_title["https://example.com/"] == "Docs Home"

    @pytest.mark.asyncio
    async def test_crawl_page_echec_retourne_vide(self):
        """Crawl d'une URL qui échoue → 0 chunks, failed_pages = 1."""
        from ingestion.web_scraper import WebScraper

        mock_result = _make_crawl_result(
            url="https://example.com/",
            success=False,
            status_code=500,
        )
        crawler = _make_crawler_mock([mock_result])

        with patch("ingestion.web_scraper.AsyncWebCrawler", return_value=crawler):
            scraper = WebScraper()
            chunks, pages_crawled, _, url_to_title, failed_pages = await scraper.crawl(
                "https://example.com/", depth=1
            )

        assert pages_crawled == 0
        assert chunks == []
        assert url_to_title == {}
        assert failed_pages >= 1


# ---------------------------------------------------------------------------
# WebScraper.get_test_query
# ---------------------------------------------------------------------------

class TestGetTestQuery:
    @pytest.mark.asyncio
    async def test_retourne_phrase_interrogative(self):
        """Cherche phrase avec ? en premier."""
        from ingestion.web_scraper import WebScraper
        from ingestion.docling_parser import Chunk

        chunks = [
            Chunk(
                text="This is an introduction. What is the best way to install the library? Read on.",
                title="https://example.com/",
                position=0,
            )
        ]
        scraper = WebScraper()
        query = await scraper.get_test_query(chunks)
        assert "?" in query

    @pytest.mark.asyncio
    async def test_fallback_domaine_si_pas_de_question(self):
        """Aucune phrase interrogative → retourne fallback domaine."""
        from ingestion.web_scraper import WebScraper
        from ingestion.docling_parser import Chunk

        chunks = [
            Chunk(
                text="Introduction to the library. Installation is simple. Just run pip install.",
                title="https://docs.example.com/start",
                position=0,
            )
        ]
        scraper = WebScraper()
        query = await scraper.get_test_query(chunks)
        assert "example.com" in query or "utiliser" in query

    @pytest.mark.asyncio
    async def test_fallback_si_aucun_chunk(self):
        """Liste vide → retourne message générique."""
        from ingestion.web_scraper import WebScraper
        scraper = WebScraper()
        query = await scraper.get_test_query([])
        assert len(query) > 0
