"""
Cổng kiểm chứng: bản ghi có khớp với văn bản mà điểm GOP được tính theo hay không.

Hàm thuần, không đọc cấu hình hay model. Ngưỡng và lựa chọn tín hiệu đến từ
services/speaking-eval/quality_gate_report.py (chọn trên tập calibration, khóa, rồi kiểm trên tập giữ lại).

Chỉ có hai kết luận: "reliable" và "uncertain" (bản ghi không khớp văn bản tham chiếu). Thiếu tín hiệu, tín hiệu
NaN/Infinity hoặc chưa cấu hình ngưỡng thì không kết luận gì (verdict=None): kết quả đó là "chưa kiểm chứng",
không phải "reliable".
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Mapping, Optional, Tuple


@dataclass(frozen=True)
class GateThresholds:
    """Từ chối khi ll_gap > max_ll_gap, hoặc heard_rate < min_heard_rate, hoặc mean_peak_logp < min_mean_peak_logp.
    Một ngưỡng là None nghĩa là tín hiệu đó không được dùng (Gate A chỉ có max_ll_gap, Gate B thêm min_heard_rate)."""
    max_ll_gap: float
    min_heard_rate: Optional[float] = None
    min_mean_peak_logp: Optional[float] = None


@dataclass(frozen=True)
class Verdict:
    verdict: Optional[str]  # "reliable" | "uncertain" | None (không đủ dữ liệu để kết luận)
    reasons: Tuple[str, ...] = ()


def _finite(quality: Mapping[str, float], key: str) -> Optional[float]:
    value = quality.get(key)
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None


def judge(quality: Optional[Mapping[str, float]], thresholds: Optional[GateThresholds]) -> Verdict:
    if not quality or thresholds is None:
        return Verdict(None)

    reasons = []
    ll_gap = _finite(quality, "ll_gap")
    if ll_gap is None:
        return Verdict(None)
    if ll_gap > thresholds.max_ll_gap:
        reasons.append("reference_mismatch")

    if thresholds.min_heard_rate is not None:
        heard = _finite(quality, "heard_rate")
        if heard is None:
            return Verdict(None)
        if heard < thresholds.min_heard_rate:
            reasons.append("sounds_not_heard")

    if thresholds.min_mean_peak_logp is not None:
        peak = _finite(quality, "mean_peak_logp")
        if peak is None:
            return Verdict(None)
        if peak < thresholds.min_mean_peak_logp:
            reasons.append("weak_alignment")

    return Verdict("uncertain" if reasons else "reliable", tuple(reasons))
