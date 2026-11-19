"""Retakes with a finite bank: the next set is the one with the most information, a set the student has already seen counts at a
discount and its answer counts at a discount. Pool = the approved placement questions per skill and level on 2026-11-18."""
import random
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from v3sim import *

QUESTIONS = {"Grammar": [11, 19, 32, 28, 24, 26, 10], "Vocabulary": [12, 29, 27, 27, 25, 19, 14], "Reading": [9, 12, 24, 25, 14, 12, 12]}
SETS = {s: [n // GROUP[s] for n in q] for s, q in QUESTIONS.items()}


def run_pool(truth, rng, cfg, fresh, seen_penalty=0.6, repeat_weight=0.5, recall_boost=0.2, burn_unanswered=False):
    p = Policy(min_items=cfg.min_items, max_items=cfg.max_items, min_per_skill=cfg.min_per_skill)
    est = Est(cfg)
    n = {s: 0 for s in SKILLS}
    used = {s: [0] * 7 for s in SKILLS}
    total, repeats, reason = 0, 0, "MaximumItems"
    while True:
        remaining = cfg.max_items - total
        if remaining <= 0:
            break
        loads = {s: min_load(p, s, cfg.min_per_skill - n[s], remaining) for s in SKILLS}
        order = sorted(SKILLS, key=lambda s: (-round(est.sd(s), 3), n[s], SKILLS.index(s)))
        chosen = None
        for s in order:
            others = [o for o in SKILLS if o != s]
            if any(loads[o] is None for o in others):
                continue
            budget = remaining - sum(loads[o] for o in others)
            if budget < 1 or GROUP[s] > budget:
                continue
            best, best_score = None, -1.0
            for L in range(7):
                if fresh[s][L] > 0:
                    score, rep = est.info(s, L), False
                elif SETS[s][L] - used[s][L] > 0:
                    score, rep = est.info(s, L) * seen_penalty, True
                else:
                    continue
                if score > best_score:
                    best, best_score, best_rep = L, score, rep
            if best is None:
                continue
            chosen = (s, best, best_rep)
            break
        if chosen is None:
            reason = "PoolExhausted"
            break
        s, L, rep = chosen
        used[s][L] += 1
        if not rep:
            fresh[s][L] -= 1
        shift = rng.gauss(0, 0.3) if s == "Reading" else 0.0
        for _ in range(GROUP[s]):
            pr = truth.prob(s, LEVELS[L], shift)
            if rep:
                pr = pr + recall_boost * (1 - pr)
                repeats += 1
            correct = 1 if rng.random() < pr else 0
            est.update(s, L, correct, repeat_weight if rep else 1.0)
            n[s] += 1
            total += 1
        if total >= cfg.max_items:
            break
        if total >= cfg.min_items and all(n[x] >= cfg.min_per_skill for x in SKILLS) and all(est.sd(x) <= cfg.tau for x in SKILLS):
            reason = "StableEvidence"
            break
    levels = [est.level(s, cfg.rule) for s in SKILLS]
    return {"n": total, "repeats": repeats, "reason": reason, "overall": overall_of(levels, cfg.aggregate)}


if __name__ == "__main__":
    cfg = Cfg(rule="mean", tau=0.5)
    uniform = lambda t: {s: t for s in SKILLS}
    print("Hoc sinh khong doi lam lai nhieu lan, ngan hang huu han (so cau that o ngan hang placement); 200 hoc sinh moi muc")
    for t in (2, 3, 4, 5):
        rng = random.Random(4 + t)
        rows = [[] for _ in range(8)]
        for _ in range(200):
            fresh = {s: list(SETS[s]) for s in SKILLS}
            tr = Truth(rng, uniform(t))
            for a in range(8):
                r = run_pool(tr, rng, cfg, fresh)
                rows[a].append(r)
        print(f"  Hoc sinh that o {LEVELS[t]}: lan -> dung% | so cau | cau lap lai")
        print("   " + "  ".join(f"{a+1}: {100*sum(x['overall']==t for x in rows[a])/200:3.0f}% {sum(x['n'] for x in rows[a])/200:4.1f}c {sum(x['repeats'] for x in rows[a])/200:4.1f}r" for a in range(8)))
