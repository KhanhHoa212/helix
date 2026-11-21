import asyncio
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from app.services.tts_service import tts_service

router = APIRouter(prefix="/api/v1/tts", tags=["Text-to-Speech"])

_AUDIO_HEADERS = {"Cache-Control": "public, max-age=86400, immutable"}


class WarmupItem(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice: Optional[str] = Field(None, max_length=100)
    rate: Optional[str] = Field(None, max_length=10)
    pitch: Optional[str] = Field(None, max_length=10)


class WarmupRequest(BaseModel):
    items: List[WarmupItem] = Field(..., max_length=20)


@router.get("/voices")
async def get_voices():
    """Returns curated high-quality neural voices mapped to roles."""
    return {"voices": tts_service.get_curated_voices()}


@router.get("/synthesize")
async def synthesize_speech(
    text: str = Query(..., min_length=1, max_length=2000, description="English text to synthesize"),
    voice: Optional[str] = Query(None, max_length=100, description="Microsoft Edge Neural voice id"),
    rate: Optional[str] = Query(None, max_length=10, description="Speech rate modification (e.g. +0%, -10%)"),
    pitch: Optional[str] = Query(None, max_length=10, description="Speech pitch modification (e.g. +0Hz)"),
):
    """
    Synthesize English text to speech with low-latency caching.
    Returns an audio/mpeg stream directly playable in the browser.
    """
    try:
        file_path, chunks = await tts_service.synthesize_stream(text=text, voice=voice, rate=rate, pitch=pitch)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as ex:
        # 502 makes the browser fall back to its own speechSynthesis voice.
        raise HTTPException(status_code=502, detail=f"Speech synthesis failed: {ex}")

    if file_path is not None:
        return FileResponse(
            path=str(file_path),
            media_type="audio/mpeg",
            headers={**_AUDIO_HEADERS, "Accept-Ranges": "bytes"},
        )
    # Cache miss: send the audio while it is synthesized (the browser starts playing at once).
    return StreamingResponse(
        chunks,
        media_type="audio/mpeg",
        headers={**_AUDIO_HEADERS, "X-Accel-Buffering": "no"},
    )


@router.post("/warmup")
async def warmup_cache(payload: WarmupRequest):
    """Pre-synthesizes and caches a short list of phrases (e.g. filler or opening lines)."""

    async def _process_item(item: WarmupItem):
        try:
            path = await tts_service.synthesize(text=item.text, voice=item.voice, rate=item.rate, pitch=item.pitch)
            return {"text": item.text[:30], "voice": item.voice, "status": "cached", "path": path.name}
        except Exception as ex:
            return {"text": item.text[:30], "voice": item.voice, "status": "error", "error": str(ex)}

    results = await asyncio.gather(*[_process_item(item) for item in payload.items])
    return {"total": len(payload.items), "results": results}
