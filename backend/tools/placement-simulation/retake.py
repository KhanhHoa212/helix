"""Retakes of the adaptive placement test with the real selection rule (AllocateAsync + AdaptivePlacementPool.Eligible):
- every attempt starts at the policy start level (A2), nothing from earlier results is read;
- among sets this student has never seen, the one nearest the routed level is served; before a skill has its minimum answers any
  level may be used, afterwards only levels within one of the routed level; only when no unseen set exists is a seen set served.
Pool = approved placement questions per skill and level (read-only check of the shared database on 2026-11-18, see the plan doc)."""
import random
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sim import LEVELS, SKILLS, GROUP, Policy, rank, route_for, can_stop, min_load, decide, supported

QUESTIONS = {  # PreA1 A1 A2 B1 B2 C1 C2
    "Grammar": [11, 19, 32, 28, 24, 26, 10],
    "Vocabulary": [12, 29, 27, 27, 25, 19, 14],
    "Reading": [9, 12, 24, 25, 14, 12, 12],
}
SETS = {s: [n // GROUP[s] for n in q] for s, q in QUESTIONS.items()}  # Reading: passages of 3 questions


def ability(top):
    t = rank(top)
    return lambda level: 1 if rank(level) <= t else 0


def attempt(p, answer, fresh, rng, start_override=None):
    """One attempt. `fresh` (per skill, per level: unseen sets left) is updated in place across attempts."""
    if start_override:
        p = Policy(start=start_override, min_items=p.min_items, max_items=p.max_items, min_per_skill=p.min_per_skill,
                   window=p.window, up=p.up, down=p.down, min_per_band=p.min_per_band)
    hist, used = [], {s: [0] * 7 for s in SKILLS}
    served = {"on_route": 0, "off_route": 0, "repeats": 0, "below_start": 0}
    reason = "MaximumItems"
    while True:
        remaining = p.max_items - len(hist)
        if remaining <= 0:
            break
        loads = {s: min_load(p, s, p.min_per_skill - sum(1 for h in hist if h[0] == s), remaining) for s in SKILLS}
        order = sorted(SKILLS, key=lambda s: (sum(1 for h in hist if h[0] == s), SKILLS.index(s)))
        chosen = None
        for s in order:
            others = [o for o in SKILLS if o != s]
            if any(loads[o] is None for o in others):
                continue
            budget = remaining - sum(loads[o] for o in others)
            if budget < 1 or GROUP[s] > budget:
                continue
            level, _ = route_for(p, s, hist)
            target = rank(level)
            needs = sum(1 for h in hist if h[0] == s) < p.min_per_skill
            cand = [i for i in range(7) if needs or abs(i - target) <= 1]
            fresh_levels = [i for i in cand if fresh[s][i] - used[s][i] > 0 and fresh[s][i] > 0]
            fresh_levels = [i for i in cand if fresh[s][i] > 0]
            if fresh_levels:
                best = min(abs(i - target) for i in fresh_levels)
                pick = rng.choice([i for i in fresh_levels if abs(i - target) == best])
                is_repeat = False
            else:
                seen_levels = [i for i in cand if SETS[s][i] - used[s][i] > 0]
                if not seen_levels:
                    continue
                best = min(abs(i - target) for i in seen_levels)
                pick = rng.choice([i for i in seen_levels if abs(i - target) == best])
                is_repeat = True
            chosen = (s, level, pick, is_repeat)
            break
        if chosen is None:
            reason = "PoolExhausted"
            break
        s, routed, pick, is_repeat = chosen
        used[s][pick] += 1
        if not is_repeat:
            fresh[s][pick] -= 1
        for _ in range(GROUP[s]):
            hist.append((s, LEVELS[pick], answer(LEVELS[pick]), 1))
            served["on_route" if LEVELS[pick] == routed else "off_route"] += 1
            if is_repeat:
                served["repeats"] += 1
            if rank(LEVELS[pick]) < rank(p.start):
                served["below_start"] += 1
        if len(hist) >= p.max_items:
            break
        if can_stop(p, hist):
            reason = "StableEvidence"
            break
    level, sup = decide(p, hist)
    return level, sup, served, len(hist), reason


if __name__ == "__main__":
    rng = random.Random(3)
    print("A. Nhieu lan lam lai, moi lan bat dau tu A2 (nang luc that khong doi, tra loi dung moi cau <= nang luc)\n")
    for top in ("B1", "B2", "C2"):
        fresh = {s: list(SETS[s]) for s in SKILLS}
        print(f"Hoc sinh that o {top}:")
        print(f"  {'lan':<5}{'muc hien thi':<14}{'G / V / R':<16}{'so cau':>7}{'cau dung muc':>14}{'cau lech muc':>14}{'cau lap lai':>13}")
        for n in range(1, 7):
            level, sup, served, count, reason = attempt(Policy(), ability(top), fresh, rng)
            sp = "/".join(str(sup[s]) for s in SKILLS)
            print(f"  {n:<5}{str(level):<14}{sp:<16}{count:>7}{served['on_route']:>14}{served['off_route']:>14}{served['repeats']:>13}")
        left = {s: [fresh[s][i] for i in range(7)] for s in SKILLS}
        print("  con lai chua thay (PreA1..C2): " + "; ".join(f"{s[0]} {left[s]}" for s in SKILLS))
        print()

    print("B. Nho ket qua cu hay khong: so cau bi tieu o muc THAP HON muc da biet, voi hoc sinh that o B1 (40 cau)")
    import sim
    for start in ("A2", "B1"):
        r = sim.run(Policy(start=start), sim.ability("B1"))
        below = sum(1 for h in r["hist"] if rank(h[1]) < rank("B1"))
        same = sum(1 for h in r["hist"] if rank(h[1]) == rank("B1"))
        above = sum(1 for h in r["hist"] if rank(h[1]) > rank("B1"))
        print(f"  bat dau tu {start}: duoi B1 {below} cau, dung B1 {same} cau, tren B1 {above} cau -> muc hien thi {r['level']}")
    print()
    print("C. Hoc sinh da biet o B1 hoac hon: bat dau A2 (hien tai) so voi bat dau tu muc da do")
    for top in ("B1", "B2", "C1", "C2"):
        a = sim.run(Policy(), sim.ability(top))
        b = sim.run(Policy(start="B1"), sim.ability(top))
        print(f"  hoc sinh that o {top}: bat dau A2 -> {a['level']} | bat dau B1 -> {b['level']}")
