import hashlib
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional
import edge_tts

from app.config import CACHE_DIR, DEFAULT_VOICE, DEFAULT_RATE, DEFAULT_PITCH

logger = logging.getLogger("ai_voice_service.tts")

# Curated list of high-quality Microsoft Edge Neural Voices
CURATED_VOICES: List[Dict[str, Any]] = [
    {
        "id": "en-US-JennyNeural",
        "name": "Jenny (US)",
        "gender": "Female",
        "locale": "en-US",
        "style": "Warm, friendly, natural",
        "roles": ["Barista", "Store Clerk", "Friendly Peer", "Casual Dining"],
    },
    {
        "id": "en-US-GuyNeural",
        "name": "Guy (US)",
        "gender": "Male",
        "locale": "en-US",
        "style": "Casual, young, authentic",
        "roles": ["Classmate", "Store Assistant", "Gym Trainer", "Tech Support"],
    },
    {
        "id": "en-US-AriaNeural",
        "name": "Aria (US)",
        "gender": "Female",
        "locale": "en-US",
        "style": "Professional, empathetic, calm",
        "roles": ["Doctor", "Nurse", "Counselor", "Bank Teller"],
    },
    {
        "id": "en-US-ChristopherNeural",
        "name": "Christopher (US)",
        "gender": "Male",
        "locale": "en-US",
        "style": "Authoritative, distinguished, articulate",
        "roles": ["Job Interviewer", "Executive", "Department Head"],
    },
    {
        "id": "en-US-MichelleNeural",
        "name": "Michelle (US)",
        "gender": "Female",
        "locale": "en-US",
        "style": "Clear, polite, hospitality service",
        "roles": ["Hotel Receptionist", "Flight Attendant", "Customer Service"],
    },
    {
        "id": "en-US-EricNeural",
        "name": "Eric (US)",
        "gender": "Male",
        "locale": "en-US",
        "style": "Confident, energetic, conversational",
        "roles": ["Project Lead", "Colleague", "Sales Associate"],
    },
    {
        "id": "en-GB-SoniaNeural",
        "name": "Sonia (UK)",
        "gender": "Female",
        "locale": "en-GB",
        "style": "British, academic, precise",
        "roles": ["Academic Advisor", "Librarian", "Lecturer"],
    },
    {
        "id": "en-GB-RyanNeural",
        "name": "Ryan (UK)",
        "gender": "Male",
        "locale": "en-GB",
        "style": "British, formal, articulate",
        "roles": ["Senior Interviewer", "University Professor", "Diplomat"],
    },
    {
        "id": "en-AU-NatashaNeural",
        "name": "Natasha (AU)",
        "gender": "Female",
        "locale": "en-AU",
        "style": "Australian, lively, friendly",
        "roles": ["Tour Guide", "Travel Agent", "Backpacker"],
    },
    {
        "id": "en-AU-WilliamNeural",
        "name": "William (AU)",
        "gender": "Male",
        "locale": "en-AU",
        "style": "Australian, casual, warm",
        "roles": ["Outdoor Instructor", "Local Host"],
    },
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

        temp_path = self.cache_dir / f"{cache_key}.tmp"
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


tts_service = TtsService()
