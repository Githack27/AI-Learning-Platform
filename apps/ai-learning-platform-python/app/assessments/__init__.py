"""Offline PDF renderer and OCR package."""

from .service import MAX_BYTES, MAX_PAGES, extract_scan, render_paper, validate_pdf

__all__ = ["MAX_BYTES", "MAX_PAGES", "extract_scan", "render_paper", "validate_pdf"]
