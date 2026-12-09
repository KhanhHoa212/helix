import { memo, useEffect, useRef, useState } from "react";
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
      <span className="text-[10px] font-semibold text-white/85 sm:text-[11px]">
        {label}
      </span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={value}
        className="h-1.5 overflow-hidden rounded-full bg-white/15 ring-1 ring-white/25 sm:h-2"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            fill,
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      <strong className="text-right text-[10px] font-bold tabular-nums text-white sm:text-[11px]">
        {value}
      </strong>
    </>
  );
}

/** High-contrast dark-tinted stats HUD over the pond water (zero expensive backdrop-blur over 60fps SVG). */
export const PondStatsHud = memo(function PondStatsHud({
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
      className="absolute left-2.5 top-2.5 w-[min(15.5rem,52%)] rounded-2xl border border-white/15 bg-slate-950/65 px-2.5 py-1.5 sm:left-4 sm:top-4 sm:px-3 sm:py-2"
    >
      <div className="mb-1 flex min-w-0 items-center justify-between gap-2 sm:mb-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <p
            title={dolphin.name}
            className="m-0 min-w-0 truncate text-xs font-bold text-white sm:text-sm"
          >
            {dolphin.name}
          </p>
          <button
            type="button"
            onClick={onLevel}
            aria-label={t("upgrade.title")}
            style={{ boxShadow: "inset 0 0 0 1px rgba(252, 211, 77, 0.35)" }}
            className="shrink-0 cursor-pointer rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200 transition-colors hover:bg-amber-400/30 sm:text-[11px]"
          >
            +{level}
          </button>
        </div>
        <span className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white/90 sm:inline-flex">
          {t(`stages.${dolphin.stage}`)}
        </span>
      </div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1 sm:gap-x-2">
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
});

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

/** High-contrast wallet, streak, and rank pills in the pond's top-right corner. */
export const PondWalletHud = memo(function PondWalletHud({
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
      style={
        hot ? { borderColor: "rgba(253, 230, 138, 0.45)" } : undefined
      }
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full border pl-1 pr-2 text-[11px] font-bold text-white transition sm:h-8 sm:gap-1.5 sm:pr-2.5 sm:text-xs",
        hot
          ? "bg-slate-950/65 hover:bg-slate-950/80"
          : "border-white/20 bg-slate-950/60 hover:bg-slate-950/75",
      )}
    >
      <span
        className={cn(
          "grid size-5 place-items-center overflow-visible rounded-full sm:size-6",
          hot ? "bg-amber-500/25 ring-1 ring-amber-300/50" : "bg-white/10",
        )}
      >
        <StreakFlame size={16} active={hot} />
      </span>
      <span className="tabular-nums">
        {t("streak", { count: dolphin.checkInStreak })}
      </span>
    </span>
  );
  return (
    <div
      data-pond-wallet
      className="absolute right-2.5 top-2.5 flex flex-col items-end gap-1 text-xs font-semibold text-white sm:right-4 sm:top-4 sm:gap-1.5"
    >
      <div className="flex flex-col items-end gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-1.5">
        <span
          style={{ borderColor: "rgba(252, 211, 77, 0.35)" }}
          className="inline-flex h-7 items-center gap-1 rounded-full border bg-slate-950/65 px-2.5 text-xs font-black tabular-nums text-amber-200 sm:h-8 sm:gap-1.5 sm:px-3 sm:text-sm"
          aria-label={t("coinsLabel", { coins: dolphin.coinBalance })}
        >
          <Coins className="size-3.5 text-amber-300 sm:size-4" aria-hidden />
          {coins.toLocaleString()}
        </span>
        {rank ? (
          <button
            type="button"
            onClick={onRank}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-slate-950/65 px-2 text-[11px] font-bold text-white transition-colors hover:bg-slate-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-8 sm:px-2.5 sm:text-xs"
          >
            <Trophy className="size-3 text-amber-300 sm:size-3.5" aria-hidden />
            <span className="tabular-nums">{t("rankOf", { rank, total })}</span>
          </button>
        ) : null}
      </div>
      {onStreak ? (
        <button
          type="button"
          onClick={onStreak}
          title={t("earn.streakTitle")}
          className="cursor-pointer rounded-full transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {streakPill}
        </button>
      ) : (
        streakPill
      )}
    </div>
  );
});

