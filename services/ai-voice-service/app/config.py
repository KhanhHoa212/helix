import os
from pathlib import Path

# Base Paths
SERVICE_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = SERVICE_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Server Config
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "5050"))

# Default Voice Configuration
DEFAULT_VOICE = os.getenv("DEFAULT_VOICE", "en-US-AvaMultilingualNeural")
DEFAULT_RATE = os.getenv("DEFAULT_RATE", "+0%")
DEFAULT_PITCH = os.getenv("DEFAULT_PITCH", "+0Hz")

# CORS Origins
CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5250",
    "http://127.0.0.1:5250",
    "*",
]
