"""
Qdrant client wrapper — seul point d'accès Qdrant (architecture boundary 3)
Jamais : accès Qdrant direct depuis routes ou ingestion pipeline — toujours via ce module
Implémenté dans Story 2.1 (collection setup + upsert) et Story 3.1 (hybrid search)
"""
import structlog
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    Distance,
    PointStruct,
    SparseIndexParams,
    SparseVector,
    SparseVectorParams,
    VectorParams,
)

from config import settings

logger = structlog.get_logger(__name__)


class QdrantManager:
    """Manages Qdrant collection lifecycle and vector operations."""

    def __init__(self) -> None:
        self.client = AsyncQdrantClient(
            host=settings.qdrant_host,
            port=settings.qdrant_port,
            check_compatibility=False,
        )
        self.collection_name = settings.qdrant_collection

    async def ensure_collection_exists(self) -> None:
        """
        Idempotent — crée la collection si elle n'existe pas encore.
        Ne recrée JAMAIS une collection existante (données perdues sinon).
        Collection: dense 768d cosine + sparse SPLADE.
        """
        response = await self.client.get_collections()
        existing = [c.name for c in response.collections]

        if self.collection_name in existing:
            logger.info("qdrant_collection_exists", collection=self.collection_name)
            return

        await self.client.create_collection(
            collection_name=self.collection_name,
            vectors_config={
                "dense": VectorParams(
                    size=settings.qdrant_dense_dimension,
                    distance=Distance.COSINE,
                )
            },
            sparse_vectors_config={
                "sparse": SparseVectorParams(
                    index=SparseIndexParams()
                )
            },
        )
        logger.info("qdrant_collection_created", collection=self.collection_name)

    async def upsert_chunks(
        self,
        chunks_with_vectors: list[dict],
    ) -> None:
        """
        Upsert batch de chunks dans Qdrant.
        Chaque dict doit contenir : id, dense, sparse_indices, sparse_values, payload.
        """
        points = [
            PointStruct(
                id=chunk["id"],
                vector={
                    "dense": chunk["dense"],
                    "sparse": SparseVector(
                        indices=chunk["sparse_indices"],
                        values=chunk["sparse_values"],
                    ),
                },
                payload=chunk["payload"],
            )
            for chunk in chunks_with_vectors
        ]
        await self.client.upsert(
            collection_name=self.collection_name,
            points=points,
        )
        logger.info("qdrant_upsert_done", count=len(points))

    async def delete_by_source(self, source_id: str) -> None:
        """
        Supprime tous les chunks d'une source (Story 2.5).
        Utilise filter sur payload.source_id.
        """
        from qdrant_client.models import FieldCondition, Filter, MatchValue

        await self.client.delete(
            collection_name=self.collection_name,
            points_selector=Filter(
                must=[
                    FieldCondition(
                        key="source_id",
                        match=MatchValue(value=source_id),
                    )
                ]
            ),
        )
        logger.info("qdrant_source_deleted", source_id=source_id)

    async def scroll_by_source(self, source_id: str) -> list[dict]:
        """
        Fetch ALL points for a given source_id via cursor-based pagination (export).
        Returns list of {id, dense, sparse_indices, sparse_values, payload}.
        """
        from qdrant_client.models import FieldCondition, Filter, MatchValue

        all_points: list[dict] = []
        offset = None
        scroll_filter = Filter(
            must=[FieldCondition(key="source_id", match=MatchValue(value=source_id))]
        )
        while True:
            records, next_offset = await self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scroll_filter,
                with_vectors=True,
                with_payload=True,
                limit=500,
                offset=offset,
            )
            for r in records:
                vectors = r.vector or {}
                dense = vectors.get("dense") or []
                sparse: SparseVector | None = vectors.get("sparse")
                all_points.append({
                    "id": str(r.id),
                    "dense": dense,
                    "sparse_indices": list(sparse.indices) if sparse else [],
                    "sparse_values": list(sparse.values) if sparse else [],
                    "payload": r.payload or {},
                })
            if next_offset is None:
                break
            offset = next_offset
        logger.info("qdrant_scroll_done", source_id=source_id, count=len(all_points))
        return all_points

    async def get_indexed_urls(self, source_id: str) -> set[str]:
        """
        Retourne les url_page uniques déjà indexées pour un source_id.
        Utilisé pour le checkpoint/resume : le crawl BFS sautera ces URLs.
        Scroll sans vecteurs (payload only) pour la performance.
        """
        from qdrant_client.models import FieldCondition, Filter, MatchValue

        urls: set[str] = set()
        offset = None
        scroll_filter = Filter(
            must=[FieldCondition(key="source_id", match=MatchValue(value=source_id))]
        )
        while True:
            records, next_offset = await self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scroll_filter,
                with_vectors=False,
                with_payload=["url_page"],
                limit=500,
                offset=offset,
            )
            for r in records:
                url_page = (r.payload or {}).get("url_page")
                if url_page:
                    urls.add(url_page)
            if next_offset is None:
                break
            offset = next_offset
        logger.info("qdrant_indexed_urls_fetched", source_id=source_id, count=len(urls))
        return urls

    async def search_by_source(
        self, source_id: str, query_vector: list[float], limit: int = 1
    ) -> list[dict]:
        """
        Recherche dense limitée à un source_id donné — utilisée pour quality_score.
        """
        from qdrant_client.models import FieldCondition, Filter, MatchValue

        results = await self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector,
            using="dense",
            query_filter=Filter(
                must=[
                    FieldCondition(
                        key="source_id",
                        match=MatchValue(value=source_id),
                    )
                ]
            ),
            limit=limit,
        )
        return [{"id": r.id, "score": r.score, "payload": r.payload} for r in results.points]


# Singleton partagé par le pipeline et l'API
qdrant_manager = QdrantManager()
