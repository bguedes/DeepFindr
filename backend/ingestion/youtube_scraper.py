"""
YouTube transcript extractor — no API key required.
Uses youtube-transcript-api for captions and oEmbed for title/channel metadata.

Supported URL formats:
  https://www.youtube.com/watch?v=VIDEO_ID
  https://youtu.be/VIDEO_ID
  https://www.youtube.com/embed/VIDEO_ID
  https://www.youtube.com/shorts/VIDEO_ID
"""
import asyncio
import re
from dataclasses import dataclass

import httpx
import structlog

logger = structlog.get_logger(__name__)

_YT_ID_RE = re.compile(r'(?:v=|youtu\.be/|embed/|shorts/)([a-zA-Z0-9_-]{11})')

# Language preference order for transcript selection
_PREFERRED_LANGS = ['en', 'en-US', 'en-GB', 'en-CA', 'en-AU', 'fr', 'de', 'es', 'it', 'pt']


@dataclass
class YouTubeVideo:
    video_id: str
    canonical_url: str
    title: str
    channel: str
    transcript: str  # Full joined text


def extract_video_id(url: str) -> str | None:
    """Extract 11-char YouTube video ID from any supported URL format."""
    m = _YT_ID_RE.search(url)
    return m.group(1) if m else None


async def _fetch_metadata(video_id: str) -> tuple[str, str]:
    """
    Fetch title + channel name via YouTube oEmbed endpoint (no auth required).
    Falls back to generic title if oEmbed is unavailable.
    """
    oembed_url = (
        f"https://www.youtube.com/oembed"
        f"?url=https://www.youtube.com/watch?v={video_id}&format=json"
    )
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(oembed_url)
            if resp.status_code == 200:
                data = resp.json()
                title = data.get("title") or f"YouTube video {video_id}"
                channel = data.get("author_name") or "Unknown channel"
                return title, channel
    except Exception as exc:
        logger.warning("youtube_oembed_failed", video_id=video_id, error=str(exc))
    return f"YouTube video {video_id}", "Unknown channel"


def _fetch_transcript_sync(video_id: str) -> str:
    """
    Blocking transcript fetch — run via asyncio.to_thread().
    Prefers manual transcripts over auto-generated, then falls back to any available.
    Raises ValueError with a human-readable message on failure.
    """
    from youtube_transcript_api import YouTubeTranscriptApi
    from youtube_transcript_api._errors import (
        NoTranscriptFound,
        TranscriptsDisabled,
        VideoUnavailable,
    )

    try:
        transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)
    except VideoUnavailable:
        raise ValueError("Video is unavailable or private")
    except TranscriptsDisabled:
        raise ValueError("Subtitles/captions are disabled for this video")
    except Exception as exc:
        raise ValueError(f"Could not access transcripts: {exc}") from exc

    transcript = None

    # 1. Try manual captions in preferred languages
    try:
        transcript = transcript_list.find_manually_created_transcript(_PREFERRED_LANGS)
    except NoTranscriptFound:
        pass

    # 2. Fall back to auto-generated captions
    if transcript is None:
        try:
            transcript = transcript_list.find_generated_transcript(_PREFERRED_LANGS)
        except NoTranscriptFound:
            pass

    # 3. Last resort: take whatever is available (any language)
    if transcript is None:
        all_transcripts = list(transcript_list)
        if all_transcripts:
            transcript = all_transcripts[0]

    if transcript is None:
        raise ValueError("No captions available for this video in any language")

    segments = transcript.fetch()
    parts = []
    for seg in segments:
        # Support both object-style (0.6+) and dict-style (older versions)
        text = seg.text if hasattr(seg, "text") else seg.get("text", "")
        text = text.strip()
        # Remove artifact markers like [Music], [Applause], etc.
        if text and not (text.startswith("[") and text.endswith("]")):
            parts.append(text)

    return " ".join(parts)


async def fetch_youtube_video(url: str) -> YouTubeVideo:
    """
    Fetch YouTube video metadata + full transcript.
    Returns a YouTubeVideo dataclass ready for chunking.
    Raises ValueError for unsupported/unavailable/no-caption videos.
    """
    video_id = extract_video_id(url)
    if not video_id:
        raise ValueError(f"Could not extract a YouTube video ID from: {url}")

    # Fetch metadata and transcript concurrently
    title_task = asyncio.create_task(_fetch_metadata(video_id))
    transcript = await asyncio.to_thread(_fetch_transcript_sync, video_id)

    title, channel = await title_task

    if not transcript or len(transcript.strip()) < 50:
        raise ValueError("Transcript is empty or too short to index")

    canonical_url = f"https://www.youtube.com/watch?v={video_id}"
    logger.info(
        "youtube_transcript_fetched",
        video_id=video_id,
        title=title,
        channel=channel,
        chars=len(transcript),
    )
    return YouTubeVideo(
        video_id=video_id,
        canonical_url=canonical_url,
        title=title,
        channel=channel,
        transcript=transcript,
    )
