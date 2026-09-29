"""Local-only PDF extraction. Output is a PRIVATE, unreviewed document, never a test.

CLI: python extract.py input.pdf new-output-directory
Only the setup command (--warmup) may download public OCR model weights.
Runtime requires cached model files and disables network access in this process.
The caller must enforce a process timeout and kill its process tree on cancellation.
"""
from __future__ import annotations

import argparse
from contextlib import closing
import hashlib
import json
import math
import os
from pathlib import Path
import socket
import sys

MAX_BYTES = 50 * 1024 * 1024
MAX_PAGES = 60
MAX_PIXELS = 12_000_000
MAX_TEXT = 100_000
MAX_TOTAL_TEXT = 1_000_000
SCALE = 2.5  # 180 dpi; process one page at a time.


def validate_pdf(path: Path) -> None:
    if not path.is_file() or not 5 <= path.stat().st_size <= MAX_BYTES:
        raise ValueError("PDF must be nonempty and at most 50 MiB.")
    with path.open("rb") as stream:
        if stream.read(5) != b"%PDF-":
            raise ValueError("File does not have a PDF signature.")


def render_size(width: float, height: float) -> tuple[int, int]:
    if not math.isfinite(width) or not math.isfinite(height) or width <= 0 or height <= 0:
        raise ValueError("Invalid PDF page dimensions.")
    size = (math.ceil(width * SCALE), math.ceil(height * SCALE))
    if size[0] * size[1] > MAX_PIXELS:
        raise ValueError("PDF page exceeds the 12-megapixel rendering limit.")
    return size


def convert_ocr_lines(result, width: int, height: int) -> list[dict]:
    """Keep engine order and coordinates; never drop low-confidence recognized text."""
    if result.txts is None:
        return []
    lines = []
    for text, score, box in zip(result.txts, result.scores, result.boxes, strict=True):
        if not math.isfinite(float(score)):
            raise ValueError("OCR returned an invalid confidence.")
        lines.append({
            "text": str(text), "confidence": float(score),
            "box": [[max(0, min(1, float(x) / width)), max(0, min(1, float(y) / height))] for x, y in box],
        })
    return lines


def disable_network() -> None:
    def denied(*args, **kwargs):
        raise RuntimeError("Network access is disabled during PDF processing. Run --warmup during setup.")
    socket.create_connection = denied
    socket.socket.connect = denied
    socket.socket.connect_ex = denied


def create_ocr(model_dir: Path):
    from rapidocr import RapidOCR
    return RapidOCR(params={
        "Global.model_root_dir": str(model_dir),
        "Global.log_level": "error",
        "Global.text_score": 0.0,
        "EngineConfig.onnxruntime.intra_op_num_threads": 2,
        "EngineConfig.onnxruntime.inter_op_num_threads": 1,
    })


def extract(path: Path, output: Path, model_dir: Path) -> dict:
    import pypdfium2 as pdfium
    import numpy as np
    validate_pdf(path)
    if output.exists():
        raise ValueError("Output directory must not already exist.")
    output.mkdir(parents=True, mode=0o700)
    disable_network()
    engine = None
    pages = []
    total_text = 0
    with pdfium.PdfDocument(path) as document:
        if not 1 <= len(document) <= MAX_PAGES:
            raise ValueError("PDF must contain 1–60 pages; split large documents before import.")
        # Encrypted PDFs are not supported, even if an empty user password can open them.
        if pdfium.raw.FPDF_GetSecurityHandlerRevision(document) != -1:
            raise ValueError("Encrypted PDF is not supported. Export an unencrypted copy.")
        for index in range(len(document)):
            with closing(document[index]) as page:
                render_size(*page.get_size())
                with closing(page.get_textpage()) as text_page:
                    if text_page.count_chars() > MAX_TEXT:
                        raise ValueError("PDF page contains too much text.")
                    text = text_page.get_text_bounded().replace("\r\n", "\n")
                warnings = ["Review original layout, pictures, reading passages and answer-key boundaries."]
                blocks = []
                with closing(page.render(scale=SCALE)) as bitmap:
                    with bitmap.to_pil().convert("RGB") as image:
                        image_name = f"page-{index + 1}.png"
                        image.save(output / image_name)
                        # Text layers can be incomplete; always preserve the raster for comparison.
                        if len(text.strip()) < 30:
                            if engine is None:
                                engine = create_ocr(model_dir)
                            blocks = convert_ocr_lines(engine(np.asarray(image)[:, :, ::-1]), image.width, image.height)
                            text = "\n".join(line["text"] for line in blocks)
                            method = "ocr"
                            warnings.append("OCR is not verified; compare every question with the page image.")
                            if any(line["confidence"] < .9 for line in blocks):
                                warnings.append("Low-confidence text detected. Manual correction is required.")
                        else:
                            method = "text"
                if not text.strip():
                    warnings.append("No text recognized. The page may contain pictures, blanks or unsupported content.")
                total_text += len(text)
                if len(text) > MAX_TEXT or total_text > MAX_TOTAL_TEXT:
                    raise ValueError("Extracted text exceeds the document limit.")
                pages.append({"number": index + 1, "text": text, "method": method,
                              "warnings": warnings, "imageFile": image_name, "blocks": blocks})
                print(f"Processed page {index + 1}/{len(document)}", file=sys.stderr, flush=True)
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    manifest = {"schemaVersion": 1, "sha256": digest, "pageCount": len(pages), "pages": pages}
    (output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", nargs="?", type=Path)
    parser.add_argument("output", nargs="?", type=Path)
    parser.add_argument("--model-dir", type=Path, default=Path(__file__).parent / ".ocr-models")
    parser.add_argument("--warmup", action="store_true")
    parser.add_argument("--crop", nargs=4, type=float, metavar=("X", "Y", "WIDTH", "HEIGHT"))
    args = parser.parse_args()
    try:
        if args.warmup:
            import numpy as np
            engine = create_ocr(args.model_dir)
            # Version 3.9.2 initializes all three models in the constructor.
            engine(np.full((80, 240, 3), 255, dtype=np.uint8))
            print("Local OCR models are ready.")
        elif args.crop:
            from PIL import Image
            x, y, width, height = args.crop
            if not all(math.isfinite(v) for v in args.crop) or min(x, y) < 0 or min(width, height) <= 0 or x + width > 1 or y + height > 1:
                raise ValueError("Crop must fit within its source page.")
            if args.source is None or args.output is None or args.output.exists():
                raise ValueError("Crop requires a source and a new output file.")
            with Image.open(args.source) as source:
                if source.width * source.height > MAX_PIXELS:
                    raise ValueError("Source image exceeds pixel limit.")
                box = (math.floor(x * source.width), math.floor(y * source.height),
                       math.ceil((x + width) * source.width), math.ceil((y + height) * source.height))
                with source.crop(box) as cropped:
                    cropped.save(args.output, format="PNG")
        else:
            if args.source is None or args.output is None:
                parser.error("source and output are required")
            extract(args.source, args.output, args.model_dir)
        return 0
    except Exception as error:
        # Do not include extracted text, storage secrets or stack traces in HTTP-visible errors.
        print(f"PDF conversion failed ({type(error).__name__}): {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "2")
    raise SystemExit(main())
