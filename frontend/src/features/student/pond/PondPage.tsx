import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Award,
  Check,
  CheckCircle2,
  Coins,
  Gamepad2,
  Hammer,
  History,
  Lock,
  RefreshCw,
  Shirt,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import { Button, buttonClassName, Modal } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { POND_ART_CSS, PondDolphin } from "./PondArt";
import { POND_TANK_CSS, PondTank, type FoodDrop } from "./PondTank";
import {
  CollectionPanel,
  EarnPanel,
  ShopPanel,
  WardrobePanel,
} from "./PondPanels";
import {
  DEFAULT_EQUIPMENT,
  STAGES,
  formatKg,
  stageProgress,
  nextUpgrade,
} from "./pondCatalog";
import type {
  PondDolphin as Dolphin,
  PondEquipment,
  PondItem,
  WearSlot,
  PondStage,
} from "./pondTypes";
import { PondUpgradePanel } from "./PondUpgradePanel";
import { PondAdoptionForm } from "./PondAdoptionForm";
import { PondLeaderboardLink } from "./PondLeaderboardLink";
import {
  PondFoodLocker,
  PondLedgerCard,
  PondStatsHud,
  PondWalletHud,
} from "./PondHud";
import { PondActionError, usePond, type PondController } from "./usePond";

const POND_CSS = `
@media (prefers-reduced-motion:no-preference){
  .pond-pop{animation:pond-pop 1.6s ease-out forwards}
  .pond-coin{animation:pond-coin .9s ease-out forwards}
  .pond-mythic-frame{animation:pond-frame 3s linear infinite}
}
.pond-grade-sss{background:linear-gradient(120deg,#9f1239,#92400e,#0369a1,#155e75,#9f1239);background-size:300% 300%;text-shadow:0 1px 2px rgba(0,0,0,.2)}
@media (prefers-reduced-motion:no-preference){.pond-grade-sss{animation:pond-frame 3s linear infinite}}
.pond-mythic-frame{background:linear-gradient(120deg,#f43f5e,#f59e0b,#0ea5e9,#22d3ee,#f43f5e);background-size:300% 300%}
@keyframes pond-frame{to{background-position:300% 0}}
@keyframes pond-pop{0%{transform:translateY(0) scale(.8);opacity:0}15%{opacity:1;transform:translateY(-6px) scale(1.1)}100%{transform:translateY(-54px);opacity:0}}
@keyframes pond-coin{0%{transform:translate(0,0) scale(.6);opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1);opacity:0}}
`;

type Tab = "shop" | "wardrobe" | "upgrade" | "collection" | "earn";

const NO_BUSY_ITEMS: ReadonlySet<string> = new Set();

