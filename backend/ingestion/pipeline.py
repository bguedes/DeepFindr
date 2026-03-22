"""
Ingestion pipeline — orchestrateur principal (FR-01–08)
Réciproque du endpoint POST /sources.
Implémenté dans Stories 2.1 (fichiers locaux), 2.2 (URLs), 2.3 (GitHub).

Flux :
Sources → Docling/Scrapling/GitHub → Chunker → Embeddings (nomic-embed-text)
        → Qdrant upsert (dense 768d + sparse SPLADE)
        → SQLite metadata (source_id, status, chunks_count, quality_score)
"""
import asyncio
import uuid
from datetime import UTC, datetime
from pathlib import Path

import structlog
from fastembed import SparseTextEmbedding, TextEmbedding
from sqlalchemy import select

from config import settings
from db import async_session
from ingestion.chunker import MIN_CHUNK_LENGTH, chunk_documents, chunk_fixed_size, chunk_markdown
from ingestion.deduplication import check_duplicate, compute_file_hash, compute_repo_hash, compute_url_hash
from ingestion.docling_parser import Chunk, DoclingParser, UnsupportedFormatError
from ingestion.github_connector import GitHubConnector, parse_github_url
from ingestion.web_scraper import WebScraper
from models.source import Source
from rag.qdrant_client import qdrant_manager

logger = structlog.get_logger(__name__)

# Lazy-initialized embedding models (chargés une seule fois)
_sparse_model: SparseTextEmbedding | None = None
_dense_model: TextEmbedding | None = None

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "have", "not",
    "are", "was", "will", "you", "but", "can", "all", "one", "les", "des",
    "est", "une", "dans", "sur", "par", "qui", "que", "avec", "pour",
}


def _get_sparse_model() -> SparseTextEmbedding:
    global _sparse_model
    if _sparse_model is None:
        _sparse_model = SparseTextEmbedding(model_name="prithvida/Splade_PP_en_v1")
    return _sparse_model


def _get_dense_model() -> TextEmbedding:
    global _dense_model
    if _dense_model is None:
        _dense_model = TextEmbedding(model_name="nomic-ai/nomic-embed-text-v1")
    return _dense_model


async def embed_dense(text: str) -> list[float]:
    """
    Embed localement via fastembed nomic-embed-text-v1 (768d, cosine).
    Tourne dans le backend Docker — indépendant d'Ollama/LM Studio.
    Ollama et LM Studio sont réservés au LLM (chat/génération de texte).
    """
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _embed_dense_sync, text)


def _embed_dense_sync(text: str) -> list[float]:
    model = _get_dense_model()
    embeddings = list(model.embed([text]))
    return embeddings[0].tolist()


async def embed_dense_batch(texts: list[str]) -> list[list[float]]:
    """
    Batch embedding dense — traite une liste de textes en un seul appel ONNX.
    Beaucoup plus rapide que N appels embed_dense séquentiels (amortit le coût
    du modèle et exploite le batch inference d'onnxruntime).
    """
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _embed_dense_batch_sync, texts)


def _embed_dense_batch_sync(texts: list[str]) -> list[list[float]]:
    model = _get_dense_model()
    return [v.tolist() for v in model.embed(texts)]


def embed_sparse(text: str) -> tuple[list[int], list[float]]:
    """Embed sparse via SPLADE fastembed."""
    model = _get_sparse_model()
    embeddings = list(model.embed([text]))
    sparse_vec = embeddings[0]
    return sparse_vec.indices.tolist(), sparse_vec.values.tolist()


async def embed_sparse_batch(texts: list[str]) -> list[tuple[list[int], list[float]]]:
    """
    Batch embedding sparse — traite une liste de textes en un seul appel SPLADE.
    Retourne une liste de (indices, values) pour chaque texte.
    Tourne dans un thread (run_in_executor) pour ne pas bloquer l'event loop.
    """
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, _embed_sparse_batch_sync, texts)


def _embed_sparse_batch_sync(texts: list[str]) -> list[tuple[list[int], list[float]]]:
    model = _get_sparse_model()
    return [
        (emb.indices.tolist(), emb.values.tolist())
        for emb in model.embed(texts)
    ]


def suggest_tags(text: str) -> list[str]:
    """
    Suggère des tags basés sur les mots-clés fréquents du texte.
    Retourne jusqu'à 5 suggestions.
    """
    words = text.lower().split()
    freq: dict[str, int] = {}
    for w in words:
        # Nettoyer la ponctuation, garder lettres/chiffres
        clean = "".join(c for c in w if c.isalnum())
        if len(clean) >= 3 and clean not in STOPWORDS:
            freq[clean] = freq.get(clean, 0) + 1

    # Trier par fréquence, capitaliser
    sorted_words = sorted(freq.items(), key=lambda x: x[1], reverse=True)
    return [w.capitalize() for w, _ in sorted_words[:5]]


