"""All figures of the plan, for the proposed configuration: probability estimator, tau 0.55, slip 3 percent, 24 to 40 questions,
8 per skill, level per skill = rounded posterior mean, overall level = rounded mean of the three skill levels."""
import random
from collections import Counter
from v3sim import *
import v3pool

CFG = dict(rule="mean", tau=0.55, slip=0.03)
uniform = lambda t: {s: t for s in SKILLS}
cfg = Cfg(**CFG)


def sec(t):
    print("\n" + "=" * 8 + " " + t)


sec("1. Mot lan lam, hoc sinh co nang luc that o mot muc (500 hoc sinh moi muc)")
rng = random.Random(2026)
tot = [0, 0, 0, 0, 0, 0]
print(f"{'nang luc':<10}{'dung':>7}{'lech<=1':>9}{'cao hon':>9}{'thap hon':>10}{'cau TB':>8}{'dung som':>10}{'cau min-max':>13}")
for t in range(7):
    N = 500
    ex = w1 = ov = un = early = 0
    qs = []
    for _ in range(N):
        r = run_v3(Truth(rng, uniform(t)), rng, cfg)
        d = r["overall"] - t
        ex += d == 0; w1 += abs(d) <= 1; ov += d > 0; un += d < 0; early += r["reason"] == "StableEvidence"; qs.append(r["n"])
    for i, v in enumerate((ex, w1, ov, un, early, sum(qs))):
        tot[i] += v
    print(f"{LEVELS[t]:<10}{100*ex/N:>6.0f}%{100*w1/N:>8.0f}%{100*ov/N:>8.0f}%{100*un/N:>9.0f}%{sum(qs)/N:>8.1f}{100*early/N:>9.0f}%{min(qs):>8}-{max(qs)}")
T = 3500
print(f"{'tong':<10}{100*tot[0]/T:>6.0f}%{100*tot[1]/T:>8.0f}%{100*tot[2]/T:>8.0f}%{100*tot[3]/T:>9.0f}%{tot[5]/T:>8.1f}{100*tot[4]/T:>9.0f}%")


sec("2. Truong hop cuc doan va bai that cua ban")
class Replay(Truth):
    def __init__(self, rng, wrong_first=True):
        super().__init__(rng, uniform(6), always=True); self.first = wrong_first
    def prob(self, skill, level, shift=0.0):
        if skill == "Grammar" and self.first:
            self.first = False; return 0.0
        return 1.0
for name, mk in [("dung het moi cau", lambda r: Truth(r, uniform(6), always=True)),
                 ("dung het tru cau Grammar dau tien (bai that)", lambda r: Replay(r)),
                 ("sai het moi cau", lambda r: Truth(r, uniform(0), always=False)),
                 ("doan mo 25% moi cau", lambda r: Truth(r, uniform(0), always="guess"))]:
    rng = random.Random(5)
    rr = [run_v3(mk(rng), rng, cfg) for _ in range(100)]
    d = Counter(LEVELS[r["overall"]] for r in rr)
    print(f"  {name:<46} {dict(d)}  cau TB {sum(r['n'] for r in rr)/100:.0f}, dung som {sum(r['reason']=='StableEvidence' for r in rr)}%")


sec("3. Hoc sinh gioi ky nang nay, yeu ky nang kia: muc tong dung = lam tron trung binh nang luc ba ky nang")
print(f"  {'hoc sinh':<22}{'muc dung':<10}{'trung binh':>18}{'trung vi':>18}{'thap nhat':>18}")
for ab, name in [((5, 5, 3), "G=C1 V=C1 R=B1"), ((4, 3, 2), "G=B2 V=B1 R=A2"), ((2, 2, 4), "G=A2 V=A2 R=B2"),
                 ((3, 3, 0), "G=B1 V=B1 R=PreA1"), ((6, 6, 2), "G=C2 V=C2 R=A2")]:
    truth_overall = int(math.floor(sum(ab) / 3 + 0.5))
    cells = []
    for how in ("mean", "median", "min"):
        c = Cfg(**CFG, aggregate=how)
        rng = random.Random(9)
        rr = [run_v3(Truth(rng, dict(zip(SKILLS, ab))), rng, c) for _ in range(250)]
        exact = sum(r["overall"] == truth_overall for r in rr) / len(rr)
        top = Counter(r["overall"] for r in rr).most_common(1)[0][0]
        cells.append(f"{LEVELS[top]} ({100*exact:.0f}% dung)")
    print(f"  {name:<22}{LEVELS[truth_overall]:<10}" + "".join(f"{c:>18}" for c in cells))


