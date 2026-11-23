"""How should earlier results be combined with the latest one? Learners take the test several times; compare ways of deciding the level
that is shown, and of choosing where the next test starts, on the current policy and on the improved one (weakest skill first,
window of 3, 40 questions)."""
import random
import sys
from scenarios import *

DECAY = 0.5


def level_of(rec):
    return rank(rec[0][1]) if rec[0][0] == "level" else None


def pooled(records, last=3):
    """Pool the evidence of the last attempts per skill, newer attempts weighing more (0.5 per attempt back)."""
    rs = records[-last:]
    heads = []
    for s in SKILLS:
        best = None
        for lv in LEVELS:
            w = e = 0.0
            for age, rec in enumerate(reversed(rs)):
                wt = DECAY ** age
                for sk, l, earned, mx in rec[3]:
                    if sk == s and l == lv:
                        w += wt
                        e += wt * earned
            if w >= 3 and 100 * e / w >= 75:
                best = rank(lv)
        if best is None:
            return None
        heads.append(best)
    return min(heads)


def displays(records, prev_display):
    """Level shown after the newest attempt, under each rule. records: [(outcome, sup, count, hist)]."""
    lv = [level_of(r) for r in records]
    out = {}
    out["R0 chi lay lan moi nhat (ke ca khong ra muc)"] = lv[-1]
    latest_with = next((x for x in reversed(lv) if x is not None), None)
    out["R1 lan moi nhat co muc"] = latest_with
    recent = [x for x in lv[-3:] if x is not None]
    out["R2 cao nhat trong 3 lan gan nhat"] = max(recent) if recent else None
    out["R3 gop bang chung 3 lan, lan moi nang hon"] = pooled(records)
    # R4: latest result, but a drop is only applied once a second result confirms it; rises apply at once
    d = prev_display.get("R4")
    if lv[-1] is None:
        new = d
    elif d is None or lv[-1] >= d:
        new = lv[-1]
    elif len(lv) >= 2 and lv[-2] is not None and lv[-2] < d:
        new = max(lv[-1], lv[-2])
    else:
        new = d
    out["R4 lan moi nhat, ha muc khi co lan thu 2 xac nhan"] = new
    prev_display["R4"] = new
    return out


def sequence(truth, policy, rng, kinds, start_from_display=False, weakest_first=False):
    """truth: list of true levels per attempt (uniform across skills). kinds: per-attempt kwargs for the learner model."""
    records, prev, shown, current = [], {}, [], None
    for i, t in enumerate(truth):
        start = policy.start
        if start_from_display and current is not None:
            start = LEVELS[max(0, current)]
        p = Policy(start=start, min_items=policy.min_items, max_items=policy.max_items, min_per_skill=policy.min_per_skill,
                   window=policy.window, up=policy.up, down=policy.down, min_per_band=policy.min_per_band)
        records.append(attempt_hist(p, learner({s: t for s in SKILLS}, **kinds[i]), rng, weakest_first))
        d = displays(records, prev)
        shown.append(d)
        current = d["R1 lan moi nhat co muc"]
    return shown


def attempt_hist(p, answer, rng, weakest_first):
    """Like attempt() but keeps the history for pooling."""
    hist, reason = [], "MaximumItems"
    while True:
        wf = (lambda s: (rank(route_for(p, s, hist)[0]), sum(1 for h in hist if h[0] == s), SKILLS.index(s))) if weakest_first else None
        a = allocate(p, hist, wf)
        if a is None:
            break
        s, level, g = a
        for _ in range(g):
            hist.append((s, level, 1 if rng.random() < answer(s, level) else 0, 1))
        if len(hist) >= p.max_items:
            break
        if can_stop(p, hist):
            break
    out, sup = outcome(p, hist)
    return (out, sup, len(hist), hist)


def evaluate(title, truth, kinds, policy, weakest_first=False, start_from_display=False, runs=300, seed=5):
    rng = random.Random(seed)
    names = None
    err = {}
    flips = {}
    none = {}
    for _ in range(runs):
        shown = sequence(truth, policy, rng, kinds, start_from_display, weakest_first)
        names = list(shown[0].keys())
        for n in names:
            seq = [s[n] for s in shown]
            for i in range(1, len(truth)):  # skip the first attempt: nothing to combine yet
                e = (seq[i] - truth[i]) if seq[i] is not None else None
                err.setdefault(n, []).append(e)
            flips[n] = flips.get(n, 0) + sum(1 for i in range(1, len(seq)) if seq[i] != seq[i - 1])
    print(f"  {title}")
    print(f"    {'quy tac':<56}{'sai so TB':>10}{'sai |.|':>9}{'dung':>7}{'khong co muc':>14}{'doi muc/lan':>13}")
    for n in names:
        vals = err[n]
        have = [v for v in vals if v is not None]
        mean = sum(have) / len(have) if have else float("nan")
        mabs = sum(abs(v) for v in have) / len(have) if have else float("nan")
        exact = sum(1 for v in have if v == 0) / len(vals)
        miss = (len(vals) - len(have)) / len(vals)
        print(f"    {n:<56}{mean:>10.2f}{mabs:>9.2f}{100*exact:>6.0f}%{100*miss:>13.0f}%{flips[n]/(runs*(len(truth)-1)):>13.2f}")


if __name__ == "__main__":
    plain = {}
    sloppy = {"top": 0.55}
    CUR = Policy()
    IMP = Policy(window=3)
    cases = [
        ("B. Hoc sinh B1 khong doi, 6 lan lam", [3] * 6, [plain] * 6),
        ("C. Hoc sinh B2 khong doi, 6 lan lam", [4] * 6, [plain] * 6),
        ("D. Tien bo that: A2, A2, B1, B1, B2, B2", [2, 2, 3, 3, 4, 4], [plain] * 6),
        ("E. B1 khong doi nhung lan 3 lam cau tha (dung 55%)", [3] * 6, [plain, plain, sloppy, plain, plain, plain]),
    ]
    for label, pol, wf in [("HIEN TRANG (bat dau A2, cua so 4)", CUR, False), ("DA CAI TIEN (uu tien ky nang thap, cua so 3)", IMP, True)]:
        print(f"\n===== {label}; bat dau luon tu A2 =====")
        for title, truth, kinds in cases:
            evaluate(title, truth, kinds, pol, wf)
    print("\n===== DA CAI TIEN + lan sau bat dau tu muc da hien thi (R1) =====")
    for title, truth, kinds in cases:
        evaluate(title, truth, kinds, IMP, True, start_from_display=True)