async def calculate_quality_score(
    chunks: list[Chunk],
    source_id: str,
) -> float:
    """
    quality_score = round((0.6 × valid_ratio + 0.4 × test_score) × 10, 1)
    valid_ratio = chunks avec len(text) > MIN_CHUNK_LENGTH / total
    test_score  = score Qdrant top-1 pour test query auto-générée
    """
    if not chunks:
        return 0.0

    valid_count = sum(1 for c in chunks if len(c.text) > MIN_CHUNK_LENGTH)
    valid_ratio = valid_count / len(chunks)

    test_score = 0.0
    try:
        # Utiliser le premier chunk comme test query
        test_query_text = chunks[0].text[:200]
        query_dense = await embed_dense(test_query_text)
        results = await qdrant_manager.search_by_source(
            source_id=source_id,
            query_vector=query_dense,
            limit=1,
        )
        if results:
            test_score = float(results[0]["score"])
    except Exception as e:
        logger.warning("quality_score_test_query_failed", error=str(e))

    score = round((0.6 * valid_ratio + 0.4 * test_score) * 10, 1)
    return max(0.0, min(10.0, score))


async def ingest_file(file_path: str, tags: list[str] | None = None, bucket_id: str | None = None) -> dict:
    """
    Ingère un fichier local via Docling (PDF, DOCX, PPTX, MD).
    Returns: {source_id, name, type, chunks_count, quality_score, ingested_at,
              suggested_tags, already_exists, bucket_id}
    Raises: UnsupportedFormatError si format non supporté.
    Raises: RuntimeError si Docling échoue.
    """
    path = Path(file_path)
    ext = path.suffix.lower().lstrip(".")
    name = path.name
    tags = tags or []

    # 1. Vérifier format supporté (via DoclingParser)
    parser = DoclingParser()
    # La vérification de l'extension se fait dans parser.parse() — UnsupportedFormatError levée

    # 2. Hash + déduplication
    file_hash = compute_file_hash(file_path)

    async with async_session() as session:
        existing = await check_duplicate(file_hash, session)
        if existing:
            logger.info("ingest_duplicate_detected", name=name, source_id=existing.id)
            return {
                "source_id": existing.id,
                "name": existing.name,
                "type": existing.type,
                "chunks_count": existing.chunks_count,
                "quality_score": existing.quality_score or 0.0,
                "ingested_at": existing.ingested_at,
                "suggested_tags": [],
                "already_exists": True,
                "bucket_id": existing.bucket_id,
            }

        # 3. Créer Source SQLite avec status 'ingesting'
        source_id = str(uuid.uuid4())
        now = datetime.now(UTC)
        source = Source(
            id=source_id,
            name=name,
            type=ext,
            url=None,
            ingested_at=now,
            chunks_count=0,
            quality_score=None,
            tags=tags,
            hash=file_hash,
            status="ingesting",
            bucket_id=bucket_id,
        )
        session.add(source)
        await session.commit()

        try:
            # 4. Parser via Docling (dans un thread pour ne pas bloquer l'event loop)
            raw_chunks = await asyncio.to_thread(parser.parse, file_path)

            # 5. Chunker structurel
            chunks = chunk_documents(raw_chunks)
            if not chunks:
                raise RuntimeError("Aucun chunk valide extrait du document")

            # 6-7. Embeddings dense + sparse + upsert Qdrant
            ingested_at_iso = now.isoformat()
            qdrant_chunks = []

            for chunk in chunks:
                dense = await embed_dense(chunk.text)
                sparse_indices, sparse_values = embed_sparse(chunk.text)
                qdrant_chunks.append({
                    "id": str(uuid.uuid4()),
                    "dense": dense,
                    "sparse_indices": sparse_indices,
                    "sparse_values": sparse_values,
                    "payload": {
                        "source_id": source_id,
                        "title": chunk.title or "",
                        "text": chunk.text,
                        "ingestion_date": ingested_at_iso,
                        "tags": tags,
                        "type": ext,
                        "bucket_id": bucket_id,
                    },
                })

            await qdrant_manager.upsert_chunks(qdrant_chunks)

            # 8. Quality score
            quality_score = await calculate_quality_score(chunks, source_id)

            # 9. Tag suggestion
            full_text = " ".join(c.text for c in chunks[:5])
            suggested = suggest_tags(full_text)

            # 10. Mettre à jour SQLite
            await session.refresh(source)
            source.status = "ready"
            source.chunks_count = len(chunks)
            source.quality_score = quality_score
            source.tags = tags
            await session.commit()

            logger.info(
                "ingest_file_done",
                name=name,
                source_id=source_id,
                chunks=len(chunks),
                quality_score=quality_score,
            )

            return {
                "source_id": source_id,
                "name": name,
                "type": ext,
                "chunks_count": len(chunks),
                "quality_score": quality_score,
                "ingested_at": now,
                "suggested_tags": suggested,
                "already_exists": False,
                "bucket_id": bucket_id,
            }

        except Exception as e:
            # Marquer la source en erreur en cas d'échec
            await session.refresh(source)
            source.status = "error"
            await session.commit()
            logger.error("ingest_file_failed", name=name, error=str(e))
            raise


