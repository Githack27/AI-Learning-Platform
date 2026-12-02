"""Offline PDF renderer/OCR. Runs only in a bounded, disposable subprocess."""
import base64
import csv
import io
import os
import subprocess
from xml.sax.saxutils import escape

MAX_BYTES = 25 * 1024 * 1024
MAX_PAGES = 20


def validate_pdf(raw):
    from pypdf import PdfReader
    if not raw.startswith(b'%PDF-') or len(raw) > MAX_BYTES or b'%%EOF' not in raw[-2048:]:
        raise ValueError('Invalid PDF.')
    reader = PdfReader(io.BytesIO(raw), strict=True)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= MAX_PAGES:
        raise ValueError('Encrypted PDF or invalid page count.')
    # Reject active content and attachments throughout the object graph, not just
    # the catalog. Bound traversal to prevent hostile recursive object graphs.
    seen = set()
    forbidden = {'/JS', '/JavaScript', '/AA', '/OpenAction', '/EmbeddedFiles', '/EF', '/XFA', '/RichMedia', '/AcroForm'}

    def walk(obj, depth=0):
        if depth > 40 or len(seen) > 60000:
            raise ValueError('PDF structure is too complex.')
        marker = (getattr(obj, 'idnum', None), getattr(obj, 'generation', None)) if hasattr(obj, 'idnum') else id(obj)
        if marker in seen:
            return
        seen.add(marker)
        if hasattr(obj, 'get_object'):
            obj = obj.get_object()
        if isinstance(obj, dict):
            if forbidden.intersection(obj.keys()) or str(obj.get('/S')) in ('/JavaScript', '/Launch', '/SubmitForm', '/ImportData', '/GoToR'):
                raise ValueError('Active or embedded PDF content is not allowed.')
            for value in obj.values():
                walk(value, depth + 1)
        elif isinstance(obj, (list, tuple)):
            for value in obj:
                walk(value, depth + 1)
    walk(reader.trailer['/Root'])
    return reader


def extract_scan(raw):
    validate_pdf(raw)
    import pypdfium2 as pdfium
    document = pdfium.PdfDocument(raw)
    pages = []
    try:
        for index in range(len(document)):
            page = document[index]
            try:
                width, height = page.get_size()
                if width <= 0 or height <= 0 or width * height > 3_000_000:
                    raise ValueError('Oversized PDF page.')
                scale = min(2.5, (6_000_000 / (width * height)) ** 0.5)
                bitmap = page.render(scale=scale)
                preview = None
                try:
                    image = bitmap.to_pil()
                    data = io.BytesIO()
                    image.save(data, format='PNG')
                    image.thumbnail((1800, 1800))
                    preview = io.BytesIO()
                    image.convert('RGB').save(preview, format='JPEG', quality=78)
                    if preview.tell() > 500000:
                        raise ValueError('Raster page exceeds transmission limit.')
                    image.close()
                finally:
                    bitmap.close()
                # Raster OCR is used even for text PDFs: hidden text layers must
                # not override the visible student answer used for marking.
                process = subprocess.run(['tesseract', 'stdin', 'stdout', '-l', 'eng', '--psm', '3', 'tsv'], input=data.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=35, check=True, env={**os.environ, 'OMP_THREAD_LIMIT': '1'})
                data.close()
                if len(process.stdout) > 2 * 1024 * 1024:
                    raise ValueError('OCR output too large.')
                lines, confidences = {}, []
                for word in csv.DictReader(io.StringIO(process.stdout.decode('utf-8')), delimiter='\t', quoting=csv.QUOTE_NONE):
                    text = (word.get('text') or '').strip()
                    if not text:
                        continue
                    group = (word['block_num'], word['par_num'], word['line_num'])
                    lines.setdefault(group, []).append(text)
                    conf = float(word['conf'])
                    if conf >= 0:
                        confidences.append(conf)
                text = '\n'.join(' '.join(words) for words in lines.values())
                if len(text) > 12000:
                    raise ValueError('Page text exceeds assessment limit.')
                confidence = sum(confidences) / len(confidences) if confidences else 0
                # Even good OCR is uncertain if many individual words are poor.
                if confidences and sum(c < 35 for c in confidences) / len(confidences) > .15:
                    confidence = min(confidence, 60)
                pages.append({'page': index + 1, 'text': text, 'confidence': round(confidence, 1), 'image': base64.b64encode(preview.getvalue()).decode('ascii')})
                preview.close()
            finally:
                page.close()
    finally:
        document.close()
    return {'pages': pages, 'engine': 'tesseract-raster-v1', 'handwritingCaution': True}


def render_paper(paper):
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, KeepTogether
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    font = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    pdfmetrics.registerFont(TTFont('Assessment', font))
    pdfmetrics.registerFont(TTFont('AssessmentBold', font.replace('.ttf', '-Bold.ttf')))
    styles = {
        'title': ParagraphStyle('title', fontName='AssessmentBold', fontSize=19, leading=25, textColor=colors.HexColor('#115e59'), spaceAfter=12),
        'heading': ParagraphStyle('heading', fontName='AssessmentBold', fontSize=11, leading=17, spaceAfter=7),
        'body': ParagraphStyle('body', fontName='Assessment', fontSize=10.5, leading=17, spaceAfter=9, wordWrap='CJK'),
        'small': ParagraphStyle('small', fontName='Assessment', fontSize=9, leading=14, textColor=colors.HexColor('#475569'), spaceAfter=8),
    }

    def paragraph(text, style='body'):
        return Paragraph(escape(str(text)).replace('\n', '<br/>'), styles[style])

    output = io.BytesIO()
    doc = SimpleDocTemplate(output, pagesize=A4, rightMargin=48, leftMargin=48, topMargin=46, bottomMargin=52, title=paper['title'], author='Learning Platform')
    story = [paragraph('CHAPTER ASSESSMENT', 'small'), paragraph(paper['title'], 'title'), paragraph(f"{paper['subject']} | {paper['chapter']}", 'heading'), paragraph(f"Time: {paper['durationMinutes']} minutes | Total: {paper['totalMarks']} marks", 'small'), paragraph('Name: _________________________     Date: _______________', 'body'), Spacer(1, 8)]
    for instruction in paper['instructions']:
        story.append(paragraph('- ' + instruction, 'small'))
    story.append(Spacer(1, 12))
    for q in paper['questions']:
        story.append(KeepTogether([paragraph(f"Question {q['number']} | {q['marks']} marks", 'heading'), paragraph(q['prompt']), Spacer(1, 14)]))

    def footer(canvas, document):
        canvas.setFont('Assessment', 8)
        canvas.setFillColor(colors.HexColor('#64748b'))
        canvas.drawString(48, 29, 'Assessment ' + paper.get('reference', '')[:36])
        canvas.drawRightString(A4[0] - 48, 29, f'Page {document.page}')

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
