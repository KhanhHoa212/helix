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

# Ngưỡng trạng thái điểm, cùng giá trị với backend (PronunciationFeedbackMerger: >=85 good, >=60 warning)
# và frontend (PronunciationHeatmap). Đổi ở đây thì phải đổi cả hai nơi kia.
GOOD_SCORE = float(os.getenv("GOOD_SCORE", "85"))
FAIR_SCORE = float(os.getenv("FAIR_SCORE", "60"))
# Completeness: một từ được tính là "đã nói" khi điểm từ >= ngưỡng này.
WORD_PRESENT_SCORE = float(os.getenv("WORD_PRESENT_SCORE", "45"))

# Số luồng CPU cho PyTorch (0 = mặc định của torch). Khi chạy song song N yêu cầu chấm điểm
# (backend PronunciationService:MaxConcurrentScoring), đặt khoảng số_nhân / N để các yêu cầu không tranh nhau.
TORCH_NUM_THREADS = int(os.getenv("TORCH_NUM_THREADS", "0"))

# Hiệu chuẩn điểm theo người chấm (fit bằng services/speaking-eval/gop_fit.py trên speechocean762).
# Không có file thì dùng công thức sigmoid chỉnh tay ở trên. GOP_CALIBRATION=off để tắt khi đo baseline.
CALIBRATION_PATH = Path(os.getenv("GOP_CALIBRATION_PATH", str(SERVICE_DIR / "calibration.json")))
GOP_CALIBRATION_ENABLED = os.getenv("GOP_CALIBRATION", "on").lower() != "off"

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

CACHE_DIR = SERVICE_DIR / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# Text-to-Speech (Microsoft Edge neural voices qua thư viện edge-tts) cho giọng AI Speaking.
TTS_CACHE_DIR = Path(os.getenv("TTS_CACHE_DIR", str(CACHE_DIR / "tts")))
TTS_DEFAULT_VOICE = os.getenv("TTS_DEFAULT_VOICE", "en-US-AvaMultilingualNeural")
TTS_DEFAULT_RATE = os.getenv("TTS_DEFAULT_RATE", "+0%")
TTS_DEFAULT_PITCH = os.getenv("TTS_DEFAULT_PITCH", "+0Hz")
# Câu trả lời của AI hầu như không lặp lại, nên cache chỉ giữ tối đa chừng này file MP3 (xoá file cũ nhất).
TTS_CACHE_MAX_FILES = int(os.getenv("TTS_CACHE_MAX_FILES", "3000"))

# Khoá nội bộ: chỉ backend được gọi service (header X-Internal-Key, cùng giá trị với
# PronunciationService__ApiKey của backend). Để trống thì không kiểm tra (chạy local, hoặc lúc mới deploy
# trước khi đặt khoá). /health luôn mở cho health check của Azure và Docker.
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "").strip()

# Giới hạn bản ghi được chấm. Thời lượng tính SAU khi cắt im lặng đầu/cuối; dài hơn thì từ chối (400)
# thay vì chiếm một luồng CPU hàng chục giây. Frontend ghi tối đa 60 s mỗi lượt.
MAX_AUDIO_SECONDS = float(os.getenv("MAX_AUDIO_SECONDS", "60"))
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(12 * 1024 * 1024)))

# Trình duyệt không gọi thẳng service (giọng AI đi qua /api/tts của backend), nên chỉ cho phép các
# origin chạy local để thử /docs. Không dùng "*".
CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5250",
    "http://127.0.0.1:5250",
]