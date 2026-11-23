import random
from v3sim import *

N = 300


def dist(results):
    d = {}
    for r in results:
        key = "huy" if r["cancelled"] else (LEVELS[r["overall"]] if r.get("overall") is not None else "khong co muc")
        d[key] = d.get(key, 0) + 1
    top = sorted(d.items(), key=lambda kv: -kv[1])[:4]
    return ", ".join(f"{k} {100*v/len(results):.0f}%" for k, v in top)


def sample(fn, mk_truth, runs=N, seed=3):
    rng = random.Random(seed)
    return [fn(mk_truth(rng), rng) for _ in range(runs)]


uniform = lambda t: {s: t for s in SKILLS}
cfg = Cfg(rule="mean")
v3 = lambda tr, rng, c=cfg: run_v3(tr, rng, c)
d0 = lambda tr, rng: run_current(tr, rng, Policy(), False)

print("1. Truong hop cuc doan (D0 = hien trang | D2 = co che moi)")
for name, mk in [("lam DUNG het moi cau", lambda r: Truth(r, uniform(6), always=True)),
                 ("lam SAI het moi cau", lambda r: Truth(r, uniform(0), always=False)),
                 ("doan mo 25% moi cau", lambda r: Truth(r, uniform(0), always="guess"))]:
    a, b = sample(d0, mk), sample(v3, mk)
    qa = sum(x["n"] for x in a) / len(a)
    qb = sum(x["n"] for x in b) / len(b)
    sb = sum(1 for x in b if x["reason"] == "StableEvidence") / len(b)
    print(f"  {name:<24} D0: {dist(a):<42} {qa:4.0f} cau | D2: {dist(b):<30} {qb:4.0f} cau, dung som {100*sb:3.0f}%")

print("\n2. Do khong chinh xac cua gia dinh ve do kho: hoc sinh qua duoc cau kho hon/de hon gia dinh (c that = 0.5 la khop)")
print(f"  {'c that':<8}" + "".join(f"{LEVELS[t]:>9}" for t in range(7)) + "   sai so trung binh (bac)")
for c in (0.2, 0.5, 0.8):
    errs, cells = [], []
    for t in range(7):
        rr = sample(v3, lambda r, t=t, c=c: Truth(r, uniform(t), c=c))
        e = [x["overall"] - t for x in rr if not x["cancelled"]]
        errs += e
        cells.append(f"{sum(e)/len(e):+9.2f}")
    print(f"  {c:<8}" + "".join(cells) + f"   {sum(errs)/len(errs):+.2f}")

print("\n3. Do doc cua duong cong tra loi: k that rat thap (1.2) / vua (2.0) / rat cao (4.0); bo uoc luong gia dinh 2.0")
for k in (1.2, 2.0, 4.0):
    ex = ok = tot = 0
    for t in range(7):
        rr = sample(v3, lambda r, t=t, k=k: Truth(r, uniform(t), k=k), runs=150)
        for x in rr:
            tot += 1
            ex += x["overall"] == t
            ok += abs(x["overall"] - t) <= 1
    print(f"  k that {k}: dung {100*ex/tot:.0f}%, lech toi da 1 bac {100*ok/tot:.0f}%")

print("\n4. Do nhay cua nguong dung (tau): hoc sinh B1 va B2, so cau va ty le dung")
for tau in (0.4, 0.5, 0.55, 0.7, 0.85):
    c = Cfg(rule="mean", tau=tau)
    row = []
    for t in (2, 3, 4, 5):
        rr = sample(lambda tr, rng, c=c: run_v3(tr, rng, c), lambda r, t=t: Truth(r, uniform(t)), runs=200)
        row.append(f"{LEVELS[t]}: {100*sum(x['overall']==t for x in rr)/len(rr):3.0f}% dung, {sum(x['n'] for x in rr)/len(rr):4.1f} cau")
    print(f"  tau {tau:<5}" + "   ".join(row))

