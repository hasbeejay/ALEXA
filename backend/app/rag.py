"""Retrieval-Augmented Generation infrastructure.

Pipeline implemented here (and wired into chat.py):

    question -> query embedding -> vector search -> metadata filter
             -> relevance check -> lightweight rerank -> grounded prompt

The vector store is pluggable: ChromaDB when installed, otherwise a JSON
cosine-similarity store so the whole indexing pipeline works offline.
"""

from __future__ import annotations

import json
import logging
import posixpath
import re
import threading
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from .config import settings
from .database import SessionLocal
from .embeddings import EmbeddingError, get_embedding_provider
from .models import KnowledgeChunk, KnowledgeDocument, RetrievalLog
from .utils import new_id, resolve_storage_path, truncate, utcnow

logger = logging.getLogger("alexa.rag")


# ------------------------------------------------------------------ extraction
@dataclass
class PageText:
    page_number: int | None
    text: str


class _HTMLText(HTMLParser):
    BLOCKS = {"p", "div", "section", "article", "br", "li", "h1", "h2", "h3", "h4", "tr", "table"}
    SKIP = {"script", "style", "noscript", "svg"}

    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skip += 1
        elif tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        elif tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self._skip and data.strip():
            self.parts.append(data.strip() + " ")

    def text(self) -> str:
        return re.sub(r"[ \t]+", " ", "".join(self.parts))


def extract_pages(path: Path, file_type: str) -> list[PageText]:
    """Extract page-aware text from a supported document."""
    ext = file_type.lower().lstrip(".")
    if ext == "pdf":
        return _extract_pdf(path)
    if ext == "docx":
        return _extract_docx(path)
    if ext in {"xlsx", "xlsm"}:
        return _extract_xlsx(path)
    if ext in {"html", "htm"}:
        parser = _HTMLText()
        parser.feed(path.read_text(encoding="utf-8", errors="replace"))
        parser.close()
        return [PageText(None, parser.text())]
    if ext in {"txt", "md", "markdown"}:
        return [PageText(None, path.read_text(encoding="utf-8-sig", errors="replace"))]
    raise ValueError(f"Unsupported document type: {ext}")


def _extract_pdf(path: Path) -> list[PageText]:
    try:
        import pymupdf  # type: ignore
    except ImportError:
        try:
            import fitz as pymupdf  # type: ignore
        except ImportError as exc:  # pragma: no cover
            raise ValueError("PDF processing requires PyMuPDF. Install backend/requirements.txt.") from exc
    try:
        with pymupdf.open(path) as document:
            if document.needs_pass:
                raise ValueError("This PDF is password protected and cannot be processed.")
            pages = []
            for index, page in enumerate(document, start=1):
                pages.append(PageText(index, page.get_text("text")))
            return pages
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("The PDF could not be read. It may be damaged or in an unsupported format.") from exc


def _extract_docx(path: Path) -> list[PageText]:
    try:
        from docx import Document as DocxDocument
    except ImportError as exc:  # pragma: no cover
        raise ValueError("DOCX processing requires python-docx. Install backend/requirements.txt.") from exc
    try:
        document = DocxDocument(str(path))
    except Exception as exc:
        raise ValueError("The DOCX file could not be read.") from exc
    parts = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))
    return [PageText(None, "\n".join(parts))]


# ------------------------------------------------------------------ xlsx
_XLSX_MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
_XLSX_REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
_XLSX_PKG_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"


def _xlsx_column_index(reference: str) -> int:
    letters = "".join(char for char in reference if char.isalpha())
    index = 0
    for char in letters.upper():
        index = index * 26 + (ord(char) - 64)
    return index or 1


def _xlsx_column_label(index: int) -> str:
    label = ""
    while index > 0:
        index, remainder = divmod(index - 1, 26)
        label = chr(65 + remainder) + label
    return label or "A"


