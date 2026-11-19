import random
from sim import *

weakest_first = lambda p, hist, s: (rank(route_for(p, s, hist)[0]), sum(1 for h in hist if h[0] == s), SKILLS.index(s))

variants = [
    ("hien trang", Policy(), None),
    ("A. uu tien ky nang dang thap nhat", Policy(), weakest_first),
    ("B. cua so 3 cau", Policy(window=3), None),
    ("C. bat dau tu B1", Policy(start="B1"), None),
    ("D. toi da 48 cau", Policy(max_items=48), None),
    ("A+B", Policy(window=3), weakest_first),
    ("A+D", Policy(max_items=48), weakest_first),
    ("A+B+D", Policy(window=3, max_items=48), weakest_first),
]

print("Muc hien thi cho hoc sinh co nang luc that o tung muc (khong nhieu). Dung neu muc hien thi = nang luc that.")
print(f"{'phuong an':<36}" + "".join(f"{l:>7}" for l in LEVELS) + "   so cau (PreA1..C2)")
for name, p, order in variants:
    cells, sizes = [], []
    for top in LEVELS:
        r = run(p, ability(top), order)
        cells.append(str(r["level"]) if r["level"] else "-")
        sizes.append(len(r["hist"]))
    print(f"{name:<36}" + "".join(f"{c:>7}" for c in cells) + "   " + "/".join(map(str, sizes)))

print("\nNguoi that co nhieu (95% dung cau <= nang luc, doan 25% cau > nang luc), 400 lan: ty le muc hien thi dung / lech 1 / lech >=2 / khong ra muc")
random.seed(11)
for name, p, order in variants:
    row = []
    for top in LEVELS:
        t = rank(top)
        exact = off1 = off2 = none = 0
        for _ in range(400):
            ans = lambda s, level, n: 1 if random.random() < (0.95 if rank(level) <= t else 0.25) else 0
            r = run(p, ans, order)
            if r["level"] is None:
                none += 1
            else:
                d = rank(r["level"]) - t
                if d == 0: exact += 1
                elif abs(d) == 1: off1 += 1
                else: off2 += 1
        row.append((exact, off1, off2, none))
    tot = [sum(x[i] for x in row) for i in range(4)]
    n = sum(tot)
    ceiling = row[3:]  # B1..C2
    print(f"{name:<36} tong: dung {100*tot[0]/n:4.0f}%  lech1 {100*tot[1]/n:4.0f}%  lech>=2 {100*tot[2]/n:4.0f}%  khong ra muc {100*tot[3]/n:3.0f}%"
          f"   | rieng B2-C2: dung {100*sum(x[0] for x in row[4:])/(3*400):3.0f}%")