export default function PondPage() {
  const { t } = useTranslation("pond");
  const pond = usePond({ loadLeaderboard: false });
  const navigate = useNavigate();
  const [changing, setChanging] = useState<Dolphin | null>(null);
  const [changeBusy, setChangeBusy] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const closeChange = () => {
    setChanging(null);
    pond.retry();
  };

  const dolphin = pond.state?.dolphin ?? null;
  const fedToday = dolphin
    ? (dolphin.fedToday ?? (!dolphin.hungry && dolphin.dailyBurnGrams <= 0))
    : false;

  return (
    <div className="pond-page pb-6 text-sm text-ink">
      <style>{POND_CSS + POND_ART_CSS + POND_TANK_CSS}</style>

      {/* Compact single-row kid-friendly header (zero paragraph walls) */}
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="m-0 text-xl font-bold tracking-tight text-ink">
            {t("title")}
          </h1>
          {dolphin ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                fedToday
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700",
              )}
            >
              {fedToday ? (
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              ) : (
                <UtensilsCrossed className="size-3.5 shrink-0" aria-hidden />
              )}
              {fedToday
                ? t("feeding.fedTodayBadge")
                : t("feeding.notFedTodayBadge")}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/student/games"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className: "bg-surface hover:bg-surface-hover",
            })}
          >
            <Gamepad2 className="size-4 shrink-0 text-sky-600" aria-hidden />
            {t("games.title")}
          </Link>
          <PondLeaderboardLink />
          {dolphin ? (
            <Button
              variant="outline"
              size="sm"
              icon={History}
              className="bg-surface hover:bg-surface-hover"
              onClick={() => setLedgerOpen(true)}
            >
              {t("ledgerTitle")}
            </Button>
          ) : null}
          {pond.mode === "live" && dolphin && (
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              className="bg-surface hover:bg-surface-hover"
              onClick={() => setChanging(dolphin)}
            >
              {t("change.open")}
            </Button>
          )}
        </div>
      </header>

      {pond.mode === "error" ? (
        <ErrorState onRetry={pond.retry} />
      ) : pond.mode === "loading" || !pond.state ? (
        <div className="grid min-h-[50vh] place-items-center">
          <DolphinLoader label={t("loading")} />
        </div>
      ) : dolphin ? (
        <PondHome
          key={`${dolphin.id}:${dolphin.species}`}
          pond={pond}
          dolphin={dolphin}
          onRank={() => navigate("/student/pond/leaderboard")}
        />
      ) : (
        <PondAdoptionForm pond={pond} />
      )}

      {/* Coin History Modal (keeps the main Pond screen clean and focused on playing) */}
      <Modal
        open={ledgerOpen && Boolean(dolphin)}
        title={t("ledgerTitle")}
        onClose={() => setLedgerOpen(false)}
        size="lg"
      >
        {dolphin ? (
          <PondLedgerCard
            pond={pond}
            earned={dolphin.coinsEarnedTotal}
            embedded
          />
        ) : null}
      </Modal>

      <Modal
        open={Boolean(changing)}
        title={t("change.title")}
        onClose={changeBusy ? undefined : closeChange}
        size="lg"
        closeOnBackdrop={false}
      >
        {changing && (
          <PondAdoptionForm
            pond={pond}
            changing={changing}
            onClose={closeChange}
            onBusy={setChangeBusy}
          />
        )}
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------- home */

const GROWTH_WIDTH: Record<PondStage, number> = {
  baby: 36,
  juvenile: 44,
  adult: 52,
  legend: 60,
  ancient: 68,
};

