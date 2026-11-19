"""Faithful port of the adaptive placement router (AdaptivePlacementPolicy.RouteFor / CanStop / Decide and the allocation rule
in AdaptivePlacementSession.AllocateAsync), used to explain a result. Pool assumed unlimited at every level (the real bank holds
9+ questions per level and skill, and a test only uses ~14 per skill)."""
import math

LEVELS = ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"]
SKILLS = ["Grammar", "Vocabulary", "Reading"]
GROUP = {"Grammar": 1, "Vocabulary": 1, "Reading": 3}  # Reading is served as a passage with 3 questions


def rank(level):
    return LEVELS.index(level)


class Policy:
    def __init__(self, start="A2", min_items=24, max_items=40, min_per_skill=8, window=4, up=75, down=50, min_per_band=3,
                 allowed=None, group=None):
        self.start, self.min_items, self.max_items, self.min_per_skill = start, min_items, max_items, min_per_skill
        self.window, self.up, self.down, self.min_per_band = window, up, down, min_per_band
        self.allowed = allowed or LEVELS
        self.group = group or GROUP


def route_for(p, skill, hist):
    levels = sorted(p.allowed, key=rank)
    idx = levels.index(p.start)
    win, stable = [], False
    for lvl, earned, mx in [h for h in hist if h[0] == skill and True][0:0]:
        pass
    items = [(h[1], h[2], h[3]) for h in hist if h[0] == skill]
    for lvl, earned, mx in items:
        if lvl != levels[idx]:
            continue
        win.append((earned, mx))
        if len(win) < p.window:
            continue
        pct = 100.0 * sum(e for e, _ in win) / sum(m for _, m in win)
        nxt = min(idx + 1, len(levels) - 1) if pct >= p.up else max(idx - 1, 0) if pct < p.down else idx
        stable = nxt == idx
        idx = nxt
        win = []
    return levels[idx], stable


def can_stop(p, hist):
    if len(hist) < p.min_items:
        return False
    for s in SKILLS:
        if sum(1 for h in hist if h[0] == s) < p.min_per_skill:
            return False
        if not route_for(p, s, hist)[1]:
            return False
    return True


def min_load(p, skill, required, remaining):
    if required <= 0:
        return 0
    g = p.group[skill]
    n = math.ceil(required / g) * g
    return n if n <= remaining else None


def supported(p, hist, skill):
    rows = [(h[1], h[2], h[3]) for h in hist if h[0] == skill]
    if len(rows) < p.min_per_skill:
        return None
    best = None
    for lvl in LEVELS:
        band = [(e, m) for l, e, m in rows if l == lvl]
        if len(band) >= p.min_per_band and sum(m for _, m in band) > 0 and 100.0 * sum(e for e, _ in band) / sum(m for _, m in band) >= p.up:
            best = lvl
    return best


def decide(p, hist):
    sup = {s: supported(p, hist, s) for s in SKILLS}
    if len(hist) >= p.min_items and all(v is not None for v in sup.values()):
        return min(sup.values(), key=rank), sup
    return None, sup


def allocate(p, hist, order_key=None):
    """Returns (skill, level, group_size) or None. order_key lets a variant change which skill is considered first."""
    remaining = p.max_items - len(hist)
    if remaining <= 0:
        return None
    loads = {s: min_load(p, s, p.min_per_skill - sum(1 for h in hist if h[0] == s), remaining) for s in SKILLS}
    key = order_key or (lambda s: (sum(1 for h in hist if h[0] == s), SKILLS.index(s)))
    for s in sorted(SKILLS, key=key):
        others = [o for o in SKILLS if o != s]
        if any(loads[o] is None for o in others):
            continue
        budget = remaining - sum(loads[o] for o in others)
        if budget < 1:
            continue
        g = p.group[s]
        if g > budget:
            continue
        level, _ = route_for(p, s, hist)
        return s, level, g
    return None


def run(p, answer, order_key=None, trace=False):
    """answer(skill, level, n_in_skill) -> 1 or 0 for one question."""
    hist = []  # (skill, level, earned, max)
    seq = []
    reason = "MaximumItems"
    while True:
        a = allocate(p, hist, (lambda s: order_key(p, hist, s)) if order_key else None)
        if a is None:
            reason = "PoolExhausted"
            break
        s, level, g = a
        for _ in range(g):
            n = sum(1 for h in hist if h[0] == s)
            hist.append((s, level, answer(s, level, n), 1))
            seq.append((s, level, hist[-1][2]))
        if len(hist) >= p.max_items:
            reason = "MaximumItems"
            break
        if can_stop(p, hist):
            reason = "StableEvidence"
            break
    level, sup = decide(p, hist)
    return {"hist": hist, "seq": seq, "reason": reason, "level": level, "sup": sup}


def ability(top):
    """A learner who answers every question at or below `top` correctly and every one above wrongly (no noise)."""
    r = rank(top)
    return lambda s, level, n: 1 if rank(level) <= r else 0


if __name__ == "__main__":
    # 1. validate the port against the real run: perfect answers, except the first Grammar question (the ambiguous item).
    first = {"done": False}

    def real(s, level, n):
        if s == "Grammar" and not first["done"]:
            first["done"] = True
            return 0
        return 1

    r = run(Policy(), real)
    observed = ("G A2,V A2,R A2,R A2,R A2,G A2,V A2,G A2,V A2,G A2,V A2,R A2,R A2,R A2,G B1,V B1,G B1,V B1,G B1,V B1,R B1,R B1,R B1,"
                "G B1,V B1,G B2,V B2,G B2,V B2,R B1,R B1,R B1,G B2,V B2,G B2,V B2,G C1,V C1,G C1,V C1").split(",")
    got = [f"{s[0]} {l}" for s, l, _ in r["seq"]]
    print("port reproduces the observed 40-question sequence:", got == observed, "| reason:", r["reason"], "| headline:", r["level"],
          "| supported:", r["sup"])
