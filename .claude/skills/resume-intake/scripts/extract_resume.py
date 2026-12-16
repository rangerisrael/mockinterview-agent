#!/usr/bin/env python3
"""Extract plain text from an uploaded resume (PDF, DOCX, TXT) to stdout or a file.

Usage: python extract_resume.py <resume_path> [output_txt_path]
Requires: pypdf (PDF), python-docx (DOCX). Install with: pip install pypdf python-docx
"""
import sys
from pathlib import Path


def read_pdf(path: Path) -> str:
    from pypdf import PdfReader
    return "\n".join((p.extract_text() or "") for p in PdfReader(str(path)).pages)


def read_docx(path: Path) -> str:
    from docx import Document
    return "\n".join(p.text for p in Document(str(path)).paragraphs)


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    path = Path(sys.argv[1])
    if not path.is_file():
        print(f"File not found: {path}", file=sys.stderr)
        return 2
    ext = path.suffix.lower()
    readers = {".pdf": read_pdf, ".docx": read_docx, ".txt": lambda p: p.read_text(encoding="utf-8")}
    if ext not in readers:
        print(f"Unsupported file type: {ext} (use PDF, DOCX or TXT)", file=sys.stderr)
        return 3
    text = readers[ext](path).strip()
    if len(text) < 50:
        print("Almost no text extracted; the file may be a scanned image. Ask the user for a text version.", file=sys.stderr)
        return 4
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(text, encoding="utf-8")
        print(f"Saved {len(text)} characters to {sys.argv[2]}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