/* ----------------------------------------------------------- locker */

/**
 * Quick-feed tray pinned at the bottom-left of the tank: tap any food to drop it in the water.
 */
export const PondFoodLocker = memo(function PondFoodLocker({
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
      className="absolute bottom-3 left-3 flex max-w-[calc(100%-6.5rem)] items-center gap-2 sm:bottom-4 sm:left-4"
    >
      {stock.length === 0 ? (
        <button
          type="button"
          onClick={onShop}
          style={{ borderColor: "rgba(255, 255, 255, 0.6)" }}
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-2xl border border-dashed bg-slate-950/65 px-3.5 text-xs font-bold text-white transition-colors hover:bg-slate-950/80"
        >
          <UtensilsCrossed className="size-4 text-amber-300" aria-hidden />
          {t("locker.emptyShort")}
        </button>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-slate-950/60 px-2.5 py-2">
          <span className="hidden items-center gap-1 text-[11px] font-bold text-white/90 sm:inline-flex">
            <UtensilsCrossed className="size-3.5 text-amber-300" aria-hidden />
            {t("locker.title")}
          </span>
          <ul className="-my-1 flex min-w-0 gap-2 overflow-x-auto py-1 pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                    className="relative grid size-12 cursor-pointer place-items-center rounded-xl bg-white/15 ring-1 ring-white/35 transition-transform hover:-translate-y-0.5 hover:bg-white/25 active:scale-95 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ItemPreview
                      item={item}
                      species={dolphin.species}
                      equipment={dolphin.equipment}
                      width={40}
                    />
                    <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-orange-500 px-1 text-center text-[11px] font-black leading-5 text-white shadow">
                      {item.quantity}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
});

/* ----------------------------------------------------------- ledger */

const PAGE_SIZE = 8;

/** Coin history rendered cleanly inside a modal or standalone card, one page at a time. */
export function PondLedgerCard({
  pond,
  earned,
  embedded = false,
}: {
  pond: PondController;
  earned: number;
  embedded?: boolean;
}) {
  const { t } = useTranslation("pond");
  const [requested, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pages);
  const ledger = usePondLedger(pond, page, PAGE_SIZE);
  if (!ledger.loading && ledger.total !== total) setTotal(ledger.total);

  const from = ledger.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, ledger.total);
  return (
    <section
      className={cn(
        embedded ? "min-w-0" : "rounded-2xl border border-line bg-surface p-4",
      )}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-xs font-medium text-ink-muted">
          {t("earnedSoFar", { coins: earned })}
        </p>
        {pages > 1 && (
          <nav
            aria-label={t("ledgerTitle")}
            className="flex items-center gap-1 text-xs text-ink-muted"
          >
            <span aria-live="polite" className="mr-1 tabular-nums">
              {t("ledger.range", { from, to, total: ledger.total })}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              aria-label={t("ledger.prev")}
              className="grid size-8 cursor-pointer place-items-center rounded-lg border border-line bg-surface text-ink hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="min-w-14 text-center font-semibold tabular-nums text-ink">
              {t("ledger.page", { page, pages })}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page >= pages}
              aria-label={t("ledger.next")}
              className="grid size-8 cursor-pointer place-items-center rounded-lg border border-line bg-surface text-ink hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </nav>
        )}
      </div>
      {ledger.failed ? (
        <p className="text-sm text-rose-600">{t("ledger.failed")}</p>
      ) : ledger.loading ? (
        <div className="grid gap-1.5 sm:grid-cols-2" aria-hidden>
          {Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="h-11 animate-pulse rounded-xl bg-surface-muted"
            />
          ))}
        </div>
      ) : (
        <CoinLedger entries={ledger.entries} limit={PAGE_SIZE} columns />
      )}
    </section>
  );
}