print("\n5. Tieu chi chon ky nang / so cau toi thieu moi ky nang (hoc sinh B1, B2, C1)")
for name, c in [("chon ky nang co do bat dinh lon nhat, toi thieu 8 cau/ky nang", Cfg(rule="mean")),
                ("chon ky nang co do bat dinh lon nhat, toi thieu 6 cau/ky nang", Cfg(rule="mean", min_per_skill=6)),
                ("luan phien theo so cau it nhat, toi thieu 8", Cfg(rule="mean", skill_order="fewest"))]:
    row = []
    for t in (3, 4, 5):
        rr = sample(lambda tr, rng, c=c: run_v3(tr, rng, c), lambda r, t=t: Truth(r, uniform(t)), runs=200)
        row.append(f"{LEVELS[t]} {100*sum(x['overall']==t for x in rr)/len(rr):3.0f}%/{sum(x['n'] for x in rr)/len(rr):4.1f}c")
    print(f"  {name:<66}" + "  ".join(row))

print("\n6. Hoc sinh gioi ky nang nay, yeu ky nang kia: muc tong dung nhat la muc nao? (G, V, R)")
mixes = [((5, 5, 3), "G=C1 V=C1 R=B1"), ((4, 3, 2), "G=B2 V=B1 R=A2"), ((2, 2, 4), "G=A2 V=A2 R=B2"),
         ((3, 3, 0), "G=B1 V=B1 R=PreA1"), ((6, 6, 2), "G=C2 V=C2 R=A2")]
print(f"  {'hoc sinh':<22}{'muc tong "dung"':<17}" + "".join(f"{h:>18}" for h in ("trung binh", "trung vi", "thap nhat")))
for ab, name in mixes:
    truth_overall = int(math.floor(sum(ab) / 3 + 0.5))
    cells = []
    for how in ("mean", "median", "min"):
        c = Cfg(rule="mean", aggregate=how)
        rr = sample(lambda tr, rng, c=c: run_v3(tr, rng, c), lambda r, ab=ab: Truth(r, dict(zip(SKILLS, ab))), runs=200)
        exact = sum(x["overall"] == truth_overall for x in rr) / len(rr)
        cells.append(f"{LEVELS[max(set(x['overall'] for x in rr), key=[x['overall'] for x in rr].count)]} ({100*exact:.0f}% dung)")
    print(f"  {name:<22}{LEVELS[truth_overall]:<17}" + "".join(f"{c:>18}" for c in cells))

print("\n7. Het gio 30 phut (da gom 6,5 s/lan nop): hoc sinh B1 va B2, ba cach")
for name, speed in [("trung binh 30 s/cau, bai doc +60 s", (30, 60)), ("cham 45 s/cau, bai doc +90 s", (45, 90)), ("rat cham 60 s/cau, bai doc +120 s", (60, 120))]:
    for t in (3, 4):
        a = sample(lambda tr, rng: run_current(tr, rng, Policy(), False, speed), lambda r, t=t: Truth(r, uniform(t)), runs=150)
        b = sample(lambda tr, rng: run_v3(tr, rng, cfg, speed), lambda r, t=t: Truth(r, uniform(t)), runs=150)
        qa = sum(x["n"] for x in a) / len(a)
        qb = sum(x["n"] for x in b) / len(b)
        print(f"  {name:<36} {LEVELS[t]}  D0: {dist(a):<34}{qa:4.0f} cau | D2: {dist(b):<34}{qb:4.0f} cau")

print("\n8. Hoc sinh lam cau tha / lam qua loa (D2)")
for name, mk in [("B1 that nhung chi dung toi da 60%", lambda r: Truth(r, uniform(3), slip=0.4)),
                 ("B2 that nhung chi dung toi da 60%", lambda r: Truth(r, uniform(4), slip=0.4))]:
    b = sample(v3, mk)
    print(f"  {name:<40} D2: {dist(b)}")
