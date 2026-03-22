"""
Chat router — POST /chat/ask → StreamingResponse SSE (Story 3.1)
SSE format : data: {json}\n\n + data: ping\n\n
"""
import json

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from models.schemas import QueryRequest
from rag import query_engine

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/ask")
async def chat_ask(body: QueryRequest) -> StreamingResponse:
    """
    Pipeline RAG complet avec streaming SSE.
    Chaque event : data: {json}\n\n
    Keepalive : data: ping\n\n
    """
    async def generate():
        async for event in query_engine.query(
            question=body.question,
            client_profile=body.client_profile,
            filters=body.filters or None,
            mode=body.mode,
            bucket_ids=body.bucket_ids or None,  # Story 7.3
            model=body.model or None,
        ):
            if isinstance(event, dict):
                yield f"data: {json.dumps(event)}\n\n"
            else:
                # ping (string brut)
                yield f"data: {event}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
