"""
Text-to-Speech cho giọng AI Speaking, dùng giọng neural của Microsoft Edge qua thư viện edge-tts.

Chuyển từ ai-voice-service sang đây để chỉ phải deploy một service Python. Âm thanh được cache theo
SHA-256 của (voice, rate, pitch, text); khi chưa có trong cache thì vừa tổng hợp vừa gửi về, để trình
duyệt phát được ngay sau chunk đầu tiên.
"""
import hashlib
import logging
import uuid
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import edge_tts

from app.config import (
    TTS_CACHE_DIR,
    TTS_CACHE_MAX_FILES,
    TTS_DEFAULT_PITCH,
    TTS_DEFAULT_RATE,
    TTS_DEFAULT_VOICE,
)

logger = logging.getLogger("pronunciation_service.tts")

# Voices used by the AI Speaking personas. Standard (non-Multilingual) voices: measured on
# 2026-11-24 the Multilingual ones took 1-3.6 s to the first audio chunk (up to 5.5 s, one 19.6 s),
# Andrew Multilingual returned no audio on most requests and William (AU) on every one, while these
# answered in about 0.5-0.65 s without failing. The time to first audio is the learner's wait before
# the AI starts talking, so it outweighs the Multilingual voices' livelier delivery.
CURATED_VOICES: List[Dict[str, Any]] = [
    {"id": "en-US-AvaNeural", "name": "Ava (US)", "gender": "Female", "locale": "en-US", "style": "Expressive, caring, friendly"},
    {"id": "en-US-JennyNeural", "name": "Jenny (US)", "gender": "Female", "locale": "en-US", "style": "Friendly, clear, conversational"},
    {"id": "en-US-GuyNeural", "name": "Guy (US)", "gender": "Male", "locale": "en-US", "style": "Warm, lively"},
    {"id": "en-US-ChristopherNeural", "name": "Christopher (US)", "gender": "Male", "locale": "en-US", "style": "Calm, reliable"},
    {"id": "en-GB-SoniaNeural", "name": "Sonia (UK)", "gender": "Female", "locale": "en-GB", "style": "British, precise"},
    {"id": "en-GB-RyanNeural", "name": "Ryan (UK)", "gender": "Male", "locale": "en-GB", "style": "British, articulate"},
]

# Prune the cache once every this many new files, not on every write.
_PRUNE_EVERY = 100


def compute_cache_key(text: str, voice: str, rate: str, pitch: str) -> str:
    """Generate deterministic hash for caching audio files."""
    payload = f"{voice.strip()}:{rate.strip()}:{pitch.strip()}:{text.strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class TtsService:
    def __init__(self, cache_dir: Path = TTS_CACHE_DIR, max_files: int = TTS_CACHE_MAX_FILES):
        self.cache_dir = cache_dir
        self.max_files = max_files
        self._writes = 0
        self.cache_dir.mkdir(parents=True, exist_ok=True)

    def get_curated_voices(self) -> List[Dict[str, Any]]:
        return CURATED_VOICES

    def _resolve(
        self, text: str, voice: Optional[str], rate: Optional[str], pitch: Optional[str]
    ) -> Tuple[str, str, str, str, Path]:
        clean_text = text.strip()
        if not clean_text:
            raise ValueError("Text cannot be empty.")
        effective_voice = (voice or TTS_DEFAULT_VOICE).strip()
        effective_rate = (rate or TTS_DEFAULT_RATE).strip()
        effective_pitch = (pitch or TTS_DEFAULT_PITCH).strip()
        key = compute_cache_key(clean_text, effective_voice, effective_rate, effective_pitch)
        return clean_text, effective_voice, effective_rate, effective_pitch, self.cache_dir / f"{key}.mp3"

    @staticmethod
    def _cached(file_path: Path) -> bool:
        return file_path.exists() and file_path.stat().st_size > 0

    def _stored(self, file_path: Path) -> None:
        """Called after a new MP3 lands in the cache; now and then drops the oldest files."""
        self._writes += 1
        if self.max_files <= 0 or self._writes % _PRUNE_EVERY:
            return
        try:
            files = sorted(self.cache_dir.glob("*.mp3"), key=lambda p: p.stat().st_mtime)
            for old in files[: max(0, len(files) - self.max_files)]:
                old.unlink(missing_ok=True)
        except OSError as ex:
            logger.warning("TTS cache prune failed: %s", ex)

    async def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        rate: Optional[str] = None,
        pitch: Optional[str] = None,
    ) -> Path:
        """Synthesizes the whole sentence into the cache and returns the MP3 path."""
        clean_text, eff_voice, eff_rate, eff_pitch, file_path = self._resolve(text, voice, rate, pitch)
        if self._cached(file_path):
            return file_path

        logger.info("TTS Synthesizing [%s] text: '%s...'", eff_voice, clean_text[:40])
        communicate = edge_tts.Communicate(text=clean_text, voice=eff_voice, rate=eff_rate, pitch=eff_pitch)
        temp_path = file_path.with_name(f"{file_path.stem}.{uuid.uuid4().hex}.tmp")
        try:
            await communicate.save(str(temp_path))
            if not self._cached(temp_path):
                raise RuntimeError("No audio was received from the speech service.")
            temp_path.replace(file_path)
            self._stored(file_path)
            return file_path
        except Exception as ex:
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
        before returning, so a synthesis that fails at once raises here (and becomes an HTTP error,
        which makes the browser fall back to its own voice).
        """
        clean_text, eff_voice, eff_rate, eff_pitch, file_path = self._resolve(text, voice, rate, pitch)
        if self._cached(file_path):
            return file_path, None

        logger.info("TTS Streaming [%s] text: '%s...'", eff_voice, clean_text[:40])
        source = edge_tts.Communicate(
            text=clean_text, voice=eff_voice, rate=eff_rate, pitch=eff_pitch
        ).stream()

        async def next_audio() -> Optional[bytes]:
            async for chunk in source:
                if chunk["type"] == "audio" and chunk["data"]:
                    return chunk["data"]
            return None

        try:
            first = await next_audio()
        except Exception:
            await source.aclose()
            raise
        if first is None:
            await source.aclose()
            raise RuntimeError("No audio was received from the speech service.")

        temp_path = file_path.with_name(f"{file_path.stem}.{uuid.uuid4().hex}.tmp")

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
                if complete and self._cached(temp_path):
                    temp_path.replace(file_path)
                    self._stored(file_path)
                else:
                    # Client went away or synthesis broke: never cache a partial file.
                    temp_path.unlink(missing_ok=True)

        return None, chunks()


tts_service = TtsService()
