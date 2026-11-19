import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.services.calibration import Calibration, fluency_features, word_features  # noqa: E402


def make() -> Calibration:
    curve = {"x": [-6.0, -2.0, 0.0, 2.0], "y": [0.0, 20.0, 80.0, 100.0]}
    return Calibration({
        "phone": {"vowel": curve, "diphthong": curve, "consonant": {"x": [-4.0, 1.0], "y": [10.0, 90.0]}},
        "word": {"weights": [1.0, 0.0, 0.0, 0.0], "bias": 0.0},          # = mean of phone scores
        "sentence": {
            "accuracy": {"weights": [1.0, 0.0, 0.0, 0.0], "bias": 5.0},
            "fluency": {"weights": [1.0, 0.0, -10.0, 0.0], "bias": 0.0},  # rule fluency - 10 per pause
        },
    })


def test_phone_curve_interpolates_and_clamps():
    cal = make()
    assert cal.phone_score("vowel", -1.0) == 50.0          # halfway between knots
    assert cal.phone_score("vowel", -10.0) == 0.0          # missing phone (raw -10) clamps to the bottom
    assert cal.phone_score("vowel", 9.0) == 100.0
    assert cal.phone_score("consonant", 1.0) == 90.0
    assert cal.phone_score("unknown-class", 1.0) == 90.0   # falls back to the consonant curve


def test_linear_models_are_clipped_to_0_100():
    cal = make()
    assert cal.word_score([40.0, 60.0]) == 50.0
    assert cal.accuracy([98.0, 100.0]) == 100.0           # 99 + 5 bias -> clipped


def test_pauses_count_only_gaps_longer_than_threshold_and_skip_missing_phones():
    spans = [(0.0, 0.2), (0.25, 0.4), (0.0, 0.0), (1.0, 1.2), (1.3, 1.5)]   # one 0.6 s pause, one missing phone
    rule, rate, pauses, ratio = fluency_features(90.0, 4.0, spans)
    assert (rule, rate, pauses) == (90.0, 4.0, 1.0)
    assert abs(ratio - 0.6 / 1.5) < 1e-9
    assert make().fluency(90.0, 4.0, spans) == 80.0


def test_word_features_of_an_empty_word_are_safe():
    assert word_features([]) == [0.0, 0.0, 0.0, 1.0]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
    print("[SUCCESS] calibration tests passed")

