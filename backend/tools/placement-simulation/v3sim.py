"""Candidate adaptive placement estimator ("v3"): a posterior over the learner's level per skill, updated after every answer.
The learner simulated here deliberately differs from the model the estimator assumes (other slope, other guess rate, per-item
difficulty noise, a shared shift per reading passage, occasional slips), so the numbers are not flattered by a perfect model."""
import math
import random
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sim import LEVELS, SKILLS, GROUP, Policy, rank, min_load
import scenarios

GRID = [-0.5 + i * 0.25 for i in range(29)]  # -0.5 .. 6.5: the end levels (PreA1 and C2) get a full-size bin like the others


def sigma(x):
    return 1.0 / (1.0 + math.exp(-x))


class Truth:
    """A simulated learner. abilities: true level per skill (0..6). always: True, False, 'guess' or None."""
    def __init__(self, rng, abilities, always=None, k=None, g=None, slip=None, jitter=0.35, c=0.5):
        self.rng, self.t, self.always = rng, abilities, always
        self.k = k if k is not None else rng.uniform(1.5, 3.2)
        self.g = g if g is not None else rng.uniform(0.2, 0.3)
        self.slip = slip if slip is not None else rng.uniform(0.0, 0.05)
        self.jitter, self.c = jitter, c

    def prob(self, skill, level, shift=0.0):
        if self.always is True:
            return 1.0
        if self.always is False:
            return 0.0
        if self.always == "guess":
            return 0.25
        d = self.rng.gauss(0, self.jitter) + shift
        p = self.g + (1 - self.g) * sigma(self.k * (self.t[skill] - rank(level) + self.c - d))
        return p * (1 - self.slip)

    def answer(self, skill, level, shift=0.0):
        return 1 if self.rng.random() < self.prob(skill, level, shift) else 0


class Cfg:
    def __init__(self, tau=0.55, min_items=24, max_items=40, min_per_skill=8, mu0=2.5, sd0=1.6, k=2.0, c=0.5, g=0.25,
                 skill_order="sd", repeat_weight=1.0, prior=None, aggregate="mean", rule="map", slip=0.0):
        self.tau, self.min_items, self.max_items, self.min_per_skill = tau, min_items, max_items, min_per_skill
        self.mu0, self.sd0, self.k, self.c, self.g = mu0, sd0, k, c, g
        self.skill_order, self.repeat_weight, self.prior, self.aggregate, self.rule, self.slip = skill_order, repeat_weight, prior, aggregate, rule, slip


class Est:
    def __init__(self, cfg):
        self.cfg = cfg
        self.post = {}
        for s in SKILLS:
            mu, sd = cfg.mu0, cfg.sd0
            if cfg.prior and s in cfg.prior:  # (mean, sd) carried over from earlier results
                mu, sd = cfg.prior[s]
            w = [math.exp(-0.5 * ((t - mu) / sd) ** 2) for t in GRID]
            z = sum(w)
            self.post[s] = [x / z for x in w]

    def p(self, theta, level):
        c = self.cfg
        return (c.g + (1 - c.g) * sigma(c.k * (theta - level + c.c))) * (1 - c.slip)

    def update(self, skill, level, correct, weight=1.0):
        post = self.post[skill]
        for i, th in enumerate(GRID):
            pr = self.p(th, level)
            lik = pr if correct else 1 - pr
            post[i] *= lik ** weight
        z = sum(post)
        self.post[skill] = [x / z for x in post]

    def mean(self, s):
        return sum(t * w for t, w in zip(GRID, self.post[s]))

    def sd(self, s):
        m = self.mean(s)
        return math.sqrt(sum(w * (t - m) ** 2 for t, w in zip(GRID, self.post[s])))

    def level(self, s, rule):
        """The integer level this skill is reported at."""
        post = self.post[s]
        if rule == "mean":
            return max(0, min(6, int(math.floor(self.mean(s) + 0.5))))
        if rule == "median":
            acc = 0.0
            for t, w in zip(GRID, post):
                acc += w
                if acc >= 0.5:
                    return max(0, min(6, int(math.floor(t + 0.5))))
        mass = [0.0] * 7
        for t, w in zip(GRID, post):
            for L in range(7):
                d = abs(t - L)
                if d < 0.5:
                    mass[L] += w
                elif d == 0.5:
                    mass[L] += 0.5 * w
        return max(range(7), key=lambda L: mass[L])

    def info(self, s, level):
        c = self.cfg
        total = 0.0
        for t, w in zip(GRID, self.post[s]):
            pr = self.p(t, level)
            sg = (pr / (1 - c.slip) - c.g) / (1 - c.g)
            dp = (1 - c.g) * c.k * sg * (1 - sg) * (1 - c.slip)
            total += w * dp * dp / (pr * (1 - pr))
        return total

    def best_level(self, s):
        return max(range(7), key=lambda L: (self.info(s, L), -abs(L - self.mean(s))))


