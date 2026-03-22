"""
Web Scraper — crawl4AI 0.8+ (Story 2.2, FR-02)

Stratégie two-pass par page :
  1. LXMLWebScrapingStrategy — HTTP direct sans browser, rapide pour pages statiques
  2. Playwright (headless) — fallback automatique pour SPAs / JS-rendered pages

BFS par niveau avec filtrage domaine.
Parallélisme : arun_many(stream=True) + SemaphoreDispatcher crawl4ai.
  - Tous les URLs d'un niveau BFS sont soumis en parallèle en une seule opération.
  - stream=True → les résultats sont yielded dès qu'ils arrivent, sans attendre la fin
    du niveau entier. Cela active le pipeline crawl → embed dans execute_url_ingest.
"""
import asyncio
from collections.abc import AsyncGenerator
from urllib.parse import urlparse

import structlog
from crawl4ai import (
    AsyncWebCrawler,
    BrowserConfig,
    CacheMode,
    CrawlerRunConfig,
    DefaultMarkdownGenerator,
    LXMLWebScrapingStrategy,
    PruningContentFilter,
)
from crawl4ai.async_dispatcher import MemoryAdaptiveDispatcher, RateLimiter

from config import settings
from ingestion.chunker import Chunk

logger = structlog.get_logger(__name__)

USER_AGENT = "DeepFindr/1.0 (+https://github.com/deepfindr)"

EXCLUDED_EXTENSIONS = {
    ".pdf", ".docx", ".pptx", ".xlsx", ".zip", ".tar", ".gz",
    ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp",
    ".mp4", ".mp3", ".avi", ".mov", ".woff", ".woff2", ".ttf",
    ".exe", ".dmg", ".pkg", ".deb", ".rpm",
}

_EXCLUDED_TAGS = ["nav", "footer", "header", "aside", "form", "iframe", "noscript"]

# fit_markdown chars below this threshold → Playwright JS fallback
_JS_FALLBACK_THRESHOLD = 200

# Shared markdown generator — same config for both static and browser passes
_MD_GENERATOR = DefaultMarkdownGenerator(
    content_filter=PruningContentFilter(),
    options={"ignore_links": True},   # URLs stripped from text → cleaner embedding
)

# Static config: LXML HTTP fetch, no browser launched.
# page_timeout=15s — requêtes LXML qui trainent > 15s n'aboutiront pas.
# stream=True — utilisé par arun_many pour yielder les résultats dès qu'ils arrivent.
_STATIC_CFG = CrawlerRunConfig(
    scraping_strategy=LXMLWebScrapingStrategy(),
    markdown_generator=_MD_GENERATOR,
    excluded_tags=_EXCLUDED_TAGS,
    cache_mode=CacheMode.BYPASS,
    user_agent=USER_AGENT,
    page_timeout=15_000,
    stream=True,
    verbose=False,
)

# Browser config: Playwright headless, waits for DOM + JS settling delay.
# stream=True — yielder résultats dès qu'ils arrivent dans arun_many.
_BROWSER_CFG = CrawlerRunConfig(
    markdown_generator=_MD_GENERATOR,
    excluded_tags=_EXCLUDED_TAGS,
    wait_until="domcontentloaded",
    page_timeout=30_000,
    delay_before_return_html=2.0,
    cache_mode=CacheMode.BYPASS,
    user_agent=USER_AGENT,
    stream=True,
    verbose=False,
)

# Browser context shared across all pages in a crawl session
_BROWSER_CTX = BrowserConfig(
    headless=True,
    verbose=False,
    headers={"User-Agent": USER_AGENT},
)


def _is_crawlable_url(url: str, base_domain: str) -> bool:
    """Returns True if URL is on the same domain and has a supported extension."""
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            return False
        if parsed.netloc.lower() != base_domain.lower():
            return False
        path_lower = parsed.path.lower()
        for ext in EXCLUDED_EXTENSIONS:
            if path_lower.endswith(ext):
                return False
        return True
    except Exception:
        return False


def _normalize_url(url: str) -> str:
    """Strips fragment and query string; removes trailing slash except for root."""
    parsed = urlparse(url)
    clean = parsed._replace(fragment="", query="").geturl()
    return clean.rstrip("/") if clean.count("/") > 2 else clean


def _extract_links(result) -> list[str]:
    """Extract all hrefs from a CrawlResult's internal + external links."""
    return [
        link["href"]
        for link in (
            result.links.get("internal", []) + result.links.get("external", [])
        )
        if link.get("href")
    ]


