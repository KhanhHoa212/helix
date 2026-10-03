import math
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from extract import MAX_BYTES, convert_ocr_lines, render_size, validate_pdf


class PdfExtractionTests(unittest.TestCase):
    def test_validate_valid_signature_accepts(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.pdf"
            path.write_bytes(b"%PDF-1.7\nsynthetic unit fixture")
            validate_pdf(path)

    def test_validate_wrong_signature_rejects(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.pdf"
            path.write_bytes(b"not a PDF")
            with self.assertRaises(ValueError):
                validate_pdf(path)

    def test_validate_empty_rejects(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "test.pdf"
            path.touch()
            with self.assertRaises(ValueError):
                validate_pdf(path)

    def test_validate_size_above_limit_rejects_before_read(self):
        path = Mock()
        path.is_file.return_value = True
        path.stat.return_value.st_size = MAX_BYTES + 1
        with self.assertRaises(ValueError):
            validate_pdf(path)
        path.open.assert_not_called()

    def test_render_a4_has_bounded_dimensions(self):
        self.assertEqual((1488, 2105), render_size(595, 842))

    def test_render_invalid_dimensions_rejects(self):
        for width, height in [(0, 100), (-1, 100), (math.nan, 100), (math.inf, 100), (50000, 50000)]:
            with self.subTest(width=width, height=height), self.assertRaises(ValueError):
                render_size(width, height)

    def test_ocr_low_confidence_text_is_not_silently_dropped(self):
        result = SimpleNamespace(txts=["question?"], scores=[.2], boxes=[[[0, 0], [100, 0], [100, 10], [0, 10]]])
        lines = convert_ocr_lines(result, 200, 100)
        self.assertEqual("question?", lines[0]["text"])
        self.assertEqual(.2, lines[0]["confidence"])
        self.assertEqual([.5, .1], lines[0]["box"][2])

    def test_ocr_missing_text_returns_empty(self):
        self.assertEqual([], convert_ocr_lines(SimpleNamespace(txts=None), 100, 100))

    def test_ocr_mismatched_output_lengths_rejects(self):
        with self.assertRaises(ValueError):
            convert_ocr_lines(SimpleNamespace(txts=["a"], scores=[], boxes=[]), 100, 100)

    def test_ocr_invalid_confidence_rejects(self):
        with self.assertRaises(ValueError):
            convert_ocr_lines(SimpleNamespace(txts=["a"], scores=[math.nan], boxes=[[]]), 100, 100)


if __name__ == "__main__":
    unittest.main()