def suggest_tags_url(chunks: list[Chunk], domain: str) -> list[str]:
    """
    Suggère des tags pour une source URL.
    Extrait la marque depuis le domaine + mots-clés fréquents du contenu.
    Retourne jusqu'à 5 suggestions.
    """
    tags: list[str] = []

    # Marque depuis domaine (ex: "docs.python.org" → "Python")
    parts = domain.lower().split(".")
    # Exclure TLD courants et "www", "docs", "blog", etc.
    noise = {"www", "docs", "blog", "dev", "api", "com", "org", "net", "io", "fr", "co", "uk"}
    brand_parts = [p for p in parts if p not in noise and len(p) > 2]
    if brand_parts:
        tags.append(brand_parts[0].capitalize())

    # Mots-clés fréquents sur les 5 premiers chunks
    full_text = " ".join(c.text for c in chunks[:5])
    words = full_text.lower().split()
    freq: dict[str, int] = {}
    for w in words:
        clean = "".join(c for c in w if c.isalnum())
        if len(clean) >= 3 and clean not in STOPWORDS:
            freq[clean] = freq.get(clean, 0) + 1

    sorted_words = sorted(freq.items(), key=lambda x: x[1], reverse=True)
    for word, _ in sorted_words:
        candidate = word.capitalize()
        if candidate not in tags:
            tags.append(candidate)
        if len(tags) >= 5:
            break

    return tags


async def calculate_quality_score_url(
    chunks: list[Chunk],
    source_id: str,
    pages_crawled: int,
    pages_detected: int,
    test_query: str,
) -> float:
    """
    quality_score_url = round(
        (0.5 × coverage_ratio + 0.3 × content_density + 0.2 × test_score) × 10, 1
    )
    coverage_ratio  = pages_crawled / pages_detected (proportion de pages obtenues)
    content_density = chunks valides (> MIN_CHUNK_LENGTH) / total chunks
    test_score      = score Qdrant top-1 pour la requête de test auto-générée
    """
    if not chunks:
        return 0.0

    coverage_ratio = pages_crawled / max(pages_detected, 1)
    valid_count = sum(1 for c in chunks if len(c.text) > MIN_CHUNK_LENGTH)
    content_density = valid_count / len(chunks)

    test_score = 0.0
    try:
        query_dense = await embed_dense(test_query[:200])
        results = await qdrant_manager.search_by_source(
            source_id=source_id,
            query_vector=query_dense,
            limit=1,
        )
        if results:
            test_score = float(results[0]["score"])
    except Exception as e:
        logger.warning("quality_score_url_test_query_failed", error=str(e))

    score = round(
        (0.5 * coverage_ratio + 0.3 * content_density + 0.2 * test_score) * 10, 1
    )
    return max(0.0, min(10.0, score))


async def prepare_url_source(
    url: str, tags: list[str], bucket_id: str | None
) -> dict:
    """
    Validate URL, check duplicates, create Source record (status='crawling').
    Returns immediately — call execute_url_ingest() as background task to complete.
    Returns: {source_id, name, type, ingested_at, already_exists, bucket_id, ...}
    Raises: ValueError si URL invalide.
    """
    from urllib.parse import urlparse

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"URL invalide ou schéme non supporté : {url}")

    domain = parsed.netloc
    tags = tags or []
    url_hash = compute_url_hash(url)

    async with async_session() as session:
        existing = await check_duplicate(url_hash, session)
        if existing:
            logger.info("ingest_url_duplicate_detected", url=url, source_id=existing.id)
            return {
                "source_id": existing.id,
                "name": existing.name,
                "type": existing.type,
                "chunks_count": existing.chunks_count,
                "pages_crawled": 0,
                "pages_detected": 0,
                "quality_score": existing.quality_score or 0.0,
                "ingested_at": existing.ingested_at,
                "suggested_tags": [],
                "already_exists": True,
                "test_query": "",
                "bucket_id": existing.bucket_id,
            }

        source_id = str(uuid.uuid4())
        now = datetime.now(UTC)
        source = Source(
            id=source_id,
            name=domain,
            type="url",
            url=url,
            ingested_at=now,
            chunks_count=0,
            quality_score=None,
            tags=tags,
            hash=url_hash,
            status="crawling",
            bucket_id=bucket_id,
        )
        session.add(source)
        await session.commit()

    logger.info("ingest_url_prepared", url=url, source_id=source_id)
    return {
        "source_id": source_id,
        "name": domain,
        "type": "url",
        "chunks_count": 0,
        "pages_crawled": 0,
        "pages_detected": 0,
        "quality_score": 0.0,
        "ingested_at": now,
        "suggested_tags": [],
        "already_exists": False,
        "test_query": "",
        "bucket_id": bucket_id,
        "_now": now,  # internal — passed to execute_url_ingest
    }


