"""Between tests: how the level that is shown moves up and down, with the new estimator (tau 0.5, 24-40 questions, 8 per skill)."""
import random
from v3sim import *

BASE = dict(rule="mean", tau=0.5)


def attempt_seq(levels_true, kinds, prior_mode, rng, prior_sd=1.0):
    """prior_mode: 'none' | 'last' (carry the last posterior mean per skill as the prior of the next test)."""
    results, prior = [], None
    for i, t in enumerate(levels_true):
        cfg = Cfg(**BASE, prior=prior)
        tr = Truth(rng, {s: t for s in SKILLS}, **kinds[i])
        r = run_v3(tr, rng, cfg)
        results.append(r)
        if prior_mode == "last" and not r["cancelled"]:
            prior = {s: (r["means"][j], prior_sd) for j, s in enumerate(SKILLS)}
    return results


def shown(results, hold):
    """Level displayed after each attempt. hold: a drop is applied only when the next result confirms it."""
    out, confirmed, last = [], None, None
    for r in results:
        if r["cancelled"]:
            out.append(confirmed)
            continue
        o = r["overall"]
        if not hold or confirmed is None or o >= confirmed:
            confirmed = o
        elif last is not None and last < confirmed:
            confirmed = max(o, last)       # two results in a row are below the confirmed level
        # else: first drop, keep showing the confirmed level
        last = o
        out.append(confirmed)
    return out


def evaluate(title, truth, kinds, runs=300, seed=17):
    rng_seed = seed
    rules = [("A. moi lan do doc lap, hien thi lan moi nhat", "none", False),
             ("B. lan sau lay muc lan truoc lam gia dinh ban dau", "last", False),
             ("C. A + ha muc can lan thu 2 xac nhan", "none", True),
             ("D. B + ha muc can lan thu 2 xac nhan", "last", True)]
    print(f"  {title}")
    print(f"    {'quy tac':<56}{'sai so TB':>10}{'dung':>7}{'thap hon':>10}{'cao hon':>9}{'doi muc/lan':>13}{'tre khi doi that':>18}")
    for name, mode, hold in rules:
        rng = random.Random(rng_seed)
        errs, flips, lags = [], 0, []
        under = over = exact = total = 0
        for _ in range(runs):
            res = attempt_seq(truth, kinds, mode, rng)
            sh = shown(res, hold)
            for i in range(1, len(truth)):
                if sh[i] is None:
                    continue
                d = sh[i] - truth[i]
                errs.append(d)
                total += 1
                under += d < 0
                over += d > 0
                exact += d == 0
                flips += sh[i] != sh[i - 1]
            # lag: first attempt after a real change at which the display equals the new truth
            change = next((i for i in range(1, len(truth)) if truth[i] != truth[i - 1]), None)
            if change is not None:
                lag = next((j - change for j in range(change, len(truth)) if sh[j] == truth[j]), len(truth) - change)
                lags.append(lag)
        lagtxt = f"{sum(lags)/len(lags):.1f} lan" if lags else "-"
        print(f"    {name:<56}{sum(errs)/len(errs):>+10.2f}{100*exact/total:>6.0f}%{100*under/total:>9.0f}%{100*over/total:>8.0f}%"
              f"{flips/(runs*(len(truth)-1)):>13.2f}{lagtxt:>18}")


if __name__ == "__main__":
    plain = {}
    sloppy = {"slip": 0.4}
    fast_wrong = {"always": "guess"}
    print("Co che moi (tau 0.5). 'tre khi doi that' = so lan lam them sau khi nang luc thay doi that cho toi khi hien thi dung")
    evaluate("B1 khong doi, 6 lan", [3] * 6, [plain] * 6)
    evaluate("B2 khong doi, 6 lan", [4] * 6, [plain] * 6)
    evaluate("Tien bo that: A2 A2 B1 B1 B2 B2", [2, 2, 3, 3, 4, 4], [plain] * 6)
    evaluate("Tut that: B2 B2 B2 B1 B1 B1 (lau khong hoc)", [4, 4, 4, 3, 3, 3], [plain] * 6)
    evaluate("B1 khong doi nhung lan 3 lam cau tha (dung toi da 60%)", [3] * 6, [plain, plain, sloppy, plain, plain, plain])
    evaluate("B1 khong doi nhung lan 3 chi bam dai (doan mo)", [3] * 6, [plain, plain, fast_wrong, plain, plain, plain])
