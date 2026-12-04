"""Quality signals of a recording and of its alignment (pure numpy, no model is loaded)."""
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services.gop_engine import alignment_quality, audio_quality  # noqa: E402

SR = 16000


def _tone(seconds: float, amplitude: float = 0.2) -> np.ndarray:
    t = np.arange(int(seconds * SR)) / SR
    return (amplitude * np.sin(2 * np.pi * 220 * t)).astype(np.float32)


def _silence(seconds: float, amplitude: float = 0.0005) -> np.ndarray:
    rng = np.random.default_rng(0)
    return (amplitude * rng.standard_normal(int(seconds * SR))).astype(np.float32)


def test_clean_speech_has_voiced_frames_and_a_wide_snr():
    q = audio_quality(np.concatenate([_silence(0.5), _tone(1.5), _silence(0.5)]))

    assert 0.4 < q["voiced_ratio"] < 0.8
    assert q["clipping_ratio"] == 0.0
    assert q["snr_db"] > 20


def test_flat_noise_has_a_narrow_snr():
    noise = (0.1 * np.random.default_rng(1).standard_normal(3 * SR)).astype(np.float32)

    assert audio_quality(noise)["snr_db"] < 6


def test_clipping_is_counted():
    q = audio_quality(np.clip(_tone(1.0, amplitude=0.9) * 3, -1, 1))

    assert q["clipping_ratio"] > 0.1


def test_too_short_to_frame_does_not_crash():
    q = audio_quality(_tone(0.01))

    assert q["voiced_ratio"] == 0.0


def test_alignment_quality_of_a_good_match():
    q = alignment_quality([math.log(0.9)] * 10, forced_ll=-5.0, free_ll=-4.0)

    assert q["heard_rate"] == 1.0
    assert q["ll_gap"] == 0.1  # (free - forced) / 10 phones


def test_alignment_quality_of_a_wrong_text():
    q = alignment_quality([math.log(0.01)] * 10, forced_ll=-90.0, free_ll=-10.0)

    assert q["heard_rate"] == 0.0
    assert q["ll_gap"] == 8.0