def _compute_sections(urls: list[str]) -> list[dict]:
    """
    Groupe les URLs crawlées par préfixe de chemin (profondeur 3).
    Retourne les sections triées par nombre de pages décroissant (top 30).
    Ex: /en-us/iaas/Content/Network/* → section "en-us/iaas/Content"
    """
    from collections import defaultdict
    from urllib.parse import urlparse

    section_counts: dict[str, int] = defaultdict(int)
    for url in urls:
        parts = [p for p in urlparse(url).path.split("/") if p]
        section = "/".join(parts[:3]) if len(parts) >= 3 else "/".join(parts) or "/"
        section_counts[section] += 1
    return [
        {"section": k, "count": v}
        for k, v in sorted(section_counts.items(), key=lambda x: -x[1])[:30]
    ]


async def execute_url_ingest(
    source_id: str,
    url: str,
    depth: int,
    tags: list[str],
    bucket_id: str | None,
    now: datetime,
    resume: bool = False,
) -> None:
    """
    Crawl + embed + Qdrant upsert + quality score for a URL source.
    Designed to run as asyncio.create_task() — updates Source status in DB on completion or error.

    resume=True : checkpoint/resume mode — interroge Qdrant pour les URLs déjà indexées
    et les saute pendant le crawl BFS. Permet d'indexer des gros sites en plusieurs passes.

    Architecture pipeline (crawl → embed en parallèle) :
    - Producer : crawl_stream() yielde chaque page dès qu'elle est crawlée → asyncio.Queue
    - Consumer : dépile les pages, chunk, embed (batch), upsert Qdrant
    - Les deux tournent en parallèle via asyncio.gather()
    - Pendant qu'embed_dense_batch() tourne dans un thread, crawl4ai continue de crawler
    - Résultat : les premiers chunks apparaissent dans l'UI bien avant la fin du crawl
    """
    import time
    from urllib.parse import urlparse

    domain = urlparse(url).netloc
    tags = tags or []

    # Max chars passed to embedding models — keeps onnxruntime memory bounded.
    # 4000 chars ≈ 1000 tokens, covers a full 512-word chunk (~3000 chars).
    EMBED_MAX_CHARS = 4000
    # Max chunks per ONNX call — large batches trigger a fatal exit(0) in onnxruntime
    # that bypasses Python exception handling. 4 is conservative enough even for long texts.
    EMBED_BATCH_SIZE = 4
    # Max chunks kept per page — prevents onnxruntime memory accumulation on unusually
    # long pages (e.g. 143 chunks). The first MAX_CHUNKS_PER_PAGE chunks are kept;
    # the rest are dropped (still yields useful content for most doc pages).
    MAX_CHUNKS_PER_PAGE = 60

    async with async_session() as session:
        try:
            scraper = WebScraper()
            crawl_start = time.monotonic()

            # ---- Checkpoint/resume : récupérer les URLs déjà indexées ----
            skip_urls: set[str] | None = None
            resume_chunks = 0
            if resume:
                skip_urls = await qdrant_manager.get_indexed_urls(source_id)
                # Lire le chunks_count existant pour continuer le compteur
                async with async_session() as resume_session:
                    src = await resume_session.get(Source, source_id)
                    if src:
                        resume_chunks = src.chunks_count or 0
                logger.info(
                    "crawl_resume_start",
                    source_id=source_id,
                    already_indexed_urls=len(skip_urls),
                    existing_chunks=resume_chunks,
                )

            # ---- Shared state between producer and consumer ----
            crawl_stats: dict = {}
            page_queue: asyncio.Queue[tuple[str, str, str] | None] = asyncio.Queue(maxsize=50)
            ingested_at_iso = now.isoformat()

            total_upserted = resume_chunks
            total_chunk_count = 0
            valid_chunk_count = 0
            test_query_chunks: list[Chunk] = []   # first 5 pages for test query + tag suggestion

            async def _on_crawl_progress(crawled: int, detected: int) -> None:
                """Update pages_crawled / pages_detected in DB after each page (stream=True)."""
                try:
                    async with async_session() as prog_session:
                        src = await prog_session.get(Source, source_id)
                        if src and src.status == "crawling":
                            src.pages_crawled = crawled
                            src.pages_detected = detected
                            await prog_session.commit()
                            logger.debug("crawl_progress", source_id=source_id, crawled=crawled, detected=detected)
                except Exception as e:
                    logger.warning("crawl_progress_update_failed", error=str(e))

            # ---- Producer : crawl_stream → queue ----
            async def _crawl_producer() -> None:
                try:
                    async for page_url, md, title in scraper.crawl_stream(
                        url,
                        depth=depth,
                        on_progress=_on_crawl_progress,
                        _out_stats=crawl_stats,
                        skip_urls=skip_urls,
                    ):
                        await page_queue.put((page_url, md, title))
                finally:
                    await page_queue.put(None)  # sentinel

            # ---- Consumer : queue → chunk → embed batch → upsert ----
            async def _embed_consumer() -> None:
                nonlocal total_upserted, total_chunk_count, valid_chunk_count

                while True:
                    item = await page_queue.get()
                    if item is None:
                        break

                    page_url, text, page_title = item

                    # Collect first 5 pages for test query + tag suggestion
                    if len(test_query_chunks) < 5:
                        test_query_chunks.append(Chunk(text=text, title=page_url, position=0))

                    # Filter out tokens > 50 chars (minified JS/CSS, base64, JSON schemas).
                    # Process line by line to preserve Markdown structure (headings, tables, lists).
                    lines = text.splitlines()
                    total_words = 0
                    kept_words = 0
                    filtered_lines: list[str] = []
                    for line in lines:
                        lwords = line.split()
                        total_words += len(lwords)
                        kept = [w for w in lwords if len(w) <= 50]
                        kept_words += len(kept)
                        filtered_lines.append(" ".join(kept))
                    if total_words > 0 and kept_words / total_words < 0.5:
                        logger.warning(
                            "embed_page_skipped_encoded",
                            url=page_url,
                            total_words=total_words,
                            kept_words=kept_words,
                        )
                        continue
                    text = "\n".join(filtered_lines)

                    page_fixed_chunks = chunk_markdown(text)
                    if not page_fixed_chunks:
                        continue

                    if len(page_fixed_chunks) > MAX_CHUNKS_PER_PAGE:
                        logger.warning(
                            "embed_page_truncated",
                            url=page_url,
                            original=len(page_fixed_chunks),
                            kept=MAX_CHUNKS_PER_PAGE,
                        )
                        page_fixed_chunks = page_fixed_chunks[:MAX_CHUNKS_PER_PAGE]

                    total_chunk_count += len(page_fixed_chunks)
                    valid_chunk_count += sum(
                        1 for c in page_fixed_chunks if len(c.text) > MIN_CHUNK_LENGTH
                    )

                    logger.debug(
                        "embed_page_start",
                        url=page_url,
                        chunks=len(page_fixed_chunks),
                        total_so_far=total_upserted,
                        text_len=len(text),
                    )

                    # Embed in sub-batches to avoid onnxruntime fatal exit(0) on large pages.
                    # Pages with many chunks (e.g. 30) must be split — a single ONNX call
                    # with > ~10 chunks causes an unrecoverable crash in the C runtime.
                    embed_texts = [c.text[:EMBED_MAX_CHARS] for c in page_fixed_chunks]
                    dense_vectors: list[list[float]] = []
                    sparse_results: list[tuple[list[int], list[float]]] = []
                    for _bi in range(0, len(embed_texts), EMBED_BATCH_SIZE):
                        _sub = embed_texts[_bi:_bi + EMBED_BATCH_SIZE]
                        dense_vectors.extend(await embed_dense_batch(_sub))
                        sparse_results.extend(await embed_sparse_batch(_sub))

                    url_to_html_title = crawl_stats.get("url_to_html_title", {})
                    qdrant_chunks = [
                        {
                            "id": str(uuid.uuid4()),
                            "dense": dense_vectors[i],
                            "sparse_indices": sparse_results[i][0],
                            "sparse_values": sparse_results[i][1],
                            "payload": {
                                "source_id": source_id,
                                "url_source": url,
                                "url_page": page_url,
                                "page_title": url_to_html_title.get(page_url, page_title),
                                "text": page_fixed_chunks[i].text,
                                "ingestion_date": ingested_at_iso,
                                "tags": tags,
                                "type": "url",
                                "bucket_id": bucket_id,
                            },
                        }
                        for i in range(len(page_fixed_chunks))
                    ]

                    await qdrant_manager.upsert_chunks(qdrant_chunks)
                    total_upserted += len(qdrant_chunks)

                    # Update chunks_count après chaque page (live progress + crash resilience)
                    async with async_session() as prog_session:
                        src = await prog_session.get(Source, source_id)
                        if src:
                            src.chunks_count = total_upserted
                            await prog_session.commit()

            # ---- Run producer + consumer concurrently ----
            timed_out = False
            try:
                await asyncio.wait_for(
                    asyncio.gather(_crawl_producer(), _embed_consumer()),
                    timeout=settings.crawl_timeout_global,
                )
            except asyncio.TimeoutError:
                # Timeout = crawl partiel — les chunks déjà indexés sont utilisables.
                # On log un warning et on continue vers la finalisation (status="ready").
                timed_out = True
                logger.warning(
                    "crawl_timeout_partial",
                    url=url,
                    source_id=source_id,
                    timeout_s=settings.crawl_timeout_global,
                    chunks_indexed=total_upserted,
                    pages_crawled=total_upserted,
                )

            crawl_duration_s = int(time.monotonic() - crawl_start)
            pages_crawled = crawl_stats.get("pages_crawled", 0)
            pages_detected = crawl_stats.get("pages_detected", 0)
            url_to_html_title = crawl_stats.get("url_to_html_title", {})
            failed_pages = crawl_stats.get("failed_pages", 0)

            # En cas de timeout partiel avec chunks déjà indexés, on saute les checks
            # de couverture (normal qu'elle soit incomplète sur un site de 3000+ pages).
            if not timed_out or total_upserted == 0:
                if pages_crawled == 0:
                    raise RuntimeError(f"Aucun contenu crawlé depuis {url}")

                if pages_detected > 0 and pages_crawled / pages_detected < 0.2:
                    raise RuntimeError(
                        f"Taux d'échec trop élevé : {pages_crawled}/{pages_detected} pages"
                    )

                if total_upserted == 0:
                    raise RuntimeError("Aucun chunk valide extrait du contenu crawlé")

            sections = _compute_sections(list(url_to_html_title.keys()))
            test_query = await scraper.get_test_query(test_query_chunks)

            # Quality score
            coverage_ratio = pages_crawled / max(pages_detected, 1)
            content_density = valid_chunk_count / max(total_chunk_count, 1)
            test_score = 0.0
            try:
                query_dense = await embed_dense(test_query[:200])
                results = await qdrant_manager.search_by_source(
                    source_id=source_id, query_vector=query_dense, limit=1
                )
                if results:
                    test_score = float(results[0]["score"])
            except Exception as e:
                logger.warning("quality_score_url_test_query_failed", error=str(e))
            quality_score = max(0.0, min(10.0, round(
                (0.5 * coverage_ratio + 0.3 * content_density + 0.2 * test_score) * 10, 1
            )))

            suggested = suggest_tags_url(test_query_chunks, domain)

            # Update Source record
            source = await session.get(Source, source_id)
            source.status = "ready"
            source.chunks_count = total_upserted
            source.quality_score = quality_score
            source.tags = tags
            source.pages_crawled = pages_crawled
            source.pages_detected = pages_detected
            source.failed_pages = failed_pages
            source.crawl_duration_s = crawl_duration_s
            source.sections = sections
            await session.commit()

            logger.info(
                "execute_url_ingest_done",
                url=url,
                source_id=source_id,
                pages_crawled=pages_crawled,
                failed_pages=failed_pages,
                crawl_duration_s=crawl_duration_s,
                sections_count=len(sections),
                chunks=total_upserted,
                quality_score=quality_score,
            )

        except BaseException as e:
            try:
                source = await session.get(Source, source_id)
                if source:
                    # Graceful partial completion: si on a déjà indexé suffisamment
                    # de chunks, sauvegarder comme "ready" au lieu de "error"
                    if total_upserted >= 100:
                        crawl_duration_s = int(time.monotonic() - crawl_start)
                        pages_crawled = crawl_stats.get("pages_crawled", 0)
                        pages_detected = crawl_stats.get("pages_detected", 0)
                        failed_pages = crawl_stats.get("failed_pages", 0)
                        source.status = "ready"
                        source.chunks_count = total_upserted
                        source.pages_crawled = pages_crawled
                        source.pages_detected = pages_detected
                        source.failed_pages = failed_pages
                        source.crawl_duration_s = crawl_duration_s
                        await session.commit()
                        logger.warning(
                            "execute_url_ingest_partial",
                            url=url,
                            source_id=source_id,
                            chunks=total_upserted,
                            pages_crawled=pages_crawled,
                            pages_detected=pages_detected,
                            error=str(e),
                        )
                    else:
                        source.status = "error"
                        await session.commit()
                        logger.error(
                            "execute_url_ingest_failed",
                            url=url,
                            source_id=source_id,
                            error=str(e),
                            error_type=type(e).__name__,
                        )
            except Exception:
                pass
            if not isinstance(e, Exception):
                raise  # re-raise CancelledError / KeyboardInterrupt


