import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Gamepad2, Hammer, Lock, RefreshCw } from "lucide-react";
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
.pond-grade-sss{background:linear-gradient(120deg,#9f1239,#92400e,#6b21a8,#155e75,#9f1239);background-size:300% 300%;text-shadow:0 1px 2px rgba(0,0,0,.2)}
@media (prefers-reduced-motion:no-preference){.pond-grade-sss{animation:pond-frame 3s linear infinite}}
.pond-mythic-frame{background:linear-gradient(120deg,#f43f5e,#f59e0b,#a855f7,#22d3ee,#f43f5e);background-size:300% 300%}
@keyframes pond-frame{to{background-position:300% 0}}
@keyframes pond-pop{0%{transform:translateY(0) scale(.8);opacity:0}15%{opacity:1;transform:translateY(-6px) scale(1.1)}100%{transform:translateY(-54px);opacity:0}}
@keyframes pond-coin{0%{transform:translate(0,0) scale(.6);opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1);opacity:0}}
`;

type Tab = "upgrade" | "shop" | "wardrobe" | "collection" | "earn";

export default function PondPage() {
  const { t } = useTranslation("pond");
  const pond = usePond({ loadLeaderboard: false });
  const navigate = useNavigate();
  const [changing, setChanging] = useState<Dolphin | null>(null);
  const [changeBusy, setChangeBusy] = useState(false);
  const closeChange = () => {
    setChanging(null);
    pond.retry();
  };

  return (
    <div className="pond-page pb-6 text-sm">
      <style>{POND_CSS + POND_ART_CSS + POND_TANK_CSS}</style>
      <header className="flex flex-wrap items-start justify-between gap-2 pb-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{t("title")}</h1>
          <p className="mt-1 max-w-[68ch] text-sm leading-5 text-slate-600">
            {t("subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/student/games"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className: "bg-white hover:bg-slate-100",
            })}
          >
            <Gamepad2 className="size-4 shrink-0" aria-hidden />
            {t("games.title")}
          </Link>
          <PondLeaderboardLink />
          {pond.mode === "live" && pond.state?.dolphin && (
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              className="hover:bg-slate-200"
              onClick={() => setChanging(pond.state!.dolphin)}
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
      ) : pond.state.dolphin ? (
        <PondHome
          key={`${pond.state.dolphin.id}:${pond.state.dolphin.species}`}
          pond={pond}
          dolphin={pond.state.dolphin}
          onRank={() => navigate("/student/pond/leaderboard")}
        />
      ) : (
        <PondAdoptionForm pond={pond} />
      )}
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

/* ------------------------------------------------------------- adopt */

/* -------------------------------------------------------------- home */

const GROWTH_WIDTH: Record<PondStage, number> = {
  baby: 42,
  juvenile: 50,
  adult: 60,
  legend: 70,
  ancient: 80,
};

/** Five sizes side by side, so the student sees what the dolphin grows into. */
function GrowthPath({ dolphin }: { dolphin: Dolphin }) {
  const { t } = useTranslation("pond");
  const current = STAGES.findIndex((s) => s.stage === dolphin.stage);
  const { ratio } = stageProgress(dolphin.weightGrams, dolphin.stage);
  return (
    <section
      className="rounded-2xl bg-white p-3 ring-1 ring-slate-100"
      aria-label={t("growthTitle")}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          {t("growthTitle")}
        </h2>
        <p className="text-xs text-slate-500">{t("growthHint")}</p>
      </div>
      <ol className="mt-2 grid grid-cols-5 items-stretch gap-2 max-sm:flex max-sm:snap-x max-sm:overflow-x-auto max-sm:pb-2">
        {STAGES.map((s, i) => {
          const reached = i <= current;
          const isCurrent = i === current;
          const locked = !reached;
          const remaining = Math.max(0, s.fromGrams - dolphin.weightGrams);
          return (
            <li
              key={s.stage}
              className="relative flex min-w-[112px] sm:min-w-0 snap-start flex-col items-center text-center"
            >
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -left-2 top-12 z-10 h-0.5 w-2 max-md:hidden",
                    reached ? "bg-blue-500" : "bg-slate-200",
                  )}
                />
              )}
              <div
                className={cn(
                  "relative flex h-16 w-full items-end justify-center overflow-hidden rounded-lg pb-1",
                  isCurrent
                    ? "bg-gradient-to-b from-blue-50 to-sky-100 ring-2 ring-blue-500"
                    : locked
                      ? "bg-slate-100"
                      : "bg-gradient-to-b from-white to-sky-50 ring-1 ring-sky-100",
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
                  swim={isCurrent}
                  lit={!locked}
                  className="h-auto max-w-full"
                  style={
                    locked
                      ? { filter: "brightness(0)", opacity: 0.18 }
                      : undefined
                  }
                />
                {locked && (
                  <span className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-white text-slate-600 shadow ring-1 ring-slate-200">
                    <Lock className="size-3.5" aria-hidden="true" />
                  </span>
                )}
                {reached && !isCurrent && (
                  <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-emerald-500 text-white shadow">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                )}
                {isCurrent && (
                  <span className="absolute left-2 top-2 rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {t("growthHere")}
                  </span>
                )}
              </div>
              <p
                className={cn(
                  "mt-1 flex min-h-8 items-center gap-1 text-xs font-medium leading-4",
                  locked ? "text-slate-500" : "text-slate-800",
                )}
              >
                {t(`stages.${s.stage}`)}
              </p>
              <p className="text-[11px] text-slate-500">
                {t("fromKg", { kg: s.fromGrams / 1000 })}
              </p>
              {locked && (
                <p className="mt-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {remaining > 0
                    ? t("growthNeed", { kg: formatKg(remaining) })
                    : t("growthReady")}
                </p>
              )}
              {isCurrent && i < STAGES.length - 1 && (
                <div className="mt-1.5 w-4/5">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-blue-700">
                    {Math.round(ratio * 100)}%
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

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
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const actionPending = useRef(false);
  const panels = useRef<HTMLElement>(null);
  const [fx, setFx] = useState<{
    id: number;
    value: string;
    coins: boolean;
  } | null>(null);
  const [foods, setFoods] = useState<FoodDrop[]>([]);
  const pendingMeals = useRef(new Map<number, FoodDrop>());
  const [reservedMeals, setReservedMeals] = useState<
    ReadonlyMap<number, FoodDrop>
  >(new Map());
  const consumeQueue = useRef(Promise.resolve());
  const purchaseKeys = useRef(new Set<string>());
  const [busyPurchases, setBusyPurchases] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const current = useRef({ pond, dolphin });
  useEffect(() => {
    current.current = { pond, dolphin };
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const pending = pendingMeals.current;
    return () => {
      mounted.current = false;
      pending.clear();
    };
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
  // Repeated care actions update one short toast instead of filling the app queue.
  const feedback = {
    id: `pond-feedback:${pond.mode}:${dolphin.id}`,
    duration: 1600,
    description: undefined,
  };
  const gate = state.nextUpgrade ?? nextUpgrade(dolphin.stage);
  const needsUpgrade = Boolean(gate && dolphin.weightGrams >= gate.weightGrams);
  const openUpgrade = () => {
    setTab("upgrade");
    panels.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  };

  const cheer = () => {
    if (cheerTimer.current) window.clearTimeout(cheerTimer.current);
    setHappy(true);
    cheerTimer.current = window.setTimeout(() => setHappy(false), 2400);
  };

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

  // Coins are collected automatically: on entering the pond and whenever the
  // student comes back to this tab (for example after an AI practice session).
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

  const buy = async (item: PondItem, quantity = 1) => {
    if (purchaseKeys.current.has(item.key)) return false;
    purchaseKeys.current.add(item.key);
    setBusyPurchases(new Set(purchaseKeys.current));
    try {
      await pond.buy(item.key, quantity);
      if (!mounted.current) return true;
      if (item.category === "food") {
        toast.success(
          t(quantity > 1 ? "locker.storedBulk" : "locker.stored", {
            item: t(`items.${item.key}`, { defaultValue: item.key }),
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
            {
              item: t(`items.${item.key}`, { defaultValue: item.key }),
              count: quantity,
            },
          ),
          feedback,
        );
      } else {
        try {
          await pond.equip(item.category as WearSlot, item.key);
        } catch {
          toast.warning(
            t("notifications.purchased", {
              item: t(`items.${item.key}`, { defaultValue: item.key }),
            }),
            {
              ...feedback,
              duration: 3000,
              description: t("notifications.equipFailed"),
            },
          );
          return true;
        }
        if (item.category === "skin") setCelebrate((n) => n + 1);
        cheer();
        toast.success(
          t("notifications.purchased", {
            item: t(`items.${item.key}`, { defaultValue: item.key }),
          }),
          {
            ...feedback,
            description: t("notifications.equipped"),
          },
        );
      }
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      purchaseKeys.current.delete(item.key);
      if (mounted.current) setBusyPurchases(new Set(purchaseKeys.current));
    }
  };

  // Reserve locally on drop; only the mouth collision consumes server inventory.
  // Closing/reloading the pond returns uneaten portions, since they were never spent.
  const feed = (item: PondItem) => {
    const stock = current.current.pond.state?.items.find(
      (i) => i.key === item.key,
    );
    const reserved = [...pendingMeals.current.values()].filter(
      (f) => f.itemKey === item.key,
    ).length;
    if (!stock || (stock.quantity ?? 0) <= reserved || stock.growthGrams === 0)
      return;
    if (pendingMeals.current.size >= 24) {
      toast.info(t("feeding.waitForFood"), { ...feedback, duration: 1200 });
      return;
    }
    const drop = { id: ++foodSequence.current, itemKey: item.key };
    pendingMeals.current.set(drop.id, drop);
    setReservedMeals(new Map(pendingMeals.current));
    setFoods((previous) => [...previous, drop]);
    cheer();
  };

  const eat = (id: number) => {
    const meal = pendingMeals.current.get(id);
    if (!meal) return;
    setFoods((previous) => previous.filter((drop) => drop.id !== id));
    cheer();
    // Collisions can happen in the same frame. Keep server meals in eating order,
    // with reservations held until each confirmed inventory snapshot arrives.
    consumeQueue.current = consumeQueue.current.then(async () => {
      if (!mounted.current || !pendingMeals.current.has(id)) return;
      try {
        const next = await current.current.pond.feed(meal.itemKey);
        if (!mounted.current) return;
        if (next.dolphin) remindGrowth(next.dolphin);
        if (
          next.items
            .filter((item) => item.category === "food")
            .every((item) => item.growthGrams === 0)
        )
          pendingMeals.current.clear();
      } catch (error) {
        if (mounted.current) {
          // Reconcile once and return all unspent portions instead of hammering a
          // disconnected server or repeatedly consuming stock changed in another tab.
          pendingMeals.current.clear();
          current.current.pond.retry();
          fail(error);
        }
      } finally {
        pendingMeals.current.delete(id);
        if (mounted.current) {
          setReservedMeals(new Map(pendingMeals.current));
          setFoods((previous) =>
            previous.filter((drop) => pendingMeals.current.has(drop.id)),
          );
        }
      }
    });
  };

  const lockerItems = state.items.map((item) =>
    item.category === "food"
      ? {
          ...item,
          quantity: Math.max(
            0,
            (item.quantity ?? 0) -
              [...reservedMeals.values()].filter((f) => f.itemKey === item.key)
                .length,
          ),
        }
      : item,
  );

  const equip = async (slot: WearSlot, key: string | null) => {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusyKey(key ?? slot);
    try {
      await pond.equip(slot, key);
      toast.success(
        t(key ? "notifications.equippedItem" : "notifications.removedItem", {
          item: key
            ? t(`items.${key}`, { defaultValue: key })
            : t(`categories.${slot}`),
        }),
        feedback,
      );
    } catch (e) {
      fail(e);
    } finally {
      actionPending.current = false;
      setBusyKey(null);
    }
  };

  const shown: PondEquipment =
    tryOn && tryOn.category !== "food" && tryOn.category !== "material"
      ? { ...dolphin.equipment, [tryOn.category]: tryOn.key }
      : dolphin.equipment;
  const mood =
    foods.length > 0 || happy ? "excited" : dolphin.hungry ? "hungry" : "happy";
  const tabs: { id: Tab; label: string }[] = [
    { id: "upgrade", label: t("tabs.upgrade") },
    { id: "shop", label: t("tabs.shop") },
    { id: "wardrobe", label: t("tabs.wardrobe") },
    { id: "collection", label: t("tabs.collection") },
    { id: "earn", label: t("tabs.earn") },
  ];

  return (
    <div className="min-w-0 space-y-3">
      <section
        aria-label={t("pondLabel", { name: dolphin.name })}
        className="min-w-0"
      >
        <div
          data-pond-scene
          className="relative h-[380px] min-w-0 overflow-hidden rounded-2xl ring-1 ring-black/5 sm:h-[clamp(24rem,58vh,34rem)]"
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
          />
          <PondFoodLocker
            dolphin={dolphin}
            items={lockerItems}
            busyKey={null}
            onFeed={(item) => void feed(item)}
            onShop={() => setTab("shop")}
          />

          <div className="absolute bottom-3 right-3 flex flex-col items-end gap-2">
            {tryOn && (
              <span className="rounded-full bg-slate-900/70 px-3 py-1 text-xs font-semibold text-white">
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
                  <span className="pond-pop absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-2xl font-black text-amber-300 [text-shadow:0_2px_0_#92400e]">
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
          <p className="pointer-events-none absolute left-1/2 top-4 hidden -translate-x-1/2 text-[11px] font-medium text-white/85 [text-shadow:0_1px_2px_rgba(15,23,42,.6)] lg:block">
            {t("tapHint")}
          </p>
        </div>
      </section>

      {needsUpgrade && (
        <div
          data-pond-growth-reminder
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950"
        >
          <div className="flex min-w-0 items-start gap-2">
            <Hammer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="text-sm font-semibold">
                {t("notifications.upgradeReady", {
                  name: dolphin.name,
                  kg: formatKg(gate!.weightGrams),
                })}
              </p>
              <p className="mt-0.5 text-xs leading-5">
                {t("notifications.upgradeHint")}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={openUpgrade}
            className="min-h-8 shrink-0 rounded-lg bg-amber-200 px-3 text-xs font-semibold hover:bg-amber-300 disabled:opacity-50"
          >
            {t("tabs.upgrade")}
          </button>
        </div>
      )}

      <section
        ref={panels}
        className="min-w-0 scroll-mt-24 rounded-2xl bg-white p-4 ring-1 ring-slate-100"
      >
        <div
          role="tablist"
          aria-label={t("title")}
          className="mb-3 flex gap-0.5 overflow-x-auto rounded-xl bg-slate-100 p-1"
        >
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors",
                tab === id
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-700",
              )}
            >
              {label}
            </button>
          ))}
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
              busyKeys={busyPurchases}
              onBuy={buy}
              onTryOn={setTryOn}
            />
          )}
          {tab === "wardrobe" && (
            <WardrobePanel
              dolphin={dolphin}
              items={state.items}
              busyKey={busyKey}
              onEquip={equip}
              onOpenShop={() => setTab("shop")}
            />
          )}
          {tab === "collection" && (
            <CollectionPanel state={state} dolphin={dolphin} />
          )}
          {tab === "earn" && (
            <EarnPanel streak={pond.state?.dolphin?.checkInStreak ?? 0} />
          )}
        </div>
      </section>

      <GrowthPath dolphin={dolphin} />

      <PondLedgerCard pond={pond} earned={dolphin.coinsEarnedTotal} />
    </div>
  );
}
