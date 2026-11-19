import random
from sim import *

print("=== 1. Hoc sinh co nang luc that o muc X: dung het cau <= X, sai het cau > X (khong nhieu) ===")
print(f"{'nang luc that':<14}{'so cau':>7}  {'ly do dung':<15}{'G':>4}{'V':>4}{'R':>4}   {'muc hien thi':<12}{'cau/KN G-V-R'}")
for top in LEVELS:
    r = run(Policy(), ability(top))
    n = {s: sum(1 for h in r["hist"] if h[0] == s) for s in SKILLS}
    sup = r["sup"]
    print(f"{top:<14}{len(r['hist']):>7}  {r['reason']:<15}{str(sup['Grammar']):>4}{str(sup['Vocabulary']):>4}{str(sup['Reading']):>4}   {str(r['level']):<12}{n['Grammar']}-{n['Vocabulary']}-{n['Reading']}")

print("\n=== 2. Cau cuoi bai co co ich khong? (hoc sinh lam dung het) ===")
r = run(Policy(), ability("C2"))
hist = r["hist"]
for cut in (36, 37, 38, 39, 40):
    sub = hist[:cut]
    lv, sup = decide(Policy(), sub)
    print(f"  dung sau {cut} cau -> muc {lv}  (G {sup['Grammar']}, V {sup['Vocabulary']}, R {sup['Reading']})")
tail = r["seq"][-4:]
print("  4 cau cuoi:", [(s[0], l) for s, l, _ in tail], "-> moi ky nang chi co 2 cau o C1, ma muon duoc tinh phai co >= 3")

print("\n=== 3. Moi lan chi doi MOT thu, voi hoc sinh lam dung het (C2) va hoc sinh that su o B2 ===")


def show(name, p, order=None):
    out = []
    for top in ("B2", "C2"):
        r = run(p, ability(top), order)
        sup = r["sup"]
        out.append(f"nang luc {top}: muc {r['level']}  (G {sup['Grammar']}, V {sup['Vocabulary']}, R {sup['Reading']}; {len(r['hist'])} cau, {r['reason']})")
    print(f"  {name:<46}" + "   |   ".join(out))


show("hien trang", Policy())
show("tang so cau toi da 40 -> 48", Policy(max_items=48))
show("tang so cau toi da 40 -> 56", Policy(max_items=56))
show("tang so cau toi da 40 -> 64", Policy(max_items=64))
show("bat dau tu B1 thay vi A2", Policy(start="B1"))
show("cua so dinh tuyen 4 -> 3 cau", Policy(window=3))
show("bai doc 3 cau -> 1 cau (chi de do nguyen nhan)", Policy(group={"Grammar": 1, "Vocabulary": 1, "Reading": 1}))
weakest_first = lambda p, hist, s: (rank(route_for(p, s, hist)[0]), sum(1 for h in hist if h[0] == s), SKILLS.index(s))
show("uu tien ky nang dang o muc thap nhat", Policy(), weakest_first)

print("\n=== 4. Nguoi that khong hoan hao: dung 95% cau <= nang luc, doan 25% cau > nang luc (500 lan moi muc) ===")
print(f"{'nang luc that':<14}" + "".join(f"{l:>6}" for l in LEVELS) + "   khong ra muc   trung vi so cau")
random.seed(7)
for top in LEVELS:
    counts = {l: 0 for l in LEVELS}
    none = 0
    sizes = []
    for _ in range(500):
        t = rank(top)
        ans = lambda s, level, n: 1 if random.random() < (0.95 if rank(level) <= t else 0.25) else 0
        r = run(Policy(), ans)
        sizes.append(len(r["hist"]))
        if r["level"] is None:
            none += 1
        else:
            counts[r["level"]] += 1
    sizes.sort()
    print(f"{top:<14}" + "".join(f"{counts[l]:>6}" for l in LEVELS) + f"   {none:>8}      {sizes[len(sizes)//2]}")