async def ingest_url(url: str, depth: int = 1, tags: list[str] | None = None, bucket_id: str | None = None) -> dict:
    """
    Synchronous URL ingestion — used by reingest endpoint.
    For new ingestion from API, prefer prepare_url_source() + asyncio.create_task(execute_url_ingest()).
    """
    result = await prepare_url_source(url, tags or [], bucket_id)
    if result["already_exists"]:
        return result

    now = result.pop("_now")
    await execute_url_ingest(result["source_id"], url, depth, tags or [], bucket_id, now)

    # Re-read final state from DB
    async with async_session() as session:
        source = await session.get(Source, result["source_id"])
        if source:
            result["chunks_count"] = source.chunks_count
            result["quality_score"] = source.quality_score or 0.0
    return result


def suggest_tags_github(chunks: list[Chunk], repo_name: str) -> list[str]:
    """
    Suggère des tags pour une source GitHub.
    Tag depuis repo_name + mots-clés fréquents du contenu.
    Retourne jusqu'à 5 suggestions.
    """
    tags: list[str] = []

    # Tag depuis le nom du repo (ex: "transformers" → "Transformers")
    if repo_name and len(repo_name) >= 2:
        tags.append(repo_name.capitalize())

    # Mots-clés fréquents sur les 5 premiers chunks
    full_text = " ".join(c.text for c in chunks[:5])
    words = full_text.lower().split()
    freq: dict[str, int] = {}
    for w in words:
        clean = "".join(c for c in w if c.isalnum())
        if len(clean) >= 3 and clean not in STOPWORDS:
            freq[clean] = freq.get(clean, 0) + 1

    sorted_words = sorted(freq.items(), key=lambda x: x[1], reverse=True)
    for word, _ in sorted_words:
        candidate = word.capitalize()
        if candidate not in tags:
            tags.append(candidate)
        if len(tags) >= 5:
            break

    return tags