def overall_of(levels, how):
    if how == "mean":
        v = sum(levels) / len(levels)
    elif how == "median":
        v = sorted(levels)[len(levels) // 2]
    else:
        v = min(levels)
    return max(0, min(6, int(math.floor(v + 0.5))))


def run_v3(truth, rng, cfg, speed=None):
    p = Policy(min_items=cfg.min_items, max_items=cfg.max_items, min_per_skill=cfg.min_per_skill)
    est = Est(cfg)
    n = {s: 0 for s in SKILLS}
    total, clock, reason = 0, 0.0, "MaximumItems"
    timed_out = False
    while True:
        remaining = cfg.max_items - total
        if remaining <= 0:
            break
        loads = {s: min_load(p, s, cfg.min_per_skill - n[s], remaining) for s in SKILLS}
        if cfg.skill_order == "sd":
            order = sorted(SKILLS, key=lambda s: (-round(est.sd(s), 3), n[s], SKILLS.index(s)))
        else:
            order = sorted(SKILLS, key=lambda s: (n[s], SKILLS.index(s)))
        chosen = None
        for s in order:
            others = [o for o in SKILLS if o != s]
            if any(loads[o] is None for o in others):
                continue
            budget = remaining - sum(loads[o] for o in others)
            if budget < 1 or GROUP[s] > budget:
                continue
            chosen = s
            break
        if chosen is None:
            reason = "PoolExhausted"
            break
        s = chosen
        L = est.best_level(s)
        shift = rng.gauss(0, 0.3) if s == "Reading" else 0.0
        for i in range(GROUP[s]):
            if speed:
                clock += speed[0] + scenarios.LATENCY + (speed[1] if (s == "Reading" and i == 0) else 0)
                if clock > scenarios.LIMIT:
                    timed_out = True
                    break
            est.update(s, L, truth.answer(s, LEVELS[L], shift))
            n[s] += 1
            total += 1
        if timed_out:
            reason = "TimeExpired"
            break
        if total >= cfg.max_items:
            break
        if total >= cfg.min_items and all(n[x] >= cfg.min_per_skill for x in SKILLS) and all(est.sd(x) <= cfg.tau for x in SKILLS):
            reason = "StableEvidence"
            break
    if reason == "TimeExpired" and total < cfg.min_items:
        return {"cancelled": True, "n": total, "reason": reason}
    levels = [est.level(s, cfg.rule) for s in SKILLS]
    return {"cancelled": False, "n": total, "reason": reason, "overall": overall_of(levels, cfg.aggregate),
            "levels": levels, "means": [est.mean(s) for s in SKILLS], "sds": [est.sd(s) for s in SKILLS], "est": est}


def run_current(truth, rng, policy, weakest_first, speed=None):
    ans = lambda s, level: truth.prob(s, level, rng.gauss(0, 0.3) if s == "Reading" else 0.0)
    out, sup, count, reason = scenarios.attempt(policy, ans, rng, speed, weakest_first)
    if out[0] == "cancelled":
        return {"cancelled": True, "n": count, "reason": reason}
    overall = rank(out[1]) if out[0] == "level" else None
    return {"cancelled": False, "n": count, "reason": reason, "overall": overall, "kind": out[0]}


def evaluate(name, fn, truths_for_level, levels=range(7), runs=300, seed=1):
    rng = random.Random(seed)
    rows = {}
    for t in levels:
        exact = within1 = over = under = none = cancelled = early = 0
        qs = []
        for _ in range(runs):
            tr = Truth(rng, truths_for_level(t))
            r = fn(tr, rng)
            qs.append(r["n"])
            if r["cancelled"]:
                cancelled += 1
                continue
            early += 1 if r["reason"] == "StableEvidence" else 0
            o = r.get("overall")
            if o is None:
                none += 1
                continue
            d = o - t
            exact += d == 0
            within1 += abs(d) <= 1
            over += d > 0
            under += d < 0
        rows[t] = (100 * exact / runs, 100 * within1 / runs, 100 * over / runs, 100 * under / runs, 100 * none / runs, sum(qs) / runs, 100 * early / runs)
    return rows


def print_rows(name, rows):
    cells = "".join(f"{r[0]:>4.0f}/{r[1]:<4.0f}" for r in rows.values())
    qs = "".join(f"{r[5]:>8.0f}" for r in rows.values())
    early = "".join(f"{r[6]:>7.0f}%" for r in rows.values())
    over = "".join(f"{r[2]:>7.0f}%" for r in rows.values())
    none = "".join(f"{r[4]:>7.0f}%" for r in rows.values())
    print(f"  {name}")
    print(f"     {'dung/±1 (%)':<14}{cells}")
    print(f"     {'cao hon thuc':<14}{over}")
    print(f"     {'khong co muc':<14}{none}")
    print(f"     {'so cau TB':<14}{qs}")
    print(f"     {'dung som':<14}{early}")


if __name__ == "__main__":
    uniform = lambda t: {s: t for s in SKILLS}
    print("Hoc sinh co nang luc that o MOT muc cho ca 3 ky nang (0=PreA1 ... 6=C2); 300 hoc sinh moi muc, hoc sinh khac mo hinh cua bo uoc luong")
    print(f"     {'':<14}" + "".join(f"{LEVELS[t]:>9}" for t in range(7)))
    print_rows("D0 hien trang (bat dau A2, cua so 4, muc tong = muc thap nhat)",
               evaluate("D0", lambda tr, rng: run_current(tr, rng, Policy(), False), uniform))
    print_rows("D1 chinh nhe (uu tien ky nang thap, cua so 3, muc tong = muc thap nhat)",
               evaluate("D1", lambda tr, rng: run_current(tr, rng, Policy(window=3), True), uniform))
    for rule in ("mean", "median", "map"):
        print_rows(f"D2 xac suat theo ky nang (tau 0.55, chon muc theo {rule}, muc tong = trung binh cac ky nang)",
                   evaluate("D2", lambda tr, rng, rule=rule: run_v3(tr, rng, Cfg(rule=rule)), uniform))
