"""
Docling parser — PDF, DOCX, PPTX, MD via Docling (Story 2.1)
Seul module qui importe Docling — jamais depuis les routes ou le pipeline directement.
"""
from dataclasses import dataclass
from pathlib import Path

import structlog

logger = structlog.get_logger(__name__)

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx", ".md"}


class UnsupportedFormatError(ValueError):
    """Levée quand l'extension de fichier n'est pas supportée."""
    pass


@dataclass
class Chunk:
    """Représente un morceau de texte extrait d'un document."""
    text: str
    title: str = ""
    position: int = 0


class DoclingParser:
    """
    Wrapper Docling pour extraction de chunks structurés.
    Supporte : PDF, DOCX, PPTX, MD.
    """

    def parse(self, file_path: str) -> list[Chunk]:
        """
        Parse un fichier et retourne une liste de chunks.
        Raises UnsupportedFormatError si extension non supportée.
        """
        path = Path(file_path)
        ext = path.suffix.lower()

        if ext not in SUPPORTED_EXTENSIONS:
            raise UnsupportedFormatError(
                f"Format non supporté : {ext}. "
                f"Formats acceptés : PDF, DOCX, PPTX, MD"
            )

        logger.info("docling_parse_start", file=path.name, ext=ext)

        try:
            chunks = self._parse_with_docling(file_path)
            logger.info("docling_parse_done", file=path.name, chunks=len(chunks))
            return chunks
        except UnsupportedFormatError:
            raise
        except Exception as e:
            logger.error("docling_parse_failed", file=path.name, error=str(e))
            raise RuntimeError(f"Échec du parsing : {e}") from e

    def _parse_with_docling(self, file_path: str) -> list[Chunk]:
        """Délègue à Docling et convertit en Chunk[]."""
        from docling.document_converter import DocumentConverter

        converter = DocumentConverter()
        result = converter.convert(file_path)
        doc = result.document

        chunks: list[Chunk] = []
        position = 0

        # Itérer sur les éléments structurés du document Docling
        for item, _level in doc.iterate_items():
            text = self._extract_text(item, doc)
            if not text or len(text.strip()) < 10:
                continue

            title = self._extract_title(item, doc)
            chunks.append(Chunk(text=text.strip(), title=title, position=position))
            position += 1

        # Fallback : si Docling ne produit aucun chunk, utiliser le texte brut
        if not chunks:
            full_text = doc.export_to_markdown()
            if full_text.strip():
                chunks = [Chunk(text=full_text.strip(), title="", position=0)]

        return chunks

    def _extract_text(self, item, doc=None) -> str:
        """Extrait le texte d'un élément Docling."""
        if hasattr(item, "text"):
            return item.text or ""
        if hasattr(item, "export_to_markdown"):
            try:
                return item.export_to_markdown(doc) if doc is not None else item.export_to_markdown()
            except TypeError:
                try:
                    return item.export_to_markdown()
                except Exception:
                    return ""
        return str(item) if item else ""

    def _extract_title(self, item, doc=None) -> str:
        """Extrait le titre/heading d'un élément Docling si disponible."""
        if hasattr(item, "label") and item.label:
            label = str(item.label)
            if "heading" in label.lower() or "title" in label.lower():
                return self._extract_text(item, doc)[:100]
        return ""