/** Compact 5-stage visual growth path directly below the dolphin tank. */
const GrowthPath = memo(function GrowthPath({ dolphin }: { dolphin: Dolphin }) {
  const { t } = useTranslation("pond");
  const current = STAGES.findIndex((s) => s.stage === dolphin.stage);
  const { ratio } = stageProgress(dolphin.weightGrams, dolphin.stage);
  return (
    <section
      className="rounded-2xl border border-line bg-surface p-3"
      aria-label={t("growthTitle")}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="m-0 text-xs font-bold uppercase tracking-wide text-ink-muted">
          {t("growthTitle")}
        </h2>
        {current < STAGES.length - 1 ? (
          <span className="text-xs font-semibold tabular-nums text-brand-700">
            {Math.round(ratio * 100)}%
          </span>
        ) : null}
      </div>
      <ol className="m-0 grid list-none grid-cols-5 items-stretch gap-2 p-0 max-sm:flex max-sm:snap-x max-sm:overflow-x-auto max-sm:pb-1">
        {STAGES.map((s, i) => {
          const reached = i <= current;
          const isCurrent = i === current;
          const locked = !reached;
          const remaining = Math.max(0, s.fromGrams - dolphin.weightGrams);
          return (
            <li
              key={s.stage}
              className="relative flex min-w-[96px] snap-start flex-col items-center text-center sm:min-w-0"
            >
              <div
                className={cn(
                  "relative flex h-[52px] w-full items-end justify-center overflow-hidden rounded-xl pb-1 transition-colors",
                  isCurrent
                    ? "bg-brand-50 ring-2 ring-brand-500"
                    : locked
                      ? "bg-surface-muted"
                      : "bg-surface-muted/60 ring-1 ring-line",
                )}
              >
                <PondDolphin
                  species={dolphin.species}
                  equipment={
                    reached
                      ? dolphin.equipment
                      : { ...DEFAULT_EQUIPMENT, skin: dolphin.equipment.skin }
                  }
                  stage={s.stage}
                  width={GROWTH_WIDTH[s.stage]}
                  lit={!locked}
                  className="h-auto max-w-full"
                  style={
                    locked
                      ? { filter: "brightness(0)", opacity: 0.16 }
                      : undefined
                  }
                />
                {locked && (
                  <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-surface text-ink-subtle ring-1 ring-line">
                    <Lock className="size-2.5" aria-hidden="true" />
                  </span>
                )}
                {reached && !isCurrent && (
                  <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-emerald-500 text-white">
                    <Check className="size-3" aria-hidden="true" />
                  </span>
                )}
              </div>
              <p
                className={cn(
                  "m-0 mt-1 truncate text-[11px] font-semibold leading-4",
                  isCurrent
                    ? "text-brand-700"
                    : locked
                      ? "text-ink-subtle"
                      : "text-ink",
                )}
              >
                {t(`stages.${s.stage}`)}
              </p>
              <p className="m-0 text-[10px] tabular-nums text-ink-muted">
                {locked && remaining > 0
                  ? t("growthNeed", { kg: formatKg(remaining) })
                  : `${s.fromGrams / 1000} kg`}
              </p>
              {isCurrent && i < STAGES.length - 1 ? (
                <div className="mt-1 h-1 w-4/5 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full rounded-full bg-brand-600"
                    style={{ width: `${Math.round(ratio * 100)}%` }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
});

const TAB_STYLE: Record<
  Tab,
  { icon: typeof ShoppingBag; iconBg: string; activePill: string }
> = {
  shop: {
    icon: ShoppingBag,
    iconBg: "bg-brand-600 text-white",
    activePill: "border-brand-500/50 bg-brand-50 text-brand-700",
  },
  wardrobe: {
    icon: Shirt,
    iconBg: "bg-sky-600 text-white",
    activePill: "border-sky-500/45 bg-sky-500/12 text-ink",
  },
  upgrade: {
    icon: Hammer,
    iconBg: "bg-amber-500 text-white",
    activePill: "border-amber-500/45 bg-amber-500/12 text-ink",
  },
  collection: {
    icon: Award,
    iconBg: "bg-emerald-600 text-white",
    activePill: "border-emerald-500/45 bg-emerald-500/12 text-ink",
  },
  earn: {
    icon: Coins,
    iconBg: "bg-cyan-600 text-white",
    activePill: "border-cyan-500/45 bg-cyan-500/12 text-ink",
  },
};

function PondHome({
  pond,
  dolphin,
  onRank,
}: {
  pond: PondController;
  dolphin: Dolphin;
  onRank: () => void;
}) {
  const { t } = useTranslation("pond");
  const state = pond.state!;
  const [tab, setTab] = useState<Tab>("shop");
  const [tryOn, setTryOn] = useState<PondItem | null>(null);
  const [tankInView, setTankInView] = useState(true);
  const sceneRef = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLElement>(null);
  const [fx, setFx] = useState<{
    id: number;
    value: string;
    coins: boolean;
  } | null>(null);
  const [foods, setFoods] = useState<FoodDrop[]>([]);
  // Separate water-queued drops (not yet sent) from in-flight API calls so locker count never flickers or double-sends.
  const queuedMeals = useRef(new Map<number, FoodDrop>());
  const inFlightMeals = useRef(new Map<number, FoodDrop>());
  const [reservedCountByKey, setReservedCountByKey] = useState<
    ReadonlyMap<string, number>
  >(new Map());
  const syncReserved = useCallback(() => {
    const counts = new Map<string, number>();
    for (const drop of queuedMeals.current.values()) {
      counts.set(drop.itemKey, (counts.get(drop.itemKey) ?? 0) + 1);
    }
    for (const drop of inFlightMeals.current.values()) {
      counts.set(drop.itemKey, (counts.get(drop.itemKey) ?? 0) + 1);
    }
    setReservedCountByKey(counts);
  }, []);
  const consumeQueue = useRef(Promise.resolve());
  const current = useRef({ pond, dolphin });
  useEffect(() => {
    current.current = { pond, dolphin };
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const queued = queuedMeals.current;
    return () => {
      mounted.current = false;
      // Flush any dropped food that has not finished its brief dash yet so navigating away never loses a meal.
      if (queued.size > 0) {
        const leftover = [...queued.values()];
        queued.clear();
        for (const meal of leftover) {
          void current.current.pond.feed(meal.itemKey).catch(() => undefined);
        }
      }
    };
  }, []);
  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setTankInView(entry.isIntersecting),
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [celebrate, setCelebrate] = useState(0);
  const [happy, setHappy] = useState(false);
  const cheerTimer = useRef<number | null>(null);
  const foodSequence = useRef(0);
  useEffect(
    () => () => {
      if (cheerTimer.current) window.clearTimeout(cheerTimer.current);
    },
    [],
  );

  const autoClaimed = useRef(false);
  const feedback = {
    id: `pond-feedback:${pond.mode}:${dolphin.id}`,
    duration: 1600,
    description: undefined,
  };
  const gate = state.nextUpgrade ?? nextUpgrade(dolphin.stage);
  const needsUpgrade = Boolean(gate && dolphin.weightGrams >= gate.weightGrams);

  const openPanelTab = useCallback((target: Tab) => {
    setTab(target);
    panels.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }, []);
  const openUpgrade = useCallback(
    () => openPanelTab("upgrade"),
    [openPanelTab],
  );
  const openEarn = useCallback(() => openPanelTab("earn"), [openPanelTab]);
  const openShop = useCallback(() => openPanelTab("shop"), [openPanelTab]);

  const cheer = useCallback(() => {
    if (cheerTimer.current) window.clearTimeout(cheerTimer.current);
    setHappy(true);
    cheerTimer.current = window.setTimeout(() => setHappy(false), 2000);
  }, []);

  const fail = (e: unknown) =>
    toast.error(
      t(`errors.${e instanceof PondActionError ? e.reason : "generic"}`),
      { ...feedback, duration: 3000 },
    );

  const remindGrowth = (next: Dolphin) => {
    const cap = nextUpgrade(next.stage);
    if (!cap) return false;
    if (
      next.weightGrams >= cap.weightGrams &&
      dolphin.weightGrams < cap.weightGrams
    ) {
      toast.info(
        t("notifications.upgradeReady", {
          name: next.name,
          kg: formatKg(cap.weightGrams),
        }),
        {
          ...feedback,
          description: t("notifications.upgradeHint"),
          action: { label: t("tabs.upgrade"), onClick: openUpgrade },
          duration: 2800,
        },
      );
      return true;
    }
    return false;
  };

  const claim = async (auto = false) => {
    try {
      const added = await pond.claim();
      if (added > 0) {
        setFx({ id: Date.now(), value: `+${added}`, coins: true });
        setCelebrate((n) => n + 1);
        cheer();
        toast.success(t("claimed", { coins: added }), feedback);
      } else if (!auto) {
        toast.info(t("nothingToClaim"), feedback);
      }
    } catch (e) {
      if (!auto) fail(e);
    }
  };

  useEffect(() => {
    if (pond.mode !== "live") return;
    if (!autoClaimed.current) {
      autoClaimed.current = true;
      void claim(true);
    }
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30_000)
        return;
      last = Date.now();
      void claim(true);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pond.mode]);

  const buy = (item: PondItem, quantity = 1): Promise<boolean> => {
    const name = t(`items.${item.key}`, { defaultValue: item.key });
    const purchase = pond.buy(item.key, quantity);
    const wearable = item.category !== "food" && item.category !== "material";
    const wearing = wearable
      ? pond.equip(item.category as WearSlot, item.key)
      : null;
    if (item.category === "food") {
      toast.success(
        t(quantity > 1 ? "locker.storedBulk" : "locker.stored", {
          item: name,
          count: quantity,
        }),
        feedback,
      );
    } else if (item.category === "material") {
      toast.success(
        t(
          quantity > 1
            ? "upgrade.materialBoughtBulk"
            : "upgrade.materialBought",
          { item: name, count: quantity },
        ),
        feedback,
      );
    } else {
      if (item.category === "skin") setCelebrate((n) => n + 1);
      cheer();
      toast.success(t("notifications.purchased", { item: name }), {
        ...feedback,
        description: t("notifications.equipped"),
      });
    }
    void purchase.then(
      () =>
        wearing?.catch(() => {
          if (!mounted.current) return;
          toast.warning(t("notifications.purchased", { item: name }), {
            ...feedback,
            duration: 3000,
            description: t("notifications.equipFailed"),
          });
        }),
      (e) => {
        wearing?.catch(() => undefined);
        if (mounted.current) fail(e);
      },
    );
    return Promise.resolve(true);
  };

  const feed = useCallback(
    (item: PondItem) => {
      const stock = current.current.pond.state?.items.find(
        (i) => i.key === item.key,
      );
      let reserved = 0;
      for (const f of queuedMeals.current.values()) {
        if (f.itemKey === item.key) reserved += 1;
      }
      for (const f of inFlightMeals.current.values()) {
        if (f.itemKey === item.key) reserved += 1;
      }
      if (
        !stock ||
        (stock.quantity ?? 0) <= reserved ||
        stock.growthGrams === 0
      )
        return;
      if (queuedMeals.current.size + inFlightMeals.current.size >= 24) {
        toast.info(t("feeding.waitForFood"), { ...feedback, duration: 1200 });
        return;
      }
      const drop = { id: ++foodSequence.current, itemKey: item.key };
      queuedMeals.current.set(drop.id, drop);
      syncReserved();
      setFoods((previous) => [...previous, drop]);
      cheer();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cheer, syncReserved, t],
  );

  const eat = useCallback(
    (id: number) => {
      const meal = queuedMeals.current.get(id);
      if (!meal) return;
      // Move queued -> inFlight so locker count stays decremented until server HTTP 200 confirms stock.
      queuedMeals.current.delete(id);
      inFlightMeals.current.set(id, meal);
      setFoods((previous) => previous.filter((drop) => drop.id !== id));
      const matched = current.current.pond.state?.items.find(
        (item) => item.key === meal.itemKey,
      );
      if (matched && matched.growthGrams > 0) {
        setFx({
          id: Date.now() + id,
          value: `+${formatKg(matched.growthGrams)} kg`,
          coins: false,
        });
      }
      cheer();
      consumeQueue.current = consumeQueue.current.then(async () => {
        try {
          const next = await current.current.pond.feed(meal.itemKey);
          if (!mounted.current) return;
          if (next.dolphin) remindGrowth(next.dolphin);
          if (
            next.items
              .filter((item) => item.category === "food")
              .every((item) => item.growthGrams === 0)
          ) {
            queuedMeals.current.clear();
          }
        } catch (error) {
          if (mounted.current) {
            queuedMeals.current.clear();
            current.current.pond.retry();
            fail(error);
          }
        } finally {
          inFlightMeals.current.delete(id);
          if (mounted.current) {
            syncReserved();
            setFoods((previous) =>
              previous.filter((drop) => queuedMeals.current.has(drop.id)),
            );
          }
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cheer, syncReserved],
  );

  const lockerItems = useMemo(
    () =>
      state.items.map((item) =>
        item.category === "food"
          ? {
              ...item,
              quantity: Math.max(
                0,
                (item.quantity ?? 0) - (reservedCountByKey.get(item.key) ?? 0),
              ),
            }
          : item,
      ),
    [state.items, reservedCountByKey],
  );

  const equip = useCallback(
    (slot: WearSlot, key: string | null) => {
      toast.success(
        t(key ? "notifications.equippedItem" : "notifications.removedItem", {
          item: key
            ? t(`items.${key}`, { defaultValue: key })
            : t(`categories.${slot}`),
        }),
        feedback,
      );
      void current.current.pond.equip(slot, key).catch((e) => {
        if (mounted.current) fail(e);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  const shown: PondEquipment = useMemo(
    () =>
      tryOn && tryOn.category !== "food" && tryOn.category !== "material"
        ? { ...dolphin.equipment, [tryOn.category]: tryOn.key }
        : dolphin.equipment,
    [tryOn, dolphin.equipment],
  );
  const mood =
    foods.length > 0 || happy ? "excited" : dolphin.hungry ? "hungry" : "happy";

  const tabs: { id: Tab; label: string; ariaLabel?: string }[] = [
    { id: "shop", label: t("tabs.shop") },
    { id: "wardrobe", label: t("tabs.wardrobe") },
    { id: "upgrade", label: t("tabs.upgrade") },
    { id: "collection", label: t("tabs.collection") },
    { id: "earn", label: t("tabs.earnShort"), ariaLabel: t("tabs.earn") },
  ];

  return (
    <div className="min-w-0 space-y-4">
      {/* FULL-WIDTH HERO AQUARIUM TANK */}
      <section
        aria-label={t("pondLabel", { name: dolphin.name })}
        className="min-w-0"
      >
        <div
          ref={sceneRef}
          data-pond-scene
          className="relative h-[320px] min-w-0 overflow-hidden rounded-2xl border border-line sm:h-[380px] lg:h-[420px]"
        >
          <PondTank
            species={dolphin.species}
            equipment={shown}
            stage={dolphin.stage}
            weightGrams={dolphin.weightGrams}
            mood={mood}
            name={dolphin.name}
            foods={foods}
            celebrate={celebrate}
            onEat={eat}
            onInteract={cheer}
          />

          <PondStatsHud dolphin={dolphin} onLevel={openUpgrade} />
          <PondWalletHud
            dolphin={dolphin}
            rank={state.rank}
            total={state.totalDolphins}
            onRank={onRank}
            onStreak={openEarn}
          />
          <PondFoodLocker
            dolphin={dolphin}
            items={lockerItems}
            busyKey={null}
            onFeed={feed}
            onShop={openShop}
          />

          <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2">
            {tryOn && (
              <span className="rounded-full border border-white/25 bg-slate-950/75 px-3 py-1 text-xs font-semibold text-white">
                {t("tryingOn")}
              </span>
            )}
            <div className="relative">
              {fx && (
                <span
                  key={fx.id}
                  className="pointer-events-none absolute inset-0"
                  aria-hidden
                >
                  <span className="pond-pop absolute -top-8 right-2 whitespace-nowrap text-xl font-black text-amber-300 [text-shadow:0_2px_0_#92400e] sm:text-2xl">
                    {fx.value}
                  </span>
                  {fx.coins &&
                    Array.from({ length: 8 }, (_, i) => {
                      const angle = (i / 8) * Math.PI * 2;
                      return (
                        <span
                          key={i}
                          className="pond-coin absolute left-1/2 top-1/2 h-3 w-3 rounded-full bg-amber-300 ring-2 ring-amber-500"
                          style={{
                            ["--dx" as string]: `${Math.cos(angle) * 60}px`,
                            ["--dy" as string]: `${Math.sin(angle) * 44}px`,
                          }}
                        />
                      );
                    })}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {needsUpgrade && (
        <div
          data-pond-growth-reminder
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-ink"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Hammer className="size-4 shrink-0 text-amber-600" aria-hidden />
            <p className="m-0 text-xs font-semibold sm:text-sm">
              {t("notifications.upgradeReady", {
                name: dolphin.name,
                kg: formatKg(gate!.weightGrams),
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={openUpgrade}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white transition-colors hover:bg-amber-600"
          >
            {t("tabs.upgrade")}
          </button>
        </div>
      )}

      {/* FULL-WIDTH 5-STAGE GROWTH BAR */}
      <GrowthPath dolphin={dolphin} />

      {/* FULL-WIDTH PLAY DOCK: Spacious HELIX Squircle Tabs + Zero Clipped Content */}
      <section
        ref={panels}
        className="min-w-0 scroll-mt-20 rounded-2xl border border-line bg-surface p-3.5 sm:p-5"
      >
        <div
          role="tablist"
          aria-label={t("title")}
          className="mb-4 grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2"
        >
          {tabs.map(({ id, label, ariaLabel }) => {
            const isActive = tab === id;
            const style = TAB_STYLE[id];
            const Icon = style.icon;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={isActive}
                aria-label={ariaLabel}
                onClick={() => setTab(id)}
                className={cn(
                  "relative flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 sm:inline-flex sm:h-11 sm:flex-row sm:gap-2.5 sm:px-3.5 sm:py-0",
                  isActive
                    ? cn(style.activePill, "shadow-xs")
                    : "border-line bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg sm:rounded-xl",
                    style.iconBg,
                  )}
                >
                  <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
                </span>
                <span className="w-full truncate text-[10px] font-bold leading-tight sm:w-auto sm:text-sm sm:font-semibold">
                  {label}
                </span>
                {id === "upgrade" && needsUpgrade ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 size-2 rounded-full bg-amber-500 ring-2 ring-surface sm:static sm:ring-0"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        <div role="tabpanel">
          {tab === "upgrade" && (
            <PondUpgradePanel
              pond={pond}
              dolphin={dolphin}
              onShop={() => setTab("shop")}
            />
          )}
          {tab === "shop" && (
            <ShopPanel
              dolphin={dolphin}
              items={state.items}
              busyKeys={NO_BUSY_ITEMS}
              onBuy={buy}
              onTryOn={setTryOn}
            />
          )}
          {tab === "wardrobe" && (
            <WardrobePanel
              dolphin={dolphin}
              items={state.items}
              busyKey={null}
              onEquip={equip}
              onOpenShop={() => setTab("shop")}
            />
          )}
          {tab === "collection" && (
            <CollectionPanel state={state} dolphin={dolphin} />
          )}
          {tab === "earn" && (
            <EarnPanel
              streak={pond.state?.dolphin?.checkInStreak ?? 0}
              studiedToday={pond.state?.dolphin?.checkedInToday ?? false}
            />
          )}
        </div>
      </section>

      {/* Lightweight live try-on preview bubble when hovering a cosmetic item while scrolled down */}
      {tryOn && !tankInView ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-2xl border border-brand-400/50 bg-surface px-3.5 py-2.5 shadow-lg"
        >
          <div className="grid size-16 place-items-center overflow-hidden rounded-xl bg-sky-500/15">
            <PondDolphin
              species={dolphin.species}
              equipment={shown}
              stage={dolphin.stage}
              width={86}
            />
          </div>
          <div className="min-w-0 pr-1">
            <p className="m-0 text-[11px] font-bold uppercase tracking-wide text-brand-700">
              {t("tryingOn")}
            </p>
            <p className="m-0 max-w-[140px] truncate text-sm font-bold text-ink">
              {t(`items.${tryOn.key}`, { defaultValue: tryOn.key })}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
