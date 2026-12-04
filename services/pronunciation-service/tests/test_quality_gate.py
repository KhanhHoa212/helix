"""The gate verdict: a pure function of the quality signals and the thresholds."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services.quality_gate import GateThresholds, judge  # noqa: E402

GOOD = {"ll_gap": 1.0, "heard_rate": 0.8, "mean_peak_logp": -1.0}
C = GateThresholds(max_ll_gap=4.0, min_heard_rate=0.3, min_mean_peak_logp=-3.0)


def test_good_signals_are_reliable():
    assert judge(GOOD, C).verdict == "reliable"


def test_each_signal_can_reject_on_its_own():
    assert judge({**GOOD, "ll_gap": 9.0}, C).reasons == ("reference_mismatch",)
    assert judge({**GOOD, "heard_rate": 0.1}, C).reasons == ("sounds_not_heard",)
    assert judge({**GOOD, "mean_peak_logp": -6.0}, C).reasons == ("weak_alignment",)


def test_reasons_add_up():
    verdict = judge({"ll_gap": 9.0, "heard_rate": 0.1, "mean_peak_logp": -6.0}, C)

    assert verdict.verdict == "uncertain"
    assert len(verdict.reasons) == 3


def test_a_threshold_that_is_exactly_met_passes():
    assert judge({"ll_gap": 4.0, "heard_rate": 0.3, "mean_peak_logp": -3.0}, C).verdict == "reliable"


def test_gate_a_ignores_the_other_signals():
    gate_a = GateThresholds(max_ll_gap=4.0)

    assert judge({"ll_gap": 1.0, "heard_rate": 0.0, "mean_peak_logp": -20.0}, gate_a).verdict == "reliable"
    assert judge({"ll_gap": 5.0}, gate_a).verdict == "uncertain"


def test_missing_nan_or_infinite_signals_mean_no_verdict():
    assert judge(None, C).verdict is None
    assert judge({}, C).verdict is None
    assert judge({"ll_gap": 1.0, "heard_rate": 0.8}, C).verdict is None  # mean_peak_logp missing
    assert judge({**GOOD, "ll_gap": float("nan")}, C).verdict is None
    assert judge({**GOOD, "heard_rate": float("inf")}, C).verdict is None
    assert judge({**GOOD, "ll_gap": "x"}, C).verdict is None


def test_no_thresholds_means_no_verdict():
    assert judge(GOOD, None).verdict is None