def _xlsx_clean(value: str) -> str:
    text = value.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _xlsx_sheet_text(name: str, rows: list[tuple[int, dict[int, str]]], page_number: int) -> str:
    """Turn a worksheet into header-labelled lines that read well as RAG chunks."""
    nonempty = [(number, cells) for number, cells in rows if any(v.strip() for v in cells.values())]
    if not nonempty:
        return ""

    header_position: int | None = None
    for position, (_number, cells) in enumerate(nonempty[:8]):
        if sum(1 for value in cells.values() if value.strip()) >= 2:
            header_position = position
            break

    lines = [f"## {name}", f"Workbook sheet {page_number}: {name}"]
    if header_position is None:
        for _number, cells in nonempty:
            values = [cells[column] for column in sorted(cells) if cells[column].strip()]
            if values:
                lines.append(" | ".join(values))
        return _xlsx_clean("\n".join(lines))

    for _number, cells in nonempty[:header_position]:
        values = [cells[column] for column in sorted(cells) if cells[column].strip()]
        if values:
            lines.append(" | ".join(values))

    header_cells = nonempty[header_position][1]
    headers = {
        column: (value.strip() or f"Column {_xlsx_column_label(column)}")
        for column, value in header_cells.items()
    }
    lines.append("Columns: " + ", ".join(headers[column] for column in sorted(headers)))

    for _number, cells in nonempty[header_position + 1 :]:
        labelled: list[str] = []
        for column in sorted(cells):
            value = cells[column].strip()
            if not value:
                continue
            label = headers.get(column) or f"Column {_xlsx_column_label(column)}"
            labelled.append(f"{label}: {value}")
        if not labelled:
            continue
        line = " | ".join(labelled)
        # Some workbooks repeat the header row on every printed page.
        if line == " | ".join(f"{col}: {headers[col]}" for col in sorted(headers)):
            continue
        lines.append(line)
    return _xlsx_clean("\n".join(lines))


def _extract_xlsx(path: Path) -> list[PageText]:
    """Extract one page of text per worksheet using only the standard library."""
    try:
        archive = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as exc:
        raise ValueError("The Excel workbook could not be read. Upload a valid .xlsx file.") from exc

    with archive:
        try:
            workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        except (KeyError, ET.ParseError) as exc:
            raise ValueError("The Excel workbook is missing its workbook definition.") from exc

        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in archive.namelist():
            try:
                shared_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
                for item in shared_root.findall(f"{_XLSX_MAIN}si"):
                    shared_strings.append(
                        "".join(node.text or "" for node in item.iter(f"{_XLSX_MAIN}t"))
                    )
            except ET.ParseError:
                shared_strings = []

        relationships: dict[str, str] = {}
        rels_path = "xl/_rels/workbook.xml.rels"
        if rels_path in archive.namelist():
            try:
                rels_root = ET.fromstring(archive.read(rels_path))
                for rel in rels_root.findall(f"{_XLSX_PKG_REL}Relationship"):
                    target = rel.attrib.get("Target", "")
                    if target:
                        relationships[rel.attrib.get("Id", "")] = target
            except ET.ParseError:
                relationships = {}

        def target_path(rel_id: str, fallback: str) -> str:
            target = relationships.get(rel_id)
            if not target:
                return fallback
            if target.startswith("/"):
                return posixpath.normpath(target.lstrip("/"))
            return posixpath.normpath(posixpath.join("xl", target))

        sheets = workbook.findall(f".//{_XLSX_MAIN}sheets/{_XLSX_MAIN}sheet")
        pages: list[PageText] = []
        for sheet_index, sheet in enumerate(sheets, start=1):
            name = (sheet.attrib.get("name") or f"Sheet {sheet_index}").strip()
            rel_id = sheet.attrib.get(f"{_XLSX_REL}id", "")
            sheet_path = target_path(rel_id, f"xl/worksheets/sheet{sheet_index}.xml")
            if sheet_path not in archive.namelist():
                continue
            try:
                root = ET.fromstring(archive.read(sheet_path))
            except ET.ParseError:
                continue

            rows: list[tuple[int, dict[int, str]]] = []
            for row in root.findall(f".//{_XLSX_MAIN}sheetData/{_XLSX_MAIN}row"):
                cells: dict[int, str] = {}
                for position, cell in enumerate(row.findall(f"{_XLSX_MAIN}c"), start=1):
                    reference = cell.attrib.get("r", "")
                    column = _xlsx_column_index(reference) if reference else position
                    cell_type = cell.attrib.get("t", "n")
                    value_node = cell.find(f"{_XLSX_MAIN}v")
                    raw = value_node.text if value_node is not None and value_node.text else ""
                    if cell_type == "s":
                        try:
                            value = shared_strings[int(raw)]
                        except (ValueError, IndexError):
                            value = ""
                    elif cell_type == "inlineStr":
                        inline = cell.find(f"{_XLSX_MAIN}is")
                        value = (
                            "".join(node.text or "" for node in inline.iter(f"{_XLSX_MAIN}t"))
                            if inline is not None
                            else ""
                        )
                    elif cell_type == "b":
                        value = "TRUE" if raw == "1" else "FALSE"
                    elif cell_type in {"str", "d"}:
                        value = raw
                    elif cell_type == "e":
                        value = ""
                    else:
                        # Numbers are kept as written; integral floats lose their .0 tail.
                        value = re.sub(r"^(-?\d+)\.0+$", r"\1", raw)
                    if value:
                        cells[column] = _xlsx_clean(value)
                if cells:
                    rows.append((int(row.attrib.get("r", len(rows) + 1)), cells))

            text = _xlsx_sheet_text(name, rows, sheet_index)
            if text:
                pages.append(PageText(sheet_index, text))

        if not pages:
            raise ValueError("The Excel workbook has no readable worksheets.")
        return pages