class WebScraper:
    """
    Async web crawler using crawl4AI arun_many two-pass strategy.

    Pass 1 — LXMLWebScrapingStrategy: HTTP direct sans browser (pages statiques, rapide).
    Pass 2 — Playwright headless: fallback pour les pages avec contenu sparse (SPAs).

    Parallélisme via arun_many(stream=True) + SemaphoreDispatcher :
    - Tous les URLs d'un niveau BFS sont soumis en parallèle en une seule opération.
    - stream=True → les résultats sont yielded dès qu'ils arrivent, pas en fin de niveau.
    - Permet le pipeline crawl → embed dans execute_url_ingest (asyncio.Queue).
    """

    def __init__(self) -> None:
        # MemoryAdaptiveDispatcher : seul dispatcher crawl4ai supportant stream=True.
        # max_session_permit = nombre de pages en parallèle (équivalent semaphore_count).
        # RateLimiter gère le retry automatique sur 429/503.
        #
        # memory_threshold_percent=99 : évite le deadlock crawl4ai.
        #   Bug connu : quand mémoire > threshold ET tous les slots actifs sont terminés
        #   simultanément, run_urls_stream() entre dans une boucle while sans await →
        #   l'event loop est bloqué indéfiniment. Avec threshold=99, on ne déclenche le
        #   mode "pressure" que si le container est vraiment en OOM imminent.
        # memory_wait_timeout=30 : si on atteint quand même le threshold, on lève
        #   MemoryError après 30s (vs 600s par défaut), ce qui termine proprement l'ingest.
        self._dispatcher = MemoryAdaptiveDispatcher(
            max_session_permit=settings.crawl_max_concurrent,
            memory_threshold_percent=99.0,
            memory_wait_timeout=30.0,
            rate_limiter=RateLimiter(
                base_delay=(0.0, 0.3),
                max_delay=15.0,
                max_retries=2,
                rate_limit_codes=[429, 503],
            ),
        )

    async def crawl_stream(
        self,
        url: str,
        depth: int = 1,
        on_progress=None,
        _out_stats: dict | None = None,
        skip_urls: set[str] | None = None,
    ) -> AsyncGenerator[tuple[str, str, str], None]:
        """
        Async generator: yields (page_url, markdown, title) dès que chaque page est prête.

        Utilise arun_many(stream=True) par niveau BFS — les résultats arrivent en continu
        dès qu'une page est crawlée, sans attendre la fin du niveau. Cela permet à
        execute_url_ingest de commencer l'embedding immédiatement.

        Les stats finales sont écrites dans _out_stats (dict mutable) en fin de crawl.

        skip_urls: set d'URLs déjà indexées à ignorer (checkpoint/resume).
        Ces URLs sont pré-injectées dans le set visited pour que le BFS les saute.
        """
        max_urls = (
            settings.crawl_max_urls_depth1
            if depth == 1
            else settings.crawl_max_urls_depth2
        )
        max_bytes = settings.crawl_max_content_mb * 1024 * 1024
        base_domain = urlparse(url).netloc

        # Pré-peupler visited avec les URLs déjà indexées (resume)
        visited: set[str] = set()
        if skip_urls:
            for u in skip_urls:
                visited.add(_normalize_url(u))
            logger.info("crawl_stream_resume", skipped=len(visited))
        total_bytes = 0
        content_limit_reached = False
        pages_crawled = 0
        failed_pages = 0
        url_to_html_title: dict[str, str] = {}

        current_level = [url]

        async with AsyncWebCrawler(config=_BROWSER_CTX) as crawler:
            for current_depth in range(depth + 1):
                if not current_level or len(visited) >= max_urls or content_limit_reached:
                    break

                to_fetch: list[str] = []
                for u in current_level:
                    norm = _normalize_url(u)
                    if norm not in visited and len(visited) + len(to_fetch) < max_urls:
                        visited.add(norm)
                        to_fetch.append(u)

                if not to_fetch:
                    break

                next_level: list[str] = []

                # ---- Pass 1 : LXML statique (stream=True) ----
                # arun_many soumet tous les URLs en parallèle (jusqu'à semaphore_count).
                # Les résultats sont yielded dès qu'ils arrivent — pas en fin de batch.
                # try/except wrappé autour du async for entier : certaines URLs déclenchent
                # une ResponseHandlingException dans crawl4ai (redirections complexes,
                # encodages invalides, etc.). On loggue + on continue plutôt que de tuer
                # tout le job pour une seule page défectueuse.
                fallback_urls: list[str] = []

                try:
                    async for result in await crawler.arun_many(
                        to_fetch, config=_STATIC_CFG, dispatcher=self._dispatcher
                    ):
                        page_url = result.url
                        if not result.success:
                            logger.warning(
                                "crawl_page_skip",
                                url=page_url,
                                status=result.status_code,
                                error=result.error_message,
                            )
                            failed_pages += 1
                            continue

                        md = result.markdown.fit_markdown if result.markdown else ""

                        # Contenu trop sparse → queue pour fallback Playwright
                        if len(md) < _JS_FALLBACK_THRESHOLD:
                            logger.info("crawl_js_fallback_queued", url=page_url, chars=len(md))
                            fallback_urls.append(page_url)
                            continue

                        if not md.strip():
                            failed_pages += 1
                            continue

                        title = (result.metadata or {}).get("title", "") or urlparse(page_url).netloc
                        links = _extract_links(result)

                        if current_depth < depth:
                            for link in links:
                                norm_link = _normalize_url(link)
                                if (
                                    norm_link not in visited
                                    and _is_crawlable_url(link, base_domain)
                                    and len(next_level) < max_urls
                                ):
                                    next_level.append(link)

                        page_bytes = len(md.encode())
                        total_bytes += page_bytes
                        pages_crawled += 1
                        url_to_html_title[page_url] = title
                        logger.debug("crawl_page_ok", url=page_url, chars=len(md))

                        yield page_url, md, title

                        # Progress update après chaque page (plus granulaire que par niveau)
                        if on_progress is not None:
                            try:
                                pages_detected = max(pages_crawled, len(visited))
                                await on_progress(pages_crawled, pages_detected)
                            except Exception:
                                pass

                        if total_bytes > max_bytes:
                            logger.warning(
                                "crawl_content_limit_reached",
                                mb=settings.crawl_max_content_mb,
                            )
                            content_limit_reached = True
                            break

                except Exception as exc:
                    logger.warning(
                        "crawl_arun_many_error",
                        pass_=1,
                        depth=current_depth,
                        error_type=type(exc).__name__,
                        error=str(exc),
                    )
                    failed_pages += len(to_fetch) - pages_crawled

                # ---- Pass 2 : Playwright fallback pour pages sparse (stream=True) ----
                if fallback_urls and not content_limit_reached:
                    try:
                        async for result in await crawler.arun_many(
                            fallback_urls, config=_BROWSER_CFG, dispatcher=self._dispatcher
                        ):
                            page_url = result.url
                            if not result.success or not result.markdown:
                                failed_pages += 1
                                continue

                            md = result.markdown.fit_markdown or ""
                            if not md.strip():
                                failed_pages += 1
                                continue

                            title = (result.metadata or {}).get("title", "") or urlparse(page_url).netloc
                            links = _extract_links(result)

                            if current_depth < depth:
                                for link in links:
                                    norm_link = _normalize_url(link)
                                    if (
                                        norm_link not in visited
                                        and _is_crawlable_url(link, base_domain)
                                        and len(next_level) < max_urls
                                    ):
                                        next_level.append(link)

                            page_bytes = len(md.encode())
                            total_bytes += page_bytes
                            pages_crawled += 1
                            url_to_html_title[page_url] = title
                            logger.debug("crawl_js_fallback_ok", url=page_url, chars=len(md))

                            yield page_url, md, title

                            if on_progress is not None:
                                try:
                                    pages_detected = max(pages_crawled, len(visited))
                                    await on_progress(pages_crawled, pages_detected)
                                except Exception:
                                    pass

                            if total_bytes > max_bytes:
                                logger.warning(
                                    "crawl_content_limit_reached",
                                    mb=settings.crawl_max_content_mb,
                                )
                                content_limit_reached = True
                                break

                    except Exception as exc:
                        logger.warning(
                            "crawl_arun_many_error",
                            pass_=2,
                            depth=current_depth,
                            error_type=type(exc).__name__,
                            error=str(exc),
                        )

                    # Pages fallback non yielded (success=False, empty content) → failed
                    yielded_fallback = set(fallback_urls) & set(url_to_html_title)
                    failed_pages += len(set(fallback_urls) - yielded_fallback)

                if content_limit_reached:
                    break

                current_level = next_level

        pages_detected = max(pages_crawled, len(visited))
        logger.info(
            "crawl_done",
            url=url,
            pages_crawled=pages_crawled,
            failed_pages=failed_pages,
        )

        if _out_stats is not None:
            _out_stats.update({
                "pages_crawled": pages_crawled,
                "pages_detected": pages_detected,
                "url_to_html_title": url_to_html_title,
                "failed_pages": failed_pages,
            })

    async def crawl(
        self,
        url: str,
        depth: int = 1,
        on_progress=None,
    ) -> tuple[list[Chunk], int, int, dict[str, str], int]:
        """
        BFS crawl jusqu'à `depth` niveaux depuis `url`.
        Wraps crawl_stream() — conserve l'API legacy pour les tests et réingestion.

        Returns (chunks, pages_crawled, pages_detected, url_to_html_title, failed_pages).
        Chunk.title = URL exacte de la page (pour traçabilité Qdrant).
        """
        chunks: list[Chunk] = []
        out_stats: dict = {}
        position = 0

        async for page_url, md, _title in self.crawl_stream(
            url, depth=depth, on_progress=on_progress, _out_stats=out_stats
        ):
            chunks.append(Chunk(text=md, title=page_url, position=position))
            position += 1

        return (
            chunks,
            out_stats.get("pages_crawled", len(chunks)),
            out_stats.get("pages_detected", len(chunks)),
            out_stats.get("url_to_html_title", {}),
            out_stats.get("failed_pages", 0),
        )

    async def get_test_query(self, chunks: list[Chunk]) -> str:
        """
        Generates a test query from the first chunks.
        Looks for an interrogative sentence; falls back to domain name.
        """
        for chunk in chunks[:5]:
            sentences = chunk.text.split(".")
            for sentence in sentences:
                stripped = sentence.strip()
                if "?" in stripped and len(stripped) > 20:
                    return stripped[:200]

        if chunks:
            domain = urlparse(chunks[0].title).netloc
            return f"Qu'est-ce que {domain} ?"

        return "Comment utiliser cette documentation ?"
