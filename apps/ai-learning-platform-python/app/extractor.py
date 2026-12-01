"""Bounded, offline parsers. Executed in a short-lived process, never in the API loop."""
import argparse
import base64
import io
import json
import sys
import zipfile

MAX_BYTES = 100 * 1024 * 1024
MAX_TEXT = 2_000_000
MAX_PAGES = 500


def extract_bytes(raw, mime):
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError('Invalid document size.')
    sections = []
    warnings = []
    remaining = MAX_TEXT

    def add(text, page=None, heading=None):
        nonlocal remaining
        text = text.replace('\x00', '').strip()[:remaining]
        if text:
            sections.append({'text': text, 'page': page, 'heading': heading})
            remaining -= len(text)

    if mime == 'application/pdf':
        if not raw.startswith(b'%PDF-'):
            raise ValueError('File does not match the PDF type.')
        import pypdfium2 as pdfium
        # Native text decoding handles dense diagrams and embedded fonts without
        # Python layout reconstruction. Release every native page handle promptly.
        document = pdfium.PdfDocument(raw)
        try:
            if pdfium.raw.FPDF_GetSecurityHandlerRevision(document) != -1 or len(document) > MAX_PAGES:
                raise ValueError('Encrypted documents or documents over 500 pages are not supported.')
            for index in range(len(document)):
                if remaining <= 0:
                    break
                page = document[index]
                try:
                    text_page = page.get_textpage()
                    try:
                        add(text_page.get_text_bounded().replace('\r\n', '\n'), index + 1)
                    finally:
                        text_page.close()
                finally:
                    page.close()
        finally:
            document.close()
        if not sections:
            warnings.append('No readable text was found. A scanned document needs OCR or a text-accessible edition before approval.')
    elif mime in ('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'):
        if not raw.startswith(b'PK'):
            raise ValueError('File does not match the Office document type.')
        archive = zipfile.ZipFile(io.BytesIO(raw))
        if len(archive.infolist()) > 5000 or sum(item.file_size for item in archive.infolist()) > 200 * 1024 * 1024:
            raise ValueError('Expanded archive exceeds processing limits.')
        if any('vbaProject' in item.filename for item in archive.infolist()):
            raise ValueError('Macro documents are not supported.')
        if 'word/document.xml' in archive.namelist() and 'wordprocessingml' in mime:
            from docx import Document
            doc = Document(io.BytesIO(raw))
            for paragraph in doc.paragraphs:
                add(paragraph.text, heading=paragraph.text if paragraph.style.name.startswith('Heading') else None)
            for table in doc.tables:
                add('\n'.join(' | '.join(cell.text for cell in row.cells) for row in table.rows))
        elif 'ppt/presentation.xml' in archive.namelist() and 'presentationml' in mime:
            from pptx import Presentation
            doc = Presentation(io.BytesIO(raw))
            if len(doc.slides) > MAX_PAGES:
                raise ValueError('Too many slides.')
            for number, slide in enumerate(doc.slides):
                text = []
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        text.append(shape.text)
                    if shape.has_table:
                        text.extend(' | '.join(cell.text for cell in row.cells) for row in shape.table.rows)
                add('\n'.join(text), number + 1, slide.shapes.title.text if slide.shapes.title else None)
        else:
            raise ValueError('Office archive identity does not match its type.')
    elif mime == 'text/html':
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(raw, 'html.parser')
        for tag in soup(['script', 'style', 'iframe', 'object', 'form', 'nav', 'footer']):
            tag.decompose()
        for element in soup.find_all(['h1', 'h2', 'h3', 'h4', 'p', 'li', 'table']):
            if element.name == 'li' and element.find_parent('li'):
                continue
            add(element.get_text(' ', strip=True), heading=element.get_text(' ', strip=True) if element.name.startswith('h') else None)
    elif mime in ('text/plain', 'text/markdown', 'text/csv', 'application/json'):
        add(raw.decode('utf-8', errors='strict'))
    else:
        raise ValueError('Unsupported document format.')
    if remaining <= 0:
        warnings.append('Text output reached the extraction limit. Review completeness before publication.')
    return {'sections': sections, 'warnings': warnings, 'parserVersion': '2', 'pageNumbers': 'PDF pages / PPTX slides only; other formats retain null page references.'}


def extract(payload):
    raw = base64.b64decode(payload['content'], validate=True)
    return extract_bytes(raw, payload['mime'])


if __name__ == '__main__':
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (680 * 1024 * 1024, 680 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_CPU, (55, 55))
        parser = argparse.ArgumentParser()
        parser.add_argument('--mime')
        args = parser.parse_args()
        if args.mime:
            raw = sys.stdin.buffer.read(MAX_BYTES + 1)
            print(json.dumps(extract_bytes(raw, args.mime)))
        else:
            payload = json.loads(sys.stdin.buffer.read(29 * 1024 * 1024))
            print(json.dumps(extract(payload)))
    except Exception:
        print(json.dumps({'error': 'Document could not be safely extracted. Check the format, encryption and size limits.'}))
        sys.exit(1)
