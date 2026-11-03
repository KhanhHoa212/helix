import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CORS_ORIGINS, CACHE_DIR, PORT
from app.routers import tts

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai_voice_service")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing HELIX AI Voice Service (Edge-TTS)...")
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    logger.info("Cache directory ready at: %s", CACHE_DIR)
    yield
    logger.info("Shutting down HELIX AI Voice Service.")


app = FastAPI(
    title="HELIX AI Voice Service",
    description="Low-latency Neural Text-to-Speech service powered by Microsoft Edge-TTS with caching.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(tts.router)


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "helix-ai-voice-service",
        "version": "1.0.0",
        "port": PORT,
    }


@app.get("/")
async def root():
    return {
        "message": "HELIX AI Voice Service is running.",
        "docs": "/docs",
        "health": "/health",
        "synthesize_url": "/api/v1/tts/synthesize",
        "voices_url": "/api/v1/tts/voices",
    }
