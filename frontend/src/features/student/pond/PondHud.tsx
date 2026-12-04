import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Trophy,
  UtensilsCrossed,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { StreakFlame } from "@/features/student/components/StreakFlame";
import { ItemPreview } from "./PondArt";
import { CoinLedger } from "./PondPanels";
import { STAGES, formatKg, stageProgress } from "./pondCatalog";
import type { PondDolphin, PondItem } from "./pondTypes";
import { usePondLedger, type PondController } from "./usePond";

/** Text that stays readable over bright water. */
const ON_WATER = "[text-shadow:0_1px_2px_rgba(15,23,42,.75)]";

/* ------------------------------------------------------------ stats */

function HudBar({
  label,
  value,
  ratio,
  fill,
}: {
  label: string;
  value: string;
  ratio: number;
  fill: string;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <>
      <span className="text-[11px] font-semibold text-white/90">{label}</span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={value}
        className="h-2 overflow-hidden rounded-full bg-slate-900/35 ring-1 ring-white/30"
      >
        <div
          className={cn("h-full rounded-full", fill)}
          style={{ width: `${percent}%` }}
        />
      </div>
      <strong className="text-right text-[11px] font-bold tabular-nums text-white">
        {value}
      </strong>
    </>
  );
}

/** Name, level and the growth bars, drawn straight on the water. */
export function PondStatsHud({
  dolphin,
  onLevel,
}: {
  dolphin: PondDolphin;
  onLevel: () => void;
}) {
  const { t } = useTranslation("pond");
  const progress = stageProgress(dolphin.weightGrams, dolphin.stage);
  const level = dolphin.growthLevel
    ? dolphin.growthLevel - 1
    : STAGES.findIndex((s) => s.stage === dolphin.stage);
  return (
    <div
      data-pond-summary
      className={cn(
        "absolute left-3 top-3 w-[min(15rem,46%)] sm:left-4 sm:top-4",
        ON_WATER,
      )}
    >
      <div className="mb-1.5 flex min-w-0 items-center gap-2">
        <p
          title={dolphin.name}
          className="min-w-0 truncate text-sm font-bold text-white"
        >
          {dolphin.name}
        </p>
        <button
          type="button"
          onClick={onLevel}
          aria-label={t("upgrade.title")}
          className="shrink-0 rounded-md bg-slate-900/70 px-1.5 py-0.5 text-[11px] font-black text-amber-200 [text-shadow:none] hover:bg-slate-900/85"
        >
          +{level}
        </button>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
        <HudBar
          label={t("upgrade.weightLabel")}
          ratio={progress.ratio}
          fill="bg-sky-400"
          value={`${formatKg(dolphin.weightGrams)}${progress.nextGrams ? `/${progress.nextGrams / 1000}` : ""} kg`}
        />
        <HudBar
          label={t("upgrade.foodLabel")}
          ratio={dolphin.foodEfficiencyPercent / 100}
          fill="bg-emerald-400"
          value={`${dolphin.foodEfficiencyPercent}%`}
        />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- wallet */

/** Animate only the small wallet, keeping the pond SVG out of these frame updates. */
function useAnimatedCoins(target: number, duration = 700) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const begun = Date.now();
    let timer = 0;
    const tick = () => {
      const p = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1
        : Math.min((Date.now() - begun) / duration, 1);
      const next = Math.round(start + (target - start) * (1 - (1 - p) ** 3));
      setValue(next);
      from.current = next;
      if (p < 1) timer = window.setTimeout(tick, 16);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [target, duration]);
  return value;
}

/** Coins, streak and rank in the pond's top-right corner. */
export function PondWalletHud({
  dolphin,
  rank,
  total,
  onRank,
  onStreak,
}: {
  dolphin: PondDolphin;
  rank: number | null;
  total: number;
  onRank: () => void;
  onStreak?: () => void;
}) {
  const { t } = useTranslation("pond");
  const coins = useAnimatedCoins(dolphin.coinBalance);
  const hot = dolphin.checkInStreak > 0;
  const streakPill = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-xs font-bold text-white backdrop-blur-sm transition",
        hot
          ? "border-amber-200/60 bg-[var(--blue-950)]/70 shadow-[0_4px_12px_rgba(8,46,79,0.28)] hover:bg-[var(--blue-950)]/85"
          : "border-white/25 bg-[var(--blue-950)]/50 hover:bg-[var(--blue-950)]/70",
      )}
    >
      <span
        className={cn(
          "grid h-7 w-7 place-items-center overflow-visible rounded-full",
          hot
            ? "bg-[var(--blue-900)]/90 ring-1 ring-amber-300/55"
            : "bg-white/10",
        )}
      >
        <StreakFlame size={22} active={hot} />
      </span>
      <span>{t("streak", { count: dolphin.checkInStreak })}</span>
    </span>
  );
  return (
    <div
      className={cn(
        "absolute right-3 top-3 flex flex-col items-end gap-1.5 text-xs font-semibold text-white sm:right-4 sm:top-4 sm:flex-row sm:items-center sm:gap-2.5",
        ON_WATER,
      )}
    >
      <span
        className="flex items-center gap-1.5 text-lg font-black tabular-nums text-amber-200"
        aria-label={t("coinsLabel", { coins: dolphin.coinBalance })}
      >
        <Coins className="h-5 w-5 drop-shadow" aria-hidden />
        {coins.toLocaleString()}
      </span>
      {onStreak ? (
        <button
          type="button"
          onClick={onStreak}
          title={t("earn.streakTitle")}
          className="cursor-pointer rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {streakPill}
        </button>
      ) : (
        streakPill
      )}
      {rank && (
        <button
          type="button"
          onClick={onRank}
          className="flex h-8 items-center gap-1 rounded-lg px-1.5 hover:bg-white/15"
        >
          <Trophy className="h-4 w-4 text-amber-200 drop-shadow" aria-hidden />
          {t("rankOf", { rank, total })}
        </button>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- locker */

/**
 * Food the student bought waits here. Each slot feeds one portion, so buying
 * and feeding stay two separate choices.
 */
export function PondFoodLocker({
  dolphin,
  items,
  busyKey,
  onFeed,
  onShop,
}: {
  dolphin: PondDolphin;
  items: PondItem[];
  busyKey: string | null;
  onFeed: (item: PondItem) => void;
  onShop: () => void;
}) {
  const { t } = useTranslation("pond");
  const stock = items.filter(
    (i) => i.category === "food" && (i.quantity ?? 0) > 0,
  );
  const itemName = (key: string) => t(`items.${key}`, { defaultValue: key });
  return (
    <div
      role="group"
      aria-label={t("locker.title")}
      className="absolute bottom-3 left-3 flex max-w-[calc(100%-12rem)] items-end gap-1.5 sm:bottom-4 sm:left-4"
    >
      <span
        className={cn(
          "mb-1 hidden shrink-0 items-center gap-1 text-[11px] font-bold text-white sm:flex",
          ON_WATER,
        )}
      >
        <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden />
        {t("locker.title")}
      </span>
      {stock.length === 0 ? (
        <button
          type="button"
          onClick={onShop}
          className="flex h-10 items-center gap-2 rounded-xl border border-dashed border-white/70 bg-slate-900/30 px-3 text-xs font-semibold text-white hover:bg-slate-900/45"
        >
          <UtensilsCrossed className="h-4 w-4 sm:hidden" aria-hidden />
          {t("locker.empty")}
        </button>
      ) : (
        <ul className="-mt-2 flex min-w-0 gap-2 overflow-x-auto pr-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {stock.map((item) => {
            const full = item.growthGrams === 0;
            const label = full
              ? t("locker.full")
              : t("locker.feedOne", {
                  item: itemName(item.key),
                  count: item.quantity ?? 0,
                });
            return (
              <li key={item.key} className="shrink-0">
                <button
                  type="button"
                  onClick={() => onFeed(item)}
                  disabled={busyKey !== null || full}
                  title={label}
                  aria-label={label}
                  className="relative grid size-12 place-items-center rounded-xl bg-slate-900/40 ring-1 ring-white/40 transition-transform hover:-translate-y-0.5 hover:bg-slate-900/55 disabled:translate-y-0 disabled:opacity-50"
                >
                  <ItemPreview
                    item={item}
                    species={dolphin.species}
                    equipment={dolphin.equipment}
                    width={42}
                  />
                  <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-orange-500 px-1 text-center text-[11px] font-black leading-5 text-white shadow">
                    {item.quantity}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- ledger */

const PAGE_SIZE = 8;

/** Coin history, one page at a time so a long history never stretches the page. */
export function PondLedgerCard({
  pond,
  earned,
}: {
  pond: PondController;
  earned: number;
}) {
  const { t } = useTranslation("pond");
  const [requested, setPage] = useState(1);
  // Ask for the clamped page, so a shrinking history never shows an empty one.
  const [total, setTotal] = useState(0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pages);
  const ledger = usePondLedger(pond, page, PAGE_SIZE);
  if (!ledger.loading && ledger.total !== total) setTotal(ledger.total);

  const from = ledger.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, ledger.total);
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {t("ledgerTitle")}
          </h2>
          <p className="text-xs text-slate-500">
            {t("earnedSoFar", { coins: earned })}
          </p>
        </div>
        {pages > 1 && (
          <nav
            aria-label={t("ledgerTitle")}
            className="flex items-center gap-1 text-xs text-slate-600"
          >
            <span aria-live="polite" className="mr-1 tabular-nums">
              {t("ledger.range", { from, to, total: ledger.total })}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              aria-label={t("ledger.prev")}
              className="grid size-8 place-items-center rounded-lg ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span className="min-w-14 text-center font-semibold tabular-nums">
              {t("ledger.page", { page, pages })}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page >= pages}
              aria-label={t("ledger.next")}
              className="grid size-8 place-items-center rounded-lg ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </nav>
        )}
      </div>
      {ledger.failed ? (
        <p className="text-sm text-red-700">{t("ledger.failed")}</p>
      ) : ledger.loading ? (
        <div className="grid gap-1 md:grid-cols-2" aria-hidden>
          {Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="h-11 animate-pulse rounded-xl bg-slate-100"
            />
          ))}
        </div>
      ) : (
        <CoinLedger entries={ledger.entries} limit={PAGE_SIZE} columns />
      )}
    </section>
  );
}
