import io
import subprocess
import unittest
from unittest.mock import patch
from pypdf import PdfWriter, PdfReader
from app.assessments import validate_pdf, extract_scan, render_paper
from app.main import app
from fastapi.testclient import TestClient


def blank_pdf(count=1, encrypted=False, script=False):
    writer = PdfWriter()
    for _ in range(count):
        writer.add_blank_page(width=595, height=842)
    if encrypted:
        writer.encrypt('password')
    if script:
        writer.add_js('alert("unsafe")')
    stream = io.BytesIO()
    writer.write(stream)
    return stream.getvalue()


class AssessmentPdfTests(unittest.TestCase):
    def test_unsafe_pdf_types_encryption_active_content_and_page_bombs_are_rejected(self):
        for raw in (b'not a PDF', blank_pdf(21), blank_pdf(encrypted=True), blank_pdf(script=True)):
            with self.subTest(size=len(raw)), self.assertRaises(ValueError):
                validate_pdf(raw)

    def test_valid_pdf_retains_actual_page_count(self):
        self.assertEqual(len(validate_pdf(blank_pdf(2)).pages), 2)

    def test_ocr_rasterizes_visible_pages_and_preserves_question_numbering(self):
        tsv = b'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n5\t1\t1\t1\t1\t1\t0\t0\t10\t10\t95\t1.\n5\t1\t1\t1\t1\t2\t10\t0\t20\t10\t92\tSets\n'
        with patch('app.assessments.subprocess.run', return_value=subprocess.CompletedProcess([], 0, tsv)) as process:
            result = extract_scan(blank_pdf())
        self.assertEqual(result['pages'][0]['text'], '1. Sets')
        self.assertEqual(result['pages'][0]['page'], 1)
        self.assertGreater(result['pages'][0]['confidence'], 90)
        self.assertTrue(result['pages'][0]['image'])
        args, options = process.call_args
        self.assertEqual(args[0][0], 'tesseract')
        self.assertEqual(options['input'][:8], b'\x89PNG\r\n\x1a\n')
        self.assertNotIn('shell', options)

    def test_question_paper_is_pdf_with_numbered_questions_and_unicode_math(self):
        paper = {'title': 'Sets assessment', 'subject': 'Mathematics', 'chapter': 'Sets', 'durationMinutes': 30, 'totalMarks': 12, 'instructions': ['Write numbered answers only.'], 'questions': [{'number': i, 'marks': 4, 'prompt': 'Explain why 6 ∈ A and 5 ∉ A. Use ℤ and ℝ where needed.'} for i in range(1, 4)], 'reference': 'unit-test'}
        raw = render_paper(paper)
        self.assertTrue(raw.startswith(b'%PDF-'))
        text = '\n'.join(page.extract_text() for page in PdfReader(io.BytesIO(raw)).pages)
        self.assertIn('Question 3', text)
        self.assertIn('6 ∈ A', text)
        self.assertNotIn('expected', text)

    def test_internal_processor_requires_server_secret(self):
        with TestClient(app) as client:
            response = client.post('/internal/assessments/ocr', content=blank_pdf(), headers={'content-type': 'application/pdf'})
        self.assertEqual(response.status_code, 401)


if __name__ == '__main__':
    unittest.main()