async def ingest_github(repo_url: str, tags: list[str] | None = None, bucket_id: str | None = None) -> dict:
    """
    Ingère un repo GitHub public via PyGitHub.
    Extensions supportées : .md, README, .py, .js, .ts, .java, .go, .rs, .cpp, .c, .sh, .yml, .yaml, .json, .toml
    Exclus : binaires, images, archives, fichiers > 1 Mo
    Returns: {source_id, name, type, chunks_count, files_indexed, quality_score, ingested_at,
              suggested_tags, already_exists, bucket_id}
    Raises: ValueError si URL invalide.
    Raises: PermissionError si repo privé ou introuvable.
    Raises: RuntimeError si fetch échoue ou contenu vide.
    """
    # 1. Valider URL → obtenir owner/repo_name
    owner, repo_name = parse_github_url(repo_url)
    tags = tags or []

    # 2. Hash repo + déduplication
    repo_hash = compute_repo_hash(repo_url)

    async with async_session() as session:
        existing = await check_duplicate(repo_hash, session)
        if existing:
            logger.info("ingest_github_duplicate_detected", repo_url=repo_url, source_id=existing.id)
            return {
                "source_id": existing.id,
                "name": existing.name,
                "type": existing.type,
                "chunks_count": existing.chunks_count,
                "files_indexed": 0,
                "quality_score": existing.quality_score or 0.0,
                "ingested_at": existing.ingested_at,
                "suggested_tags": [],
                "already_exists": True,
                "bucket_id": existing.bucket_id,
            }

        # 3. Créer Source SQLite avec status 'ingesting'
        source_id = str(uuid.uuid4())
        now = datetime.now(UTC)
        source = Source(
            id=source_id,
            name=f"{owner}/{repo_name}",
            type="github",
            url=repo_url,
            ingested_at=now,
            chunks_count=0,
            quality_score=None,
            tags=tags,
            hash=repo_hash,
            status="ingesting",
            bucket_id=bucket_id,
        )
        session.add(source)
        await session.commit()

        try:
            # 4. Récupérer fichiers via GitHubConnector (PyGitHub est synchrone → to_thread)
            connector = GitHubConnector(token=settings.github_token or None)
            file_chunks, files_indexed = await asyncio.to_thread(
                connector.fetch_repo_files, repo_url
            )

            # 5. Vérifier contenu non vide
            if not file_chunks:
                raise RuntimeError(f"Aucun fichier supporté trouvé dans le repo {owner}/{repo_name}")

            # 6. Chunking fixed-size par fichier
            all_chunks: list[Chunk] = []
            file_path_map: list[tuple[Chunk, str]] = []  # (chunk, file_path)
            for file_chunk in file_chunks:
                file_path = file_chunk.title  # title = chemin relatif du fichier
                fixed_chunks = chunk_fixed_size(file_chunk.text)
                for fc in fixed_chunks:
                    all_chunks.append(fc)
                    file_path_map.append((fc, file_path))

            # 7. Vérifier all_chunks non vide
            if not all_chunks:
                raise RuntimeError("Aucun chunk valide extrait des fichiers du repo")

            # 8. Embeddings dense + sparse + upsert Qdrant
            ingested_at_iso = now.isoformat()
            qdrant_chunks = []

            for chunk, file_path in file_path_map:
                dense = await embed_dense(chunk.text)
                sparse_indices, sparse_values = embed_sparse(chunk.text)
                qdrant_chunks.append({
                    "id": str(uuid.uuid4()),
                    "dense": dense,
                    "sparse_indices": sparse_indices,
                    "sparse_values": sparse_values,
                    "payload": {
                        "source_id": source_id,
                        "repo_url": repo_url,
                        "file_path": file_path,
                        "text": chunk.text,
                        "ingestion_date": ingested_at_iso,
                        "tags": tags,
                        "type": "github",
                        "bucket_id": bucket_id,
                    },
                })

            await qdrant_manager.upsert_chunks(qdrant_chunks)

            # 9. Quality score (réutilisation directe Story 2.1)
            quality_score = await calculate_quality_score(all_chunks, source_id)

            # 10. Tag suggestions
            suggested = suggest_tags_github(all_chunks, repo_name)

            # 11. Mettre à jour SQLite
            await session.refresh(source)
            source.status = "ready"
            source.chunks_count = len(all_chunks)
            source.quality_score = quality_score
            source.tags = tags
            await session.commit()

            logger.info(
                "ingest_github_done",
                repo_url=repo_url,
                source_id=source_id,
                files_indexed=files_indexed,
                chunks=len(all_chunks),
                quality_score=quality_score,
            )

            # 12. Retourner dict complet
            return {
                "source_id": source_id,
                "name": f"{owner}/{repo_name}",
                "type": "github",
                "chunks_count": len(all_chunks),
                "files_indexed": files_indexed,
                "quality_score": quality_score,
                "ingested_at": now,
                "suggested_tags": suggested,
                "already_exists": False,
                "bucket_id": bucket_id,
            }

        except Exception as e:
            await session.refresh(source)
            source.status = "error"
            await session.commit()
            logger.error("ingest_github_failed", repo_url=repo_url, error=str(e))
            raise


