"""build_quality: signals always reported, verdict only for transcripts, and applied only when enforcement is on."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app.routers.assessment as router  # noqa: E402
from app.services.quality_gate import GateThresholds  # noqa: E402

SIGNALS = {"heard_rate": 0.8, "mean_peak_logp": -1.0, "ll_gap": 1.0, "voiced_ratio": 0.7, "clipping_ratio": 0.0,
           "peak": 0.4, "rms_db": -20.0, "snr_db": 25.0}
MISMATCH = {**SIGNALS, "ll_gap": 9.0}


def _setup(monkeypatch, enforce):
    monkeypatch.setattr(router, "GATE_THRESHOLDS", GateThresholds(max_ll_gap=3.427))
    monkeypatch.setattr(router, "GATE_ENFORCE", enforce)


def test_default_thresholds_are_gate_a():
    assert router.GATE_THRESHOLDS == GateThresholds(max_ll_gap=3.427)


def test_telemetry_mode_reports_the_verdict_but_applies_nothing(monkeypatch):
    _setup(monkeypatch, enforce=False)

    quality = router.build_quality(MISMATCH, check_reference=True)

    assert quality.verdict == "uncertain"
    assert quality.reasons == ["reference_mismatch"]
    assert quality.reliability == "unverified"
    assert quality.ll_gap == 9.0


def test_enforcement_applies_the_verdict(monkeypatch):
    _setup(monkeypatch, enforce=True)

    assert router.build_quality(MISMATCH, check_reference=True).reliability == "uncertain"
    assert router.build_quality(SIGNALS, check_reference=True).reliability == "reliable"


def test_a_reference_that_is_not_a_transcript_is_never_judged(monkeypatch):
    # Read-aloud drills (Fix it): a recording that does not match the target is a wrong answer, not an unreliable one.
    _setup(monkeypatch, enforce=True)

    quality = router.build_quality(MISMATCH, check_reference=False)

    assert quality.verdict is None
    assert quality.reliability == "unverified"


def test_no_thresholds_means_unverified(monkeypatch):
    monkeypatch.setattr(router, "GATE_THRESHOLDS", None)
    monkeypatch.setattr(router, "GATE_ENFORCE", True)

    assert router.build_quality(MISMATCH, check_reference=True).reliability == "unverified"
