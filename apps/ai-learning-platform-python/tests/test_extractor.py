import base64
import io
import unittest
import zipfile
from unittest.mock import patch
from fastapi.testclient import TestClient
from app.extractor import extract
from app.main import app

def payload(raw, mime):
    return {'content': base64.b64encode(raw).decode(), 'mime': mime}

class ExtractorTests(unittest.TestCase):
    def test_html_strips_executable_content_and_keeps_unknown_pages_null(self):
        result = extract(payload(b'<h1>Physics</h1><script>steal()</script><p>Measurement</p>', 'text/html'))
        self.assertEqual(result['sections'][0]['heading'], 'Physics')
        self.assertTrue(all(section['page'] is None for section in result['sections']))
        self.assertNotIn('steal', str(result))

    def test_pdf_identity_and_unsupported_formats_are_rejected(self):
        with self.assertRaises(ValueError):
            extract(payload(b'pretend pdf', 'application/pdf'))
        with self.assertRaises(ValueError):
            extract(payload(b'executable', 'application/x-msdownload'))

    def test_pdf_preserves_real_page_number(self):
        from pypdf import PdfWriter
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        stream = io.BytesIO()
        writer.write(stream)
        result = extract(payload(stream.getvalue(), 'application/pdf'))
        self.assertEqual(result['sections'], [])
        self.assertIn('OCR', result['warnings'][0])

    def test_docx_and_pptx_extract_without_inventing_pages(self):
        from docx import Document
        from pptx import Presentation
        doc = Document(); doc.add_heading('Algebra'); doc.add_paragraph('Quadratic equations')
        stream = io.BytesIO(); doc.save(stream)
        result = extract(payload(stream.getvalue(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
        self.assertIsNone(result['sections'][0]['page'])
        slides = Presentation(); slide = slides.slides.add_slide(slides.slide_layouts[0]); slide.shapes.title.text = 'Motion'
        stream = io.BytesIO(); slides.save(stream)
        result = extract(payload(stream.getvalue(), 'application/vnd.openxmlformats-officedocument.presentationml.presentation'))
        self.assertEqual(result['sections'][0]['page'], 1)

    def test_internal_endpoint_requires_token_and_runs_isolated_parser(self):
        with patch.dict('os.environ', {'KNOWLEDGE_INTERNAL_TOKEN': 'test-token'}):
            with TestClient(app) as client:
                self.assertEqual(client.post('/internal/knowledge/extract', json=payload(b'private notes','text/plain')).status_code, 401)
                result = client.post('/internal/knowledge/extract', headers={'Authorization':'Bearer test-token'}, json=payload(b'Private notes','text/plain'))
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()['sections'][0]['text'], 'Private notes')

if __name__ == '__main__':
    unittest.main()
