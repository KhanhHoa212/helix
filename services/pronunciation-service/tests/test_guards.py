"""Internal key check and silence trimming (no model is loaded: the app lifespan never runs here)."""
import sys
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app.main as main_module  # noqa: E402
from app.services.gop_engine import trim_silence  # noqa: E402

SR = 16000


def _tone(seconds: float, amplitude: float = 0.2) -> np.ndarray:
    t = np.arange(int(seconds * SR)) / SR
    return (amplitude * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


def _silence(seconds: float, amplitude: float = 0.0005) -> np.ndarray:
    rng = np.random.default_rng(0)
    return (amplitude * rng.standard_normal(int(seconds * SR))).astype(np.float32)


def test_key_required_when_configured(monkeypatch):
    monkeypatch.setattr(main_module, "INTERNAL_API_KEY", "secret-123")
    client = TestClient(main_module.app)

    assert client.get("/").status_code == 401
    assert client.get("/", headers={"X-Internal-Key": "wrong"}).status_code == 401
    assert client.get("/", headers={"X-Internal-Key": "secret-123"}).status_code == 200
    # Azure / Docker health checks carry no key.
    assert client.get("/health").status_code == 200


def test_no_key_configured_keeps_service_open(monkeypatch):
    monkeypatch.setattr(main_module, "INTERNAL_API_KEY", "")
    client = TestClient(main_module.app)

    assert client.get("/").status_code == 200


def test_trim_removes_long_leading_and_trailing_silence():
    audio = np.concatenate([_silence(10.0), _tone(1.5), _silence(3.0)])

    trimmed = trim_silence(audio, SR)

    # 1.5 s of speech plus at most 0.25 s padding on each side.
    assert 1.5 * SR <= trimmed.size <= 2.05 * SR


def test_trim_keeps_quiet_onset_inside_padding():
    # A soft /h/-like onset just before the vowel must survive.
    audio = np.concatenate([_silence(2.0), _tone(0.08, amplitude=0.004), _tone(1.0)])

    trimmed = trim_silence(audio, SR)

    assert trimmed.size >= int(1.08 * SR)


def test_trim_leaves_unclear_audio_alone():
    noise_only = _silence(3.0, amplitude=0.0001)
    short = _tone(0.04)

    assert trim_silence(noise_only, SR).size == noise_only.size
    assert trim_silence(short, SR).size == short.size
