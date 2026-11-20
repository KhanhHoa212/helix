"""
Calibration of GOP scores against human raters (fitted on speechocean762, see
services/speaking-eval/gop_fit.py).

Uncalibrated, the engine turns a phone's raw GOP into 0-100 with a hand-tuned sigmoid and averages
upward (word = mean of phones, sentence = mean of phones). With a calibration file:

  phone     raw GOP -> a 0-100 score through the probability that raters hear the phone as correct
            (isotonic, one curve per phone class: vowel / diphthong / consonant). The scale is
            anchored on the UI thresholds: below 60 ("practice") is the cut that best detects phones
            raters marked wrong, 85 and above ("good") is where raters almost always agree it is fine.
  word      a small linear model on the word's calibrated phone scores (mean, weakest, last,
            share of weak phones), fitted to the raters' word scores.
  sentence  accuracy: linear model on the calibrated word scores; fluency: linear model on the
            rule-based fluency score, speaking rate and pauses.

Only numpy is needed, so the fitting script (system Python) and the engine (service venv) share
exactly the same feature code.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

PHONE_CLASSES = ("vowel", "diphthong", "consonant")

# Final consonants Vietnamese learners often drop; the hand-made word formula weighs them 1.3x.
FINAL_CODA_CONSONANTS = {"t", "d", "k", "p", "s", "z", "ʃ", "tʃ", "dʒ", "θ", "ð", "v", "f", "l"}


def formula_word_score(phones: Sequence[str], scores: Sequence[float]) -> float:
    """The hand-made word score (used when no fitted word model is kept): a weighted mean of the
    phone scores, with a word-final critical consonant counting 1.3x."""
    if not scores:
        return 0.0
    weights = [1.3 if i == len(phones) - 1 and ph in FINAL_CODA_CONSONANTS else 1.0
               for i, ph in enumerate(phones)]
    return round(float(np.average(scores, weights=weights)), 1)

# A pause between two phones longer than this counts as a hesitation (seconds).
PAUSE_SECONDS = 0.35


def word_features(phone_scores: Sequence[float]) -> List[float]:
    s = np.asarray(phone_scores, dtype=float)
    if s.size == 0:
        return [0.0, 0.0, 0.0, 1.0]
    return [float(s.mean()), float(s.min()), float(s[-1]), float((s < 50).mean())]


def accuracy_features(word_scores: Sequence[float]) -> List[float]:
    s = np.asarray(word_scores, dtype=float)
    if s.size == 0:
        return [0.0, 0.0, 1.0, 0.0]
    return [float(s.mean()), float(s.min()), float((s < 60).mean()), float(s.std())]


def fluency_features(rule_fluency: float, speech_rate: float,
                     phone_spans: Sequence[Tuple[float, float]]) -> List[float]:
    spans = sorted((a, b) for a, b in phone_spans if b > a)
    pauses = [nxt[0] - cur[1] for cur, nxt in zip(spans, spans[1:]) if nxt[0] - cur[1] > PAUSE_SECONDS]
    active = (spans[-1][1] - spans[0][0]) if spans else 0.0
    pause_ratio = sum(pauses) / active if active > 0 else 0.0
    return [float(rule_fluency), float(min(speech_rate, 8.0)), float(len(pauses)), float(pause_ratio)]


class Calibration:
    """
    Every part is optional except the phone curves: the fit only keeps a word / accuracy / fluency
    model when it beat the hand-made formula on held-out training data, and the engine keeps its
    formula for the parts that are absent (see has_word / has_accuracy / has_fluency).
    """

    def __init__(self, data: Dict):
        self.data = data
        self._phone = {cls: (np.asarray(curve["x"], float), np.asarray(curve["y"], float))
                       for cls, curve in data["phone"].items()}
        self._word = data.get("word")
        sentence = data.get("sentence") or {}
        self._accuracy = sentence.get("accuracy")
        self._fluency = sentence.get("fluency")

    @property
    def has_word(self) -> bool:
        return self._word is not None

    @property
    def has_accuracy(self) -> bool:
        return self._accuracy is not None

    @property
    def has_fluency(self) -> bool:
        return self._fluency is not None

    @classmethod
    def load(cls, path: Path) -> Optional["Calibration"]:
        if not path.is_file():
            return None
        return cls(json.loads(path.read_text(encoding="utf-8")))

    @staticmethod
    def _linear(model: Dict, features: Sequence[float]) -> float:
        value = model["bias"] + float(np.dot(model["weights"], features))
        return float(np.clip(value, 0.0, 100.0)) if math.isfinite(value) else 0.0

    def phone_score(self, phone_class: str, raw_gop: float) -> float:
        xs, ys = self._phone.get(phone_class) or self._phone["consonant"]
        return round(float(np.interp(raw_gop, xs, ys)), 1)

    def word_score(self, phone_scores: Sequence[float]) -> float:
        return round(self._linear(self._word, word_features(phone_scores)), 1)

    def accuracy(self, word_scores: Sequence[float]) -> float:
        return round(self._linear(self._accuracy, accuracy_features(word_scores)), 1)

    def fluency(self, rule_fluency: float, speech_rate: float,
                phone_spans: Sequence[Tuple[float, float]]) -> float:
        return round(self._linear(self._fluency, fluency_features(rule_fluency, speech_rate, phone_spans)), 1)
