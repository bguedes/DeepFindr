"""
Chunker — stratégie hybride selon la source (Story 2.1)
Documents (Docling) : chunking structurel natif — titres, paragraphes conservés
Web : Markdown-aware (split aux headings H1-H3, fallback fixed-size avec heading en contexte)
Code (GitHub) / Transcripts (YouTube) : fixed-size 512 tokens, 50 tokens overlap
"""
import re

from ingestion.docling_parser import Chunk

# Heading pattern: lines starting with #, ## or ### (ATX Markdown headings)
_HEADING_RE = re.compile(r"^(#{1,3} .+)$", re.MULTILINE)

# Longueur minimale d'un chunk pour être considéré "valide" (quality_score)
MIN_CHUNK_LENGTH = 50


def chunk_documents(docs: list[Chunk]) -> list[Chunk]:
    """
    Stratégie structurelle pour documents Docling.
    Filtre les chunks trop courts mais ne regroupe pas agressivement —
    on préserve la structure documentaire.
    """
    if not docs:
        return []

    result: list[Chunk] = []
    for chunk in docs:
        if len(chunk.text.strip()) >= MIN_CHUNK_LENGTH:
            result.append(chunk)

    return result


def chunk_markdown(text: str, max_words: int = 512, overlap_words: int = 50) -> list[Chunk]:
    """
    Splits Markdown text at heading boundaries (H1–H3, ATX style).
    Each section becomes one chunk; sections exceeding max_words are split
    further at fixed size with the heading prepended as context on each sub-chunk.
    Falls back to chunk_fixed_size when no headings are detected.
    """
    if not text.strip():
        return []

    # Split text into (heading, body) pairs at heading boundaries
    sections: list[tuple[str, str]] = []
    last_pos = 0
    current_heading = ""

    for match in _HEADING_RE.finditer(text):
        body = text[last_pos:match.start()].strip()
        if body or current_heading:
            sections.append((current_heading, body))
        current_heading = match.group(1)
        last_pos = match.end()

    # Trailing section after last heading
    sections.append((current_heading, text[last_pos:].strip()))

    # No headings detected → fall back to fixed-size chunking
    if len(sections) == 1 and not sections[0][0]:
        return chunk_fixed_size(text, max_words, overlap_words)

    result: list[Chunk] = []
    position = 0

    for heading, body in sections:
        full_text = f"{heading}\n{body}".strip() if heading else body
        if not full_text or len(full_text.strip()) < MIN_CHUNK_LENGTH:
            continue

        words = full_text.split()
        if len(words) <= max_words:
            result.append(Chunk(text=full_text, title=heading, position=position))
            position += 1
        else:
            # Section too large: fixed-size split, heading prepended for context on continuations
            start = 0
            while start < len(words):
                end = min(start + max_words, len(words))
                if start == 0:
                    chunk_text = " ".join(words[start:end])
                else:
                    chunk_text = (
                        f"{heading}\n{' '.join(words[start:end])}"
                        if heading
                        else " ".join(words[start:end])
                    )
                if len(chunk_text.strip()) >= MIN_CHUNK_LENGTH:
                    result.append(Chunk(text=chunk_text, title=heading, position=position))
                    position += 1
                if end >= len(words):
                    break
                start = end - overlap_words

    return result if result else chunk_fixed_size(text, max_words, overlap_words)


def chunk_fixed_size(text: str, chunk_size: int = 512, overlap: int = 50) -> list[Chunk]:
    """
    Chunking fixed-size pour texte web/code (Stories 2.2, 2.3).
    Approximation token = mot (acceptable pour contexte local RAG).
    """
    words = text.split()
    if not words:
        return []

    chunks: list[Chunk] = []
    start = 0
    position = 0

    while start < len(words):
        end = min(start + chunk_size, len(words))
        chunk_text = " ".join(words[start:end])

        if len(chunk_text.strip()) >= MIN_CHUNK_LENGTH:
            chunks.append(Chunk(text=chunk_text, title="", position=position))
            position += 1

        if end >= len(words):
            break
        start = end - overlap

    return chunks
