import hashlib
import logging
import uuid
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple
import edge_tts

from app.config import CACHE_DIR, DEFAULT_VOICE, DEFAULT_RATE, DEFAULT_PITCH

logger = logging.getLogger("ai_voice_service.tts")

# Voices used by the AI Speaking personas. The Multilingual ones are the newer conversational
# voices: they follow punctuation and interjections, so replies sound far less flat.
CURATED_VOICES: List[Dict[str, Any]] = [
    {"id": "en-US-AvaMultilingualNeural", "name": "Ava (US)", "gender": "Female", "locale": "en-US", "style": "Expressive, caring, friendly"},
    {"id": "en-US-EmmaMultilingualNeural", "name": "Emma (US)", "gender": "Female", "locale": "en-US", "style": "Cheerful, clear, conversational"},
    {"id": "en-US-AndrewMultilingualNeural", "name": "Andrew (US)", "gender": "Male", "locale": "en-US", "style": "Warm, confident, authentic"},
    {"id": "en-US-BrianMultilingualNeural", "name": "Brian (US)", "gender": "Male", "locale": "en-US", "style": "Approachable, casual, sincere"},
    {"id": "en-AU-WilliamMultilingualNeural", "name": "William (AU)", "gender": "Male", "locale": "en-AU", "style": "Australian, friendly, positive"},
    {"id": "en-GB-SoniaNeural", "name": "Sonia (UK)", "gender": "Female", "locale": "en-GB", "style": "British, precise"},
    {"id": "en-GB-RyanNeural", "name": "Ryan (UK)", "gender": "Male", "locale": "en-GB", "style": "British, articulate"},
]


def compute_cache_key(text: str, voice: str, rate: str, pitch: str) -> str:
    """Generate deterministic hash for caching audio files."""
    payload = f"{voice.strip()}:{rate.strip()}:{pitch.strip()}:{text.strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class TtsService:
    def __init__(self, cache_dir: Path = CACHE_DIR):
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def get_curated_voices(self) -> List[Dict[str, Any]]:
        return CURATED_VOICES

    async def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        rate: Optional[str] = None,
        pitch: Optional[str] = None,
    ) -> Path:
        """
        Synthesize speech from text using Microsoft Edge Neural TTS.
        Returns the path to the cached MP3 file.
        """
        clean_text = text.strip()
        if not clean_text:
            raise ValueError("Text cannot be empty.")

        effective_voice = (voice or DEFAULT_VOICE).strip()
        effective_rate = (rate or DEFAULT_RATE).strip()
        effective_pitch = (pitch or DEFAULT_PITCH).strip()

        cache_key = compute_cache_key(
            clean_text, effective_voice, effective_rate, effective_pitch
        )
        file_path = self.cache_dir / f"{cache_key}.mp3"

        # Check Cache Hit
        if file_path.exists() and file_path.stat().st_size > 0:
            logger.debug("TTS Cache HIT for key: %s (%s)", cache_key, effective_voice)
            return file_path

        # Cache Miss: Synthesize using edge-tts
        logger.info(
            "TTS Synthesizing [%s] text: '%s...'",
            effective_voice,
            clean_text[:40],
        )
        communicate = edge_tts.Communicate(
            text=clean_text,
            voice=effective_voice,
            rate=effective_rate,
            pitch=effective_pitch,
        )

        temp_path = self.cache_dir / f"{cache_key}.{uuid.uuid4().hex}.tmp"
        try:
            await communicate.save(str(temp_path))
            temp_path.replace(file_path)
            logger.info("TTS Synthesis complete: %s (size: %d bytes)", file_path.name, file_path.stat().st_size)
            return file_path
        except Exception as ex:
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
            logger.error("TTS Synthesis error for '%s': %s", clean_text[:40], ex)
            raise

    async def synthesize_stream(
        self,
        text: str,
        voice: Optional[str] = None,
        rate: Optional[str] = None,
        pitch: Optional[str] = None,
    ) -> Tuple[Optional[Path], Optional[AsyncIterator[bytes]]]:
        """
        Like synthesize(), but on a cache miss the MP3 is sent while it is being synthesized, so
        playback starts after the first chunk (a few hundred ms) instead of after the whole
        sentence. The audio is written to the cache at the same time and kept only if complete.

        Returns (cached_path, None) on a cache hit, else (None, chunks). The first chunk is fetched
        before returning, so a synthesis that fails at once raises here (and becomes an HTTP error).
        """
        clean_text = text.strip()
        if not clean_text:
            raise ValueError("Text cannot be empty.")

        effective_voice = (voice or DEFAULT_VOICE).strip()
        effective_rate = (rate or DEFAULT_RATE).strip()
        effective_pitch = (pitch or DEFAULT_PITCH).strip()
        cache_key = compute_cache_key(clean_text, effective_voice, effective_rate, effective_pitch)
        file_path = self.cache_dir / f"{cache_key}.mp3"

        if file_path.exists() and file_path.stat().st_size > 0:
            return file_path, None

        logger.info("TTS Streaming [%s] text: '%s...'", effective_voice, clean_text[:40])
        source = edge_tts.Communicate(
            text=clean_text,
            voice=effective_voice,
            rate=effective_rate,
            pitch=effective_pitch,
        ).stream()

        async def next_audio() -> Optional[bytes]:
            async for chunk in source:
                if chunk["type"] == "audio" and chunk["data"]:
                    return chunk["data"]
            return None

        first = await next_audio()
        if first is None:
            await source.aclose()
            raise RuntimeError("No audio was received from the speech service.")

        temp_path = self.cache_dir / f"{cache_key}.{uuid.uuid4().hex}.tmp"

        async def chunks() -> AsyncIterator[bytes]:
            complete = False
            try:
                with open(temp_path, "wb") as cache_file:
                    cache_file.write(first)
                    yield first
                    while (data := await next_audio()) is not None:
                        cache_file.write(data)
                        yield data
                complete = True
            finally:
                await source.aclose()
                if complete and temp_path.exists() and temp_path.stat().st_size > 0:
                    temp_path.replace(file_path)
                    logger.info("TTS Stream complete: %s (size: %d bytes)", file_path.name, file_path.stat().st_size)
                else:
                    # Client went away or synthesis broke: never cache a partial file.
                    temp_path.unlink(missing_ok=True)

        return None, chunks()


tts_service = TtsService()