sec("4. Giua cac lan lam: quy tac hien thi muc (6 lan, hoc sinh that khong doi hoac thay doi)")
def run_seq(truth, kinds, rng, mode, hold):
    shown, confirmed, last, prior, qsum, qn = [], None, None, None, 0, 0
    for i, t in enumerate(truth):
        c = Cfg(**CFG, prior=prior)
        r = run_v3(Truth(rng, {s: t for s in SKILLS}, **kinds[i]), rng, c)
        qsum += r["n"]; qn += 1
        if not r["cancelled"]:
            o = r["overall"]
            if not hold or confirmed is None or o >= confirmed:
                confirmed = o
            elif last is not None and last < confirmed:
                confirmed = max(o, last)
            last = o
        shown.append(confirmed)
        prior = {s: (float(confirmed), 1.5) for s in SKILLS} if (mode == "E2" and confirmed is not None) else None
    return shown, qsum / qn
plain, sloppy, guess = {}, {"slip": 0.4}, {"always": "guess"}
cases = [("B1 khong doi", [3] * 6, [plain] * 6), ("B2 khong doi", [4] * 6, [plain] * 6),
         ("Tien bo that A2 A2 B1 B1 B2 B2", [2, 2, 3, 3, 4, 4], [plain] * 6), ("Tut that B2 B2 B2 B1 B1 B1", [4, 4, 4, 3, 3, 3], [plain] * 6),
         ("B1, lan 3 lam cau tha", [3] * 6, [plain, plain, sloppy, plain, plain, plain]),
         ("B1, lan 3 bam dai", [3] * 6, [plain, plain, guess, plain, plain, plain])]
rules = [("A  moi nhat, khong cho xac nhan", "none", False), ("C  moi nhat, ha muc can lan 2 xac nhan", "none", True),
         ("E2 C + lan sau xuat phat tu muc da xac nhan (do rong 1.5)", "E2", True)]
for title, truth, kinds in cases:
    print(f"  {title}")
    print(f"    {'quy tac':<62}{'dung':>6}{'thap hon':>10}{'cao hon':>9}{'tre':>6}{'cau TB':>8}")
    for name, mode, hold in rules:
        rng = random.Random(31)
        ex = un = ov = tot_ = 0; lags = []; qs = []
        for _ in range(250):
            sh, q = run_seq(truth, kinds, rng, mode, hold)
            qs.append(q)
            for i in range(1, len(truth)):
                if sh[i] is None: continue
                d = sh[i] - truth[i]; tot_ += 1; ex += d == 0; un += d < 0; ov += d > 0
            ch = next((i for i in range(1, len(truth)) if truth[i] != truth[i - 1]), None)
            if ch is not None:
                lags.append(next((j - ch for j in range(ch, len(truth)) if sh[j] == truth[j]), len(truth) - ch))
        lag = f"{sum(lags)/len(lags):.1f}" if lags else "-"
        print(f"    {name:<62}{100*ex/tot_:>5.0f}%{100*un/tot_:>9.0f}%{100*ov/tot_:>8.0f}%{lag:>6}{sum(qs)/len(qs):>8.1f}")


sec("5. Lam lai 8 lan voi ngan hang huu han (so cau that), hoc sinh khong doi; dung% / so cau / cau lap lai")
for t in (2, 3, 4, 5):
    rng = random.Random(40 + t)
    rows = [[] for _ in range(8)]
    for _ in range(150):
        fresh = {s: list(v3pool.SETS[s]) for s in SKILLS}
        tr = Truth(rng, uniform(t))
        for a in range(8):
            rows[a].append(v3pool.run_pool(tr, rng, cfg, fresh))
    print(f"  {LEVELS[t]}: " + " | ".join(f"{a+1}: {100*sum(x['overall']==t for x in rows[a])/150:3.0f}% {sum(x['n'] for x in rows[a])/150:4.1f}c {sum(x['repeats'] for x in rows[a])/150:4.1f}r" for a in range(8)))


sec("6. Do nhay voi gia dinh ve do kho (c that; 0.5 la khop gia dinh): sai so trung binh theo muc that")
print(f"  {'c that':<8}" + "".join(f"{LEVELS[t]:>9}" for t in range(7)) + "   chung")
for c in (0.2, 0.5, 0.8):
    errs, cells = [], []
    rng = random.Random(77)
    for t in range(7):
        e = []
        for _ in range(200):
            r = run_v3(Truth(rng, uniform(t), c=c), rng, cfg)
            e.append(r["overall"] - t)
        errs += e; cells.append(f"{sum(e)/len(e):+9.2f}")
    print(f"  {c:<8}" + "".join(cells) + f"   {sum(errs)/len(errs):+.2f}")
