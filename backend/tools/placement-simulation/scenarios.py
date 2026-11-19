"""Single-attempt scenarios for the adaptive placement test with the CURRENT policy: wrong answers, guessing, mixed skills,
careless starts, running out of time. Uses the port in sim.py (validated against the real 40-question run)."""
import math
import random
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sim import LEVELS, SKILLS, GROUP, Policy, rank, allocate, can_stop, supported, route_for

LATENCY = 6.5          # measured: each answer took 6.5 s on average against the remote database
LIMIT = 30 * 60        # the published time limit


def p_correct(t, level, guess=0.25, top=0.97, k=2.2):
    """Chance to answer an item of `level` right for a learner whose true level is t (0 = PreA1 ... 6 = C2, may be fractional)."""
    return guess + (top - guess) / (1 + math.exp(k * (rank(level) - t - 0.5)))


def outcome(p, hist):
    """Port of AdaptivePlacementPolicy.Decide, as the student reads it: ('level', L) | ('notyet', L) | ('insufficient', None)."""
    sup = {s: supported(p, hist, s) for s in SKILLS}
    n = len(hist)
    if n >= p.min_items and all(v is not None for v in sup.values()):
        return ("level", min(sup.values(), key=rank)), sup
    if n < p.min_items or any(sum(1 for h in hist if h[0] == s) < p.min_per_skill for s in SKILLS):
        return ("insufficient", None), sup
    lowest = []
    for s in SKILLS:
        if sup[s] is None:
            rows = [(h[1], h[2], h[3]) for h in hist if h[0] == s]
            solid = [lv for lv in LEVELS if sum(1 for l, _, _ in rows if l == lv) >= p.min_per_band]
            if not solid:
                return ("insufficient", None), sup
            lowest.append(solid[0])
    return ("notyet", min(lowest, key=rank)), sup


def attempt(p, answer, rng, speed=None, weakest_first=False):
    """speed = (seconds per question, extra seconds when a reading passage opens) or None for no time limit."""
    hist, clock, reason = [], 0.0, "MaximumItems"
    while True:
        wf = (lambda s: (rank(route_for(p, s, hist)[0]), sum(1 for h in hist if h[0] == s), SKILLS.index(s))) if weakest_first else None
        a = allocate(p, hist, wf)
        if a is None:
            reason = "PoolExhausted"
            break
        s, level, g = a
        timed_out = False
        for i in range(g):
            if speed:
                clock += speed[0] + LATENCY + (speed[1] if (s == "Reading" and i == 0) else 0)
                if clock > LIMIT:
                    timed_out = True
                    break
            hist.append((s, level, 1 if rng.random() < answer(s, level) else 0, 1))
        if timed_out:
            reason = "TimeExpired"
            break
        if len(hist) >= p.max_items:
            break
        if can_stop(p, hist):
            reason = "StableEvidence"
            break
    if reason == "TimeExpired" and len(hist) < p.min_items:
        return ("cancelled", None), {}, len(hist), reason
    out, sup = outcome(p, hist)
    return out, sup, len(hist), reason


def learner(abilities, **kw):
    return lambda s, level: p_correct(abilities[s], level, **kw)


def summarize(name, runs):
    n = len(runs)
    kinds = {}
    for out, sup, count, reason in runs:
        key = out[0] if out[0] in ("cancelled", "insufficient") else f"{out[0]}:{out[1]}"
        kinds[key] = kinds.get(key, 0) + 1
    top = sorted(kinds.items(), key=lambda kv: -kv[1])[:4]
    counts = sorted(r[2] for r in runs)
    stable = sum(1 for r in runs if r[3] == "StableEvidence")
    timeout = sum(1 for r in runs if r[3] == "TimeExpired")
    txt = ", ".join(f"{k} {100*v/n:.0f}%" for k, v in top)
    print(f"  {name:<44} {txt:<62} cau(trung vi) {counts[n//2]:>2}  dung som {100*stable/n:3.0f}%  het gio {100*timeout/n:3.0f}%")


if __name__ == "__main__":
    rng = random.Random(21)
    P = Policy()
    N = 400
    uniform = lambda t: {s: t for s in SKILLS}

    def many(ab, speed=None, **kw):
        return [attempt(P, learner(ab, **kw), rng, speed) for _ in range(N)]

    print("A. Hoc sinh co nang luc that o MOT muc (moi ky nang nhu nhau), co nhieu vua phai")
    for name, t in [("PreA1 (t=0)", 0), ("A1 (t=1)", 1), ("A2 (t=2)", 2), ("B1 (t=3)", 3), ("B2 (t=4)", 4), ("C1 (t=5)", 5)]:
        summarize(name, many(uniform(t)))

    print("\nB. Lam sai / lam bua")
    summarize("sai het (khong tra loi duoc cau nao)", many(uniform(0), guess=0.0, top=0.0))
    summarize("doan mo 25% moi cau (chon dai)", many(uniform(0), guess=0.25, top=0.25))
    summarize("bam dai, ti le dung 45% moi cau", many(uniform(0), guess=0.45, top=0.45))
    summarize("lam cau qua loa: dung 60% cau de, doan cau kho", many(uniform(2.0), top=0.6))

    print("\nC. Gioi ky nang nay, yeu ky nang kia (G, V, R)")
    summarize("G=C1 V=C1 R=B1", many({"Grammar": 5, "Vocabulary": 5, "Reading": 3}))
    summarize("G=B2 V=B1 R=A2", many({"Grammar": 4, "Vocabulary": 3, "Reading": 2}))
    summarize("G=A2 V=A2 R=B2 (doc gioi, ngu phap yeu)", many({"Grammar": 2, "Vocabulary": 2, "Reading": 4}))
    summarize("G=B1 V=B1 R=PreA1 (khong doc duoc)", many({"Grammar": 3, "Vocabulary": 3, "Reading": 0}))

    print("\nD. Het gio: hoc sinh B1 that, tra loi nhieu cau trong 30 phut (gom 6,5 s cho mot lan nop cau)")
    for name, speed in [("nhanh: 20 s/cau, bai doc +40 s", (20, 40)), ("trung binh: 30 s/cau, bai doc +60 s", (30, 60)),
                        ("cham: 45 s/cau, bai doc +90 s", (45, 90)), ("rat cham: 60 s/cau, bai doc +120 s", (60, 120))]:
        summarize(name, many(uniform(3), speed))
    print("  hoc sinh B2 that:")
    for name, speed in [("trung binh: 30 s/cau, bai doc +60 s", (30, 60)), ("cham: 45 s/cau, bai doc +90 s", (45, 90))]:
        summarize(name, many(uniform(4), speed))