def extract_text(path: Path, file_type: str) -> tuple[str, int]:
    pages = extract_pages(path, file_type)
    text = "\n\n".join(page.text for page in pages if page.text.strip())
    return text.strip(), len(pages)


# -------------------------------------------------------------------- chunking
@dataclass
class ChunkData:
    content: str
    page_number: int | None


def _split_text(text: str, size: int, overlap: int) -> list[str]:
    text = text.strip()
    if not text:
        return []
    if len(text) <= size:
        return [text]
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            window = text[start + int(size * 0.55) : end]
            best = max(window.rfind("\n\n"), window.rfind(". "), window.rfind("? "), window.rfind("! "), window.rfind(" "))
            if best > 0:
                end = start + int(size * 0.55) + best + 1
        piece = text[start:end].strip()
        if len(piece) >= 30 or (not chunks and piece):
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return chunks


def chunk_pages(pages: list[PageText], size: int | None = None, overlap: int | None = None) -> list[ChunkData]:
    size = size or settings.chunk_size
    overlap = overlap or settings.chunk_overlap
    chunks: list[ChunkData] = []
    for page in pages:
        for piece in _split_text(page.text, size, overlap):
            chunks.append(ChunkData(content=piece, page_number=page.page_number))
    return chunks


# ---------------------------------------------------------------- vector store
def _cosine(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a) ** 0.5
    norm_b = sum(y * y for y in b) ** 0.5
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


