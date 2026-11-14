import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Coins, Hammer, Lock, Sparkles } from "lucide-react";
import { DolphinLoader } from "@/components/common/DolphinMascot";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";
import { POND_ART_CSS, PondDolphin } from "./PondArt";
import { POND_TANK_CSS, PondTank, type FoodDrop } from "./PondTank";
import {
  CollectionPanel,
  EarnPanel,
  LeaderboardPanel,
  ShopPanel,
  WardrobePanel,
} from "./PondPanels";
import {
  DEFAULT_EQUIPMENT,
  SPECIES,
  speciesProfile,
  STAGES,
  formatKg,
  stageProgress,
  nextUpgrade,
} from "./pondCatalog";
import { nutritionWeight } from "./pondFeeding";
import type {
  PondDolphin as Dolphin,
  PondEquipment,
  PondItem,
  WearSlot,
  PondStage,
} from "./pondTypes";
import { PondUpgradePanel } from "./PondUpgradePanel";
import { PondFeedingGuide } from "./PondFeedingGuide";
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

/** Eases a number toward its new value so coin and weight changes are visible. */
function useTween(target: number, duration = 700) {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const begun = Date.now();
    let timer = 0;
    const tick = () => {
      const p = Math.min((Date.now() - begun) / duration, 1);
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

type Tab =
  | "upgrade"
  | "shop"
  | "wardrobe"
  | "collection"
  | "leaderboard"
  | "earn";

export default function PondPage() {
  const { t } = useTranslation("pond");
  const pond = usePond();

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
        {pond.mode === "preview" && (
          <p
            role="status"
            className="max-w-md rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 ring-1 ring-amber-200 lg:max-w-xs"
          >
            <strong className="font-bold">{t("previewBadge")}</strong>{" "}
            {t("previewNote")}
          </p>
        )}
      </header>

      {pond.mode === "loading" || !pond.state ? (
        <div className="grid min-h-[50vh] place-items-center">
          <DolphinLoader label={t("loading")} />
        </div>
      ) : pond.state.dolphin ? (
        <PondHome pond={pond} dolphin={pond.state.dolphin} />
      ) : (
        <AdoptView pond={pond} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------- adopt */

function AdoptView({ pond }: { pond: PondController }) {
  const { t } = useTranslation("pond");
  const [species, setSpecies] = useState<string>(SPECIES[0]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return setError(t("nameRequired"));
    setSaving(true);
    setError(null);
    try {
      await pond.adopt(species, trimmed);
      window.requestAnimationFrame(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
    } catch (e) {
      setError(
        t(`errors.${e instanceof PondActionError ? e.reason : "generic"}`),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      data-pond-adoption
      className="min-w-0 space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5"
    >
      <section className="min-w-0">
        <h2 className="text-lg font-semibold text-slate-900">
          {t("adoptTitle")}
        </h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          {t("adoptBody")}
        </p>
        <div
          role="radiogroup"
          aria-label={t("adoptTitle")}
          className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {SPECIES.map((s) => {
            const on = species === s;
            return (
              <label
                key={s}
                className={cn(
                  "relative flex min-w-0 cursor-pointer flex-col items-center rounded-xl border p-3 text-center transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-500",
                  on
                    ? "border-blue-500 bg-blue-50"
                    : "border-transparent bg-slate-50 hover:border-slate-300",
                )}
              >
                <input
                  type="radio"
                  name="dolphin-species"
                  value={s}
                  checked={on}
                  onChange={() => setSpecies(s)}
                  className="sr-only"
                />
                <div className="grid h-16 w-full place-items-center">
                  <PondDolphin
                    species={s}
                    equipment={DEFAULT_EQUIPMENT}
                    stage="juvenile"
                    width={112}
                    swim={on}
                    className="h-auto max-w-full"
                  />
                </div>
                <span className="mt-1 text-sm font-semibold leading-5 text-slate-800">
                  {t(`species.${s}.name`)}
                </span>
                <span className="mt-0.5 text-xs font-medium leading-4 text-sky-700">
                  {t(`feeding.styles.${speciesProfile(s).growthStyle}.name`)}
                </span>
                <span className="mt-1 hidden text-xs leading-4 text-slate-500 sm:block">
                  {t(`species.${s}.fact`)}
                </span>
              </label>
            );
          })}
        </div>
      </section>
      <section className="border-t border-slate-100 pt-3">
        <PondFeedingGuide species={species} />
        <p className="mt-1 text-xs leading-4 text-slate-500 sm:hidden">
          {t(`species.${species}.fact`, { defaultValue: species })}
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block min-w-0 flex-1 sm:max-w-md">
            <span className="text-xs font-medium text-slate-700">
              {t("nameLabel")}
            </span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 20))}
              maxLength={20}
              placeholder={t("namePlaceholder")}
              className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 md:h-10 md:text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="h-11 rounded-lg bg-orange-500 px-5 text-sm font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-60 md:h-10"
          >
            {saving ? t("adopting") : t("adopt")}
          </button>
        </div>
        {error && (
          <p className="mt-2 text-sm font-medium text-red-600">{error}</p>
        )}
      </section>
    </form>
  );
}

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
}: {
  pond: PondController;
  dolphin: Dolphin;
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
  const [food, setFood] = useState<FoodDrop | null>(null);
  const [celebrate, setCelebrate] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [happy, setHappy] = useState(false);
  const cheerTimer = useRef<number | null>(null);
  const foodSequence = useRef(0);
  const pendingGrowth = useRef(new Map<number, number>());
  useEffect(
    () => () => {
      if (cheerTimer.current) window.clearTimeout(cheerTimer.current);
    },
    [],
  );

  const coins = useTween(dolphin.coinBalance);
  const autoClaimed = useRef(false);
  // Repeated care actions update one short toast instead of filling the app queue.
  const feedback = {
    id: `pond-feedback:${pond.mode}:${dolphin.id}`,
    duration: 1600,
    description: undefined,
  };
  const gate = state.nextUpgrade ?? nextUpgrade(dolphin.stage);
  const needsUpgrade = Boolean(gate && dolphin.weightGrams >= gate.weightGrams);
  const needsDigest = Boolean(
    gate && !needsUpgrade && nutritionWeight(dolphin) >= gate.weightGrams,
  );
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
    } else if (
      nutritionWeight(next) >= cap.weightGrams &&
      nutritionWeight(dolphin) < cap.weightGrams
    ) {
      toast.info(t("notifications.digestReady"), {
        ...feedback,
        duration: 2800,
        description: t("notifications.digestHint"),
      });
      return true;
    }
    return false;
  };

  const claim = async (auto = false) => {
    setClaiming(true);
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
    } finally {
      setClaiming(false);
    }
  };

  // Coming back to the pond collects today's check-in and any new study rewards.
  useEffect(() => {
    if (autoClaimed.current || pond.mode !== "live") return;
    autoClaimed.current = true;
    void claim(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pond.mode]);

  const buy = async (item: PondItem, quantity = 1) => {
    if (actionPending.current) return false;
    actionPending.current = true;
    setBusyKey(item.key);
    try {
      await pond.buy(item.key, quantity);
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
        const canWear =
          item.category !== "decor" ||
          dolphin.equipment.decor.length < state.decorSlots;
        if (canWear) {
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
        }
        if (item.category === "skin") setCelebrate((n) => n + 1);
        cheer();
        toast.success(
          t("notifications.purchased", {
            item: t(`items.${item.key}`, { defaultValue: item.key }),
          }),
          {
            ...feedback,
            description: t(
              canWear ? "notifications.equipped" : "notifications.stored",
            ),
          },
        );
      }
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      actionPending.current = false;
      setBusyKey(null);
    }
  };

  const feed = async (item: PondItem) => {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusyKey(`feed:${item.key}`);
    try {
      const next = (await pond.feed(item.key)).dolphin;
      if (!next) throw new PondActionError("generic");
      const nutrition = Math.max(
        0,
        nutritionWeight(next) - nutritionWeight(dolphin),
      );
      const growth = Math.max(0, next.weightGrams - dolphin.weightGrams);
      const id = ++foodSequence.current;
      pendingGrowth.current.set(id, nutrition);
      setFood({ id, itemKey: item.key });
      cheer();
      if (!remindGrowth(next))
        toast.success(t("fed", { kg: formatKg(nutrition) }), {
          ...feedback,
          description:
            growth > 0
              ? t("notifications.weightGain", { kg: formatKg(growth) })
              : t("notifications.nutritionStored"),
        });
    } catch (e) {
      fail(e);
    } finally {
      actionPending.current = false;
      setBusyKey(null);
    }
  };

  const eat = (id: number) => {
    const grams = pendingGrowth.current.get(id) ?? 0;
    pendingGrowth.current.delete(id);
    setFood((current) => (current?.id === id ? null : current));
    setFx({
      id,
      value: t("feeding.nutritionGain", { kg: formatKg(grams) }),
      coins: false,
    });
    cheer();
  };

  const digest = async () => {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusyKey("digest");
    try {
      const next = (await pond.digest()).dolphin;
      if (!next) throw new PondActionError("generic");
      if (!remindGrowth(next))
        toast.success(
          t("notifications.weightGain", {
            kg: formatKg(Math.max(0, next.weightGrams - dolphin.weightGrams)),
          }),
          feedback,
        );
      cheer();
    } catch (e) {
      fail(e);
    } finally {
      actionPending.current = false;
      setBusyKey(null);
    }
  };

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
  const mood = food || happy ? "excited" : dolphin.hungry ? "hungry" : "happy";
  const tabs: { id: Tab; label: string }[] = [
    { id: "upgrade", label: t("tabs.upgrade") },
    { id: "shop", label: t("tabs.shop") },
    { id: "wardrobe", label: t("tabs.wardrobe") },
    { id: "collection", label: t("tabs.collection") },
    { id: "leaderboard", label: t("tabs.leaderboard") },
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
            food={food}
            celebrate={celebrate}
            onEat={eat}
            onInteract={cheer}
          />

          <PondStatsHud
            dolphin={dolphin}
            busy={busyKey !== null}
            onDigest={() => void digest()}
            onLevel={openUpgrade}
          />
          <PondWalletHud
            dolphin={dolphin}
            coins={coins}
            rank={state.rank}
            total={state.totalDolphins}
            onRank={() => setTab("leaderboard")}
          />
          <PondFoodLocker
            dolphin={dolphin}
            items={state.items}
            busyKey={busyKey}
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
              <button
                type="button"
                onClick={() => void claim()}
                disabled={claiming}
                className="flex h-10 items-center gap-2 rounded-xl bg-orange-500 px-3 text-sm font-semibold text-white transition-colors hover:bg-orange-600 disabled:opacity-70"
              >
                <Coins className="h-5 w-5" aria-hidden />
                {claiming ? t("claiming") : t("claim")}
              </button>
            </div>
            {pond.mode === "preview" && (
              <button
                type="button"
                onClick={pond.grantPreviewCoins}
                className="flex items-center gap-1.5 rounded-xl bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                {t("previewCoins")}
              </button>
            )}
          </div>
          <p className="pointer-events-none absolute left-1/2 top-4 hidden -translate-x-1/2 text-[11px] font-medium text-white/85 [text-shadow:0_1px_2px_rgba(15,23,42,.6)] lg:block">
            {t("tapHint")}
          </p>
        </div>
      </section>

      {(needsUpgrade || needsDigest) && (
        <div
          data-pond-growth-reminder
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-950"
        >
          <div className="flex min-w-0 items-start gap-2">
            <Hammer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="text-sm font-semibold">
                {needsUpgrade
                  ? t("notifications.upgradeReady", {
                      name: dolphin.name,
                      kg: formatKg(gate!.weightGrams),
                    })
                  : t("notifications.digestReady")}
              </p>
              <p className="mt-0.5 text-xs leading-5">
                {t(
                  needsUpgrade
                    ? "notifications.upgradeHint"
                    : "notifications.digestHint",
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={needsUpgrade ? openUpgrade : () => void digest()}
            className="min-h-8 shrink-0 rounded-lg bg-amber-200 px-3 text-xs font-semibold hover:bg-amber-300 disabled:opacity-50"
          >
            {t(needsUpgrade ? "tabs.upgrade" : "feeding.digest")}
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
              decorSlots={state.decorSlots}
              busyKey={busyKey}
              onBuy={buy}
              onTryOn={setTryOn}
            />
          )}
          {tab === "wardrobe" && (
            <WardrobePanel
              dolphin={dolphin}
              items={state.items}
              decorSlots={state.decorSlots}
              busyKey={busyKey}
              onEquip={equip}
              onOpenShop={() => setTab("shop")}
            />
          )}
          {tab === "collection" && (
            <CollectionPanel state={state} dolphin={dolphin} />
          )}
          {tab === "leaderboard" && (
            <LeaderboardPanel
              board={pond.leaderboard}
              preview={pond.mode === "preview"}
            />
          )}
          {tab === "earn" && <EarnPanel />}
        </div>
      </section>

      <GrowthPath dolphin={dolphin} />

      <PondLedgerCard pond={pond} earned={dolphin.coinsEarnedTotal} />
    </div>
  );
}