async def ingest_youtube(url: str, tags: list[str] | None = None, bucket_id: str | None = None) -> dict:
    """
    Ingère une vidéo YouTube via son transcript (sous-titres).
    Aucune clé API requise — utilise youtube-transcript-api.
    Returns: {source_id, name, type, chunks_count, quality_score, ingested_at,
              suggested_tags, already_exists, bucket_id}
    Raises: ValueError si URL invalide, vidéo privée, ou sous-titres indisponibles.
    """
    from ingestion.youtube_scraper import extract_video_id, fetch_youtube_video

    tags = tags or []

    # 1. Valider l'URL et extraire le video_id
    video_id = extract_video_id(url)
    if not video_id:
        raise ValueError(f"Invalid YouTube URL: {url}")

    canonical_url = f"https://www.youtube.com/watch?v={video_id}"
    url_hash = compute_url_hash(canonical_url)

    async with async_session() as session:
        # 2. Déduplication par hash URL
        existing = await check_duplicate(url_hash, session)
        if existing:
            logger.info("ingest_youtube_duplicate", url=canonical_url, source_id=existing.id)
            return {
                "source_id": existing.id,
                "name": existing.name,
                "type": "youtube",
                "chunks_count": existing.chunks_count,
                "quality_score": existing.quality_score or 0.0,
                "ingested_at": existing.ingested_at,
                "suggested_tags": [],
                "already_exists": True,
                "bucket_id": existing.bucket_id,
            }

        # 3. Créer Source SQLite status='ingesting'
        source_id = str(uuid.uuid4())
        now = datetime.now(UTC)
        source = Source(
            id=source_id,
            name=f"YouTube: {video_id}",  # Temporary name, updated after metadata fetch
            type="youtube",
            url=canonical_url,
            ingested_at=now,
            chunks_count=0,
            quality_score=None,
            tags=tags,
            hash=url_hash,
            status="ingesting",
            bucket_id=bucket_id,
        )
        session.add(source)
        await session.commit()

        try:
            # 4. Fetch transcript + metadata
            video = await fetch_youtube_video(canonical_url)

            # Update name to proper title
            source_name = f"{video.title} — {video.channel}"
            await session.refresh(source)
            source.name = source_name
            await session.commit()

            # 5. Chunk transcript (fixed-size, same as web/GitHub)
            chunks = chunk_fixed_size(video.transcript, chunk_size=400, overlap=40)
            if not chunks:
                raise RuntimeError("Transcript yielded no valid chunks")

            # 6-7. Embed + upsert Qdrant
            ingested_at_iso = now.isoformat()
            qdrant_chunks = []
            for chunk in chunks:
                dense = await embed_dense(chunk.text)
                sparse_indices, sparse_values = embed_sparse(chunk.text)
                qdrant_chunks.append({
                    "id": str(uuid.uuid4()),
                    "dense": dense,
                    "sparse_indices": sparse_indices,
                    "sparse_values": sparse_values,
                    "payload": {
                        "source_id": source_id,
                        "title": video.title,
                        "channel": video.channel,
                        "video_id": video.video_id,
                        "text": chunk.text,
                        "ingestion_date": ingested_at_iso,
                        "tags": tags,
                        "type": "youtube",
                        "bucket_id": bucket_id,
                    },
                })

            await qdrant_manager.upsert_chunks(qdrant_chunks)

            # 8. Quality score
            quality_score = await calculate_quality_score(chunks, source_id)

            # 9. Tag suggestion from transcript sample
            sample_text = " ".join(c.text for c in chunks[:5])
            suggested = suggest_tags(sample_text)

            # 10. Finalise SQLite
            await session.refresh(source)
            source.status = "ready"
            source.chunks_count = len(chunks)
            source.quality_score = quality_score
            source.tags = tags
            await session.commit()

            logger.info(
                "ingest_youtube_done",
                video_id=video.video_id,
                title=video.title,
                source_id=source_id,
                chunks=len(chunks),
                quality_score=quality_score,
            )
            return {
                "source_id": source_id,
                "name": source_name,
                "type": "youtube",
                "chunks_count": len(chunks),
                "quality_score": quality_score,
                "ingested_at": now,
                "suggested_tags": suggested,
                "already_exists": False,
                "bucket_id": bucket_id,
            }

        except Exception as e:
            await session.refresh(source)
            source.status = "error"
            await session.commit()
            logger.error("ingest_youtube_failed", url=url, error=str(e))
            raise
