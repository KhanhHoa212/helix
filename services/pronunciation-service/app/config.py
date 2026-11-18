import os
from pathlib import Path
from dotenv import load_dotenv

SERVICE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(SERVICE_DIR / ".env")

HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "5051"))

DEVICE = os.getenv("DEVICE", "cuda" if os.environ.get("CUDA_VISIBLE_DEVICES") else None)
MODEL_ID = os.getenv("MODEL_ID", "facebook/wav2vec2-lv-60-espeak-cv-ft")

# Tham số Sigmoid cơ sở (Baseline cho nhóm Nguyên âm đơn)
# Score(p) = 100 / (1 + exp(-k * (GOP - theta)))
GOP_SIGMOID_THETA = float(os.getenv("GOP_SIGMOID_THETA", "-0.35"))
GOP_SIGMOID_K = float(os.getenv("GOP_SIGMOID_K", "0.80"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

CACHE_DIR = SERVICE_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5250",
    "http://127.0.0.1:5250",
    "*",
]