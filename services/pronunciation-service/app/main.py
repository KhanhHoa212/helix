import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS, PORT
from app.routers import health, assessment, tts
from app.services.g2p_service import PhonemeConverter
from app.services.gop_engine import PronunciationScorer
from app.services.gemini_coach import GeminiPronunciationCoach

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pronunciation_service")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("====================================================")
    logger.info(" Initializing HELIX Pronunciation Assessment Service")
    logger.info("====================================================")
    
    # 1. Khởi tạo bộ chuyển đổi ngữ âm G2P
    logger.info("[1/3] Loading G2P Converter (CMUdict + IPA)...")
    app.state.g2p = PhonemeConverter()

    # 2. Khởi tạo mô hình âm học Wav2Vec2 CTC-GOP
    logger.info("[2/3] Loading Wav2Vec2 Acoustic Model...")
    app.state.scorer = PronunciationScorer()

    # 3. Khởi tạo trợ lý sư phạm Gemini Coach
    logger.info("[3/3] Initializing Gemini Pedagogical Coach...")
    app.state.coach = GeminiPronunciationCoach()

    logger.info("All engines loaded successfully. Service ready on port %d!", PORT)
    yield
    logger.info("Shutting down HELIX Pronunciation Assessment Service.")


app = FastAPI(
    title="HELIX Pronunciation Assessment Service",
    description="Microservice chấm điểm phát âm tiếng Anh chuẩn hóa theo âm vị (Phoneme-level CTC-GOP) và huấn luyện khẩu hình cùng Gemini AI.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(health.router)
app.include_router(assessment.router)
app.include_router(tts.router)


@app.get("/")
async def root():
    return {
        "message": "HELIX Pronunciation Assessment Service is running.",
        "docs": "/docs",
        "health": "/health",
        "assess_url": "/api/v1/pronunciation/assess",
        "phonemize_url": "/api/v1/pronunciation/phonemize",
        "tts_url": "/api/v1/tts/synthesize",
    }