class JsonVectorStore:
    """Persistent JSON cosine store used when ChromaDB is unavailable."""

    name = "json"

    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.RLock()
        self._items: dict[str, dict[str, Any]] = {}
        if path.exists():
            try:
                self._items = json.loads(path.read_text(encoding="utf-8")).get("items", {})
            except (ValueError, OSError):
                logger.warning("Vector store file was unreadable; starting with an empty index")
                self._items = {}

    def _flush(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        temp.write_text(json.dumps({"items": self._items}), encoding="utf-8")
        temp.replace(self.path)

    def upsert(self, records: list[dict[str, Any]]) -> None:
        with self._lock:
            for record in records:
                self._items[record["id"]] = {
                    "vector": record["vector"],
                    "metadata": record.get("metadata", {}),
                    "document": record.get("document", ""),
                }
            self._flush()

    def delete_ids(self, ids: list[str]) -> None:
        if not ids:
            return
        with self._lock:
            for item_id in ids:
                self._items.pop(item_id, None)
            self._flush()

    def delete_document(self, document_id: str) -> None:
        with self._lock:
            stale = [k for k, v in self._items.items() if v.get("metadata", {}).get("document_id") == document_id]
            for item_id in stale:
                self._items.pop(item_id, None)
            if stale:
                self._flush()

    def query(self, vector: list[float], top_k: int, category: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            candidates = list(self._items.items())
        scored = []
        for item_id, payload in candidates:
            metadata = payload.get("metadata", {})
            if category and metadata.get("category") != category:
                continue
            score = _cosine(vector, payload.get("vector", []))
            scored.append(
                {
                    "id": item_id,
                    "score": score,
                    "metadata": metadata,
                    "document": payload.get("document", ""),
                }
            )
        scored.sort(key=lambda item: item["score"], reverse=True)
        return scored[:top_k]


class ChromaVectorStore:
    name = "chroma"

    def __init__(self, directory: Path):
        import chromadb  # type: ignore

        self._client = chromadb.PersistentClient(path=str(directory))
        self._collection = self._client.get_or_create_collection(
            name="alexa_knowledge", metadata={"hnsw:space": "cosine"}
        )

    def upsert(self, records: list[dict[str, Any]]) -> None:
        if not records:
            return
        self._collection.upsert(
            ids=[record["id"] for record in records],
            embeddings=[record["vector"] for record in records],
            metadatas=[_clean_metadata(record.get("metadata", {})) for record in records],
            documents=[record.get("document", "") for record in records],
        )

    def delete_ids(self, ids: list[str]) -> None:
        if ids:
            self._collection.delete(ids=ids)

    def delete_document(self, document_id: str) -> None:
        self._collection.delete(where={"document_id": document_id})

    def query(self, vector: list[float], top_k: int, category: str | None = None) -> list[dict[str, Any]]:
        kwargs: dict[str, Any] = {"query_embeddings": [vector], "n_results": top_k, "include": ["metadatas", "documents", "distances"]}
        if category:
            kwargs["where"] = {"category": category}
        result = self._collection.query(**kwargs)
        ids = (result.get("ids") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]
        metadatas = (result.get("metadatas") or [[]])[0]
        documents = (result.get("documents") or [[]])[0]
        output = []
        for item_id, distance, metadata, document in zip(ids, distances, metadatas, documents):
            output.append(
                {
                    "id": item_id,
                    "score": max(0.0, 1.0 - float(distance)),
                    "metadata": metadata or {},
                    "document": document or "",
                }
            )
        return output


def _clean_metadata(metadata: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in metadata.items() if value is not None}


_store: JsonVectorStore | ChromaVectorStore | None = None
_store_lock = threading.Lock()


def get_vector_store() -> JsonVectorStore | ChromaVectorStore:
    global _store
    if _store is not None:
        return _store
    with _store_lock:
        if _store is not None:
            return _store
        choice = (settings.vector_store or "auto").lower()
        if choice in {"auto", "chroma"}:
            try:
                _store = ChromaVectorStore(settings.vector_store_dir)
                logger.info("Using ChromaDB vector store")
            except Exception as exc:  # chromadb missing or failed to initialise
                if choice == "chroma":
                    logger.warning("ChromaDB unavailable (%s); using JSON store", exc)
                else:
                    logger.info("ChromaDB not installed; using JSON vector store")
                _store = JsonVectorStore(settings.vector_store_dir / "embeddings.json")
        else:
            _store = JsonVectorStore(settings.vector_store_dir / "embeddings.json")
        return _store


def vector_store_name() -> str:
    try:
        return get_vector_store().name
    except Exception:
        return "unavailable"


# -------------------------------------------------------------------- ingestion
@dataclass
class IngestOutcome:
    document_id: str
    status: str
    chunk_count: int = 0
    message: str = ""


def ingest_document(document_id: str) -> IngestOutcome:
    """Chunk, embed and index one knowledge document.

    Runs in a worker thread with its own session; status is persisted even when
    processing fails so the UI can explain what happened.
    """
    with SessionLocal() as db:
        document = db.get(KnowledgeDocument, document_id)
        if document is None:
            return IngestOutcome(document_id, "failed", message="Document not found.")

        document.indexing_status = "indexing"
        document.indexing_error = None
        db.commit()

        try:
            path = resolve_storage_path(document.file_path)
            pages = extract_pages(path, document.file_type)
            chunks = chunk_pages(pages)
            if not chunks:
                raise ValueError("No extractable text was found. Scanned PDFs need OCR before indexing.")
            provider = get_embedding_provider()
            vectors = provider.embed_documents([chunk.content for chunk in chunks])
            if len(vectors) != len(chunks):
                raise ValueError("Embedding provider returned an unexpected number of vectors.")

            store = get_vector_store()
            store.delete_document(document.id)

            db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == document.id).delete()
            db.flush()
            metadata_base = {
                "document_id": document.id,
                "title": document.title,
                "category": document.collection.slug if document.collection else "general",
                "source_url": document.source_url or "",
                "version": document.version or "",
                "source_authority": document.source_authority,
            }
            records: list[dict[str, Any]] = []
            for index, (chunk, vector) in enumerate(zip(chunks, vectors)):
                chunk_id = new_id()
                metadata = {**metadata_base, "page_number": chunk.page_number, "chunk_index": index}
                db.add(
                    KnowledgeChunk(
                        id=chunk_id,
                        document_id=document.id,
                        chunk_index=index,
                        content=chunk.content,
                        page_number=chunk.page_number,
                        embedding_reference=f"vector:{chunk_id}",
                        meta={"embedding_provider": provider.name, "embedding_model": provider.model},
                    )
                )
                records.append(
                    {"id": chunk_id, "vector": vector, "metadata": metadata, "document": chunk.content}
                )

            db.flush()
            store.upsert(records)
            document.chunk_count = len(chunks)
            document.page_count = max(
                1,
                len(pages),
                max((page.page_number or 0 for page in pages), default=0),
            )
            document.indexing_status = "indexed"
            document.indexing_error = None
            document.last_indexed_at = utcnow()
            db.commit()
            logger.info("Indexed %s chunks for knowledge document %s", len(chunks), document.id)
            return IngestOutcome(document.id, "indexed", len(chunks), f"Indexed {len(chunks)} chunks.")
        except (ValueError, EmbeddingError) as exc:
            db.rollback()
            _mark_failed(document_id, str(exc))
            return IngestOutcome(document_id, "failed", message=str(exc))
        except Exception as exc:  # pragma: no cover - defensive
            db.rollback()
            logger.exception("Knowledge ingestion failed for %s", document_id)
            _mark_failed(document_id, "Indexing failed unexpectedly. Check the server logs.")
            return IngestOutcome(document_id, "failed", message="Indexing failed unexpectedly.")


def _mark_failed(document_id: str, message: str) -> None:
    with SessionLocal() as db:
        document = db.get(KnowledgeDocument, document_id)
        if document:
            document.indexing_status = "failed"
            document.indexing_error = message[:500]
            document.chunk_count = 0
            db.commit()


def delete_document_vectors(document_id: str) -> None:
    try:
        get_vector_store().delete_document(document_id)
    except Exception:  # pragma: no cover - best effort
        logger.exception("Could not remove vectors for document %s", document_id)


# -------------------------------------------------------------------- retrieval
@dataclass
class RetrievedChunk:
    chunk_id: str
    document_id: str
    document_title: str
    category: str
    page_number: int | None
    content: str
    score: float
    source_url: str | None = None
    version: str | None = None
    source_authority: str | None = None
    meta: dict[str, Any] = field(default_factory=dict)


def _lexical_overlap(query: str, content: str, title: str) -> float:
    query_terms = {term for term in re.findall(r"[a-z0-9]{3,}", query.lower())}
    if not query_terms:
        return 0.0
    haystack = (content + " " + title).lower()
    matches = sum(1 for term in query_terms if term in haystack)
    return matches / len(query_terms)


def retrieve(
    db: Session,
    query: str,
    *,
    top_k: int | None = None,
    category: str | None = None,
    min_score: float | None = None,
) -> list[RetrievedChunk]:
    top_k = top_k or settings.retrieval_top_k
    min_score = settings.min_relevance if min_score is None else min_score
    if not query.strip():
        return []
    try:
        provider = get_embedding_provider()
        query_vector = provider.embed_query(query)
        raw = get_vector_store().query(query_vector, top_k=max(top_k * 3, 12), category=category)
    except Exception as exc:
        logger.warning("Retrieval unavailable: %s", exc)
        return []

    if not raw:
        return []
    ids = [item["id"] for item in raw]
    rows = (
        db.query(KnowledgeChunk)
        .join(KnowledgeDocument)
        .filter(KnowledgeChunk.id.in_(ids), KnowledgeDocument.indexing_status == "indexed")
        .all()
    )
    by_id = {row.id: row for row in rows}
    results: list[RetrievedChunk] = []
    for item in raw:
        row = by_id.get(item["id"])
        if row is None:
            continue
        document = row.document
        lexical = _lexical_overlap(query, row.content, document.title)
        combined = float(item["score"]) * 0.85 + lexical * 0.15
        if combined < min_score:
            continue
        results.append(
            RetrievedChunk(
                chunk_id=row.id,
                document_id=document.id,
                document_title=document.title,
                category=document.category_slug,
                page_number=row.page_number,
                content=row.content,
                score=round(combined, 4),
                source_url=document.source_url,
                version=document.version,
                source_authority=document.source_authority,
                meta=row.meta or {},
            )
        )
    results.sort(key=lambda item: item.score, reverse=True)
    return results[:top_k]


def source_payload(results: list[RetrievedChunk]) -> list[dict[str, Any]]:
    return [
        {
            "chunk_id": item.chunk_id,
            "document_id": item.document_id,
            "document_title": item.document_title,
            "category": item.category,
            "page_number": item.page_number,
            "source_url": item.source_url,
            "version": item.version,
            "source_authority": item.source_authority,
            "excerpt": truncate(item.content, 280),
            "score": round(item.score, 4),
        }
        for item in results
    ]


def build_knowledge_block(results: list[RetrievedChunk]) -> str:
    if not results:
        return ""
    blocks = []
    for index, item in enumerate(results, start=1):
        location = f", page {item.page_number}" if item.page_number else ""
        version = f", version {item.version}" if item.version else ""
        url = f", source: {item.source_url}" if item.source_url else ""
        content = item.content.replace("</knowledge", "< /knowledge").replace("<knowledge", "< knowledge")
        blocks.append(
            f"[{index}] {item.document_title} — category: {item.category}{location}{version}"
            f" | authority: {item.source_authority or 'unspecified'}{url}\n{content}"
        )
    return "\n\n".join(blocks)


def build_attachments_block(attachments: list[dict[str, str]], limit: int = 8000) -> str:
    if not attachments:
        return ""
    blocks = []
    total = 0
    for index, attachment in enumerate(attachments, start=1):
        content = attachment.get("content", "").strip()
        if not content:
            continue
        remaining = limit - total
        if remaining <= 0:
            break
        content = content[:remaining]
        safe = content.replace("</attachments", "< /attachments")
        blocks.append(f"[A{index}] {attachment.get('title', 'Attachment')}\n{safe}")
        total += len(content)
    return "\n\n".join(blocks)


def log_retrieval(db: Session, query: str, results: list[RetrievedChunk], conversation_id: str | None = None) -> None:
    try:
        db.add(
            RetrievalLog(
                conversation_id=conversation_id,
                query=query[:4000],
                result_count=len(results),
                top_score=results[0].score if results else None,
            )
        )
        db.commit()
    except Exception:  # pragma: no cover - observability must not break chat
        db.rollback()


# ------------------------------------------------------------------------ stats
def knowledge_stats(db: Session) -> dict[str, Any]:
    documents = db.query(func.count(KnowledgeDocument.id)).scalar() or 0
    indexed = (
        db.query(func.count(KnowledgeDocument.id))
        .filter(KnowledgeDocument.indexing_status == "indexed")
        .scalar()
        or 0
    )
    chunks = db.query(func.count(KnowledgeChunk.id)).scalar() or 0
    pages = (
        db.query(func.coalesce(func.sum(KnowledgeDocument.page_count), 0))
        .filter(KnowledgeDocument.indexing_status == "indexed")
        .scalar()
        or 0
    )
    last_indexed = db.query(func.max(KnowledgeDocument.last_indexed_at)).scalar()
    return {
        "documents": int(documents),
        "indexed_documents": int(indexed),
        "chunks": int(chunks),
        "pages_indexed": int(pages or 0),
        "last_indexed_at": last_indexed,
    }
