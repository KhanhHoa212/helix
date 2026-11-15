import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CalendarCheck,
  Check,
  ChevronDown,
  Coins,
  Crown,
  Flame,
  Gift,
  GraduationCap,
  Hammer,
  RefreshCw,
  Lock,
  MessageCircle,
  NotebookPen,
  ShoppingBag,
  Star,
  Tag,
  TrendingDown,
  UtensilsCrossed,
  X,
  BookOpen,
  BookOpenCheck,
  ChevronRight,
  Gamepad2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { Modal } from "@/components/ui";
import { PondFeedingGuide } from "./PondFeedingGuide";
import { ItemPreview, PondDolphin, RarityHalo } from "./PondArt";
import {
  CATEGORY_ORDER,
  GRADE,
  MAX_FOOD_STACK,
  POND_RULES,
  RARITY_ORDER,
  SETS,
  STAGE_MILESTONES,
  STAGE_ORDER,
  STREAK_MILESTONES,
  formatKg,
} from "./pondCatalog";
import type {
  PondCategory,
  PondCoinEntry,
  PondDolphin as Dolphin,
  PondItem,
  PondLeaderboard,
  PondLeaderboardEntry,
  PondRarity,
  PondState,
  SingleSlot,
  WearSlot,
} from "./pondTypes";

const WEAR_SLOTS: SingleSlot[] = [
  "skin",
  "hat",
  "glasses",
  "neck",
  "back",
  "effect",
  "background",
];

export const RARITY_STYLE: Record<PondRarity, { ring: string; chip: string }> =
  {
    common: { ring: "ring-slate-200", chip: "bg-slate-100 text-slate-600" },
    rare: { ring: "ring-sky-300", chip: "bg-sky-100 text-sky-700" },
    epic: { ring: "ring-violet-300", chip: "bg-violet-100 text-violet-700" },
    legendary: { ring: "ring-amber-300", chip: "bg-amber-100 text-amber-800" },
    mythic: {
      ring: "ring-rose-400",
      chip: "bg-gradient-to-r from-rose-700 to-amber-800 text-white",
    },
  };

const GRADE_STYLE: Record<PondRarity, string> = {
  common: "bg-slate-500 text-white",
  rare: "bg-gradient-to-br from-sky-700 to-blue-800 text-white",
  epic: "bg-gradient-to-br from-violet-700 to-purple-900 text-white",
  legendary: "bg-gradient-to-br from-amber-700 to-orange-800 text-white",
  mythic: "pond-grade-sss text-white",
};

/** Game-style grade letter: B, A, S, SS or SSS. */
export function GradeBadge({
  rarity,
  large = false,
}: {
  rarity: PondRarity;
  large?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-lg font-black italic leading-none tracking-tight shadow-sm ring-1 ring-white/40",
        large ? "h-10 min-w-10 px-2 text-xl" : "h-6 min-w-6 px-1.5 text-xs",
        GRADE_STYLE[rarity],
      )}
    >
      {GRADE[rarity]}
    </span>
  );
}

function useItemName() {
  const { t } = useTranslation("pond");
  return (key: string) => t(`items.${key}`, { defaultValue: key });
}

/** Hours and minutes until the next Vietnam day, when deals change. */
function useUntilMidnight() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const vn = new Date(now + 7 * 3_600_000);
  const left =
    86_400_000 -
    ((vn.getUTCHours() * 60 + vn.getUTCMinutes()) * 60_000 +
      vn.getUTCSeconds() * 1000);
  return {
    hours: Math.floor(left / 3_600_000),
    minutes: Math.floor((left % 3_600_000) / 60_000),
  };
}

function PriceTag({
  item,
  quantity = 1,
}: {
  item: PondItem;
  quantity?: number;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <Coins className="h-4 w-4" aria-hidden />
      {Number.isSafeInteger(quantity) && quantity > 0
        ? (item.price * quantity).toLocaleString()
        : "—"}
      {item.deal && (
        <span className="ml-0.5 text-xs font-semibold line-through opacity-70">
          {(item.originalPrice * quantity).toLocaleString()}
        </span>
      )}
    </span>
  );
}

function BuyButton({
  item,
  dolphin,
  busy,
  onBuy,
  dark = false,
  quantity = 1,
}: {
  item: PondItem;
  dolphin: Dolphin;
  busy: boolean;
  onBuy: (item: PondItem, quantity?: number) => Promise<boolean>;
  dark?: boolean;
  quantity?: number;
}) {
  const { t } = useTranslation("pond");
  if (item.owned)
    return (
      <span
        className={cn(
          "flex min-h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-medium",
          dark
            ? "bg-white/10 text-emerald-300"
            : "bg-emerald-50 text-emerald-700",
        )}
      >
        <Check className="h-4 w-4" aria-hidden />
        {t("owned")}
      </span>
    );
  if (item.locked)
    return (
      <span
        className={cn(
          "flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-center text-xs font-medium",
          dark ? "bg-white/10 text-white/70" : "bg-slate-100 text-slate-500",
        )}
      >
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("needsStage", {
          stage: t(`stages.${item.requiredStage ?? "adult"}`),
        })}
      </span>
    );
  const affordable =
    Number.isSafeInteger(quantity) &&
    quantity >= 1 &&
    dolphin.coinBalance >= item.price * quantity &&
    !(
      item.category === "food" &&
      (item.quantity ?? 0) + quantity > MAX_FOOD_STACK
    ) &&
    !(item.category === "material" && (item.quantity ?? 0) + quantity > 999);
  return (
    <button
      type="button"
      disabled={!affordable || busy}
      onClick={() => onBuy(item, quantity)}
      aria-label={t(quantity > 1 ? "purchase.buyManyLabel" : "buyLabel", {
        item: t(`items.${item.key}`, { defaultValue: item.key }),
        price: item.price * quantity,
        count: quantity,
      })}
      className={cn(
        "flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500",
        affordable
          ? "bg-orange-500 text-white hover:bg-orange-600"
          : dark
            ? "cursor-not-allowed bg-white/10 text-white/50"
            : "cursor-not-allowed bg-slate-100 text-slate-400",
      )}
    >
      {busy ? t("buying") : <PriceTag item={item} quantity={quantity} />}
    </button>
  );
}

function StackPurchase({
  item,
  dolphin,
  busy,
  onBuy,
}: {
  item: PondItem;
  dolphin: Dolphin;
  busy: boolean;
  onBuy: (item: PondItem, quantity?: number) => Promise<boolean>;
}) {
  const { t } = useTranslation("pond");
  const id = useId();
  const [value, setValue] = useState("1");
  const quantity = Number(value);
  const room = Math.max(
    0,
    (item.category === "food" ? MAX_FOOD_STACK : 999) - (item.quantity ?? 0),
  );
  const valid =
    value.trim() !== "" &&
    Number.isSafeInteger(quantity) &&
    quantity >= 1 &&
    quantity <= room;
  const affordable = valid && quantity * item.price <= dolphin.coinBalance;
  const name = t(`items.${item.key}`, { defaultValue: item.key });
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[11px] font-medium text-slate-600"
      >
        {t("purchase.quantity")}
      </label>
      <div className="flex h-8 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <button
          type="button"
          aria-label={t("purchase.decrease", { item: name })}
          disabled={busy || !valid || quantity <= 1}
          onClick={() => setValue(String(quantity - 1))}
          className="grid w-8 shrink-0 place-items-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={Math.max(1, room)}
          step={1}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={busy || room === 0}
          aria-label={t("purchase.quantityFor", { item: name })}
          aria-invalid={!valid}
          aria-describedby={!affordable ? `${id}-hint` : undefined}
          className="min-w-0 flex-1 border-x border-slate-200 bg-white px-1 text-center text-xs font-semibold tabular-nums text-slate-800 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          aria-label={t("purchase.increase", { item: name })}
          disabled={
            busy ||
            !valid ||
            quantity >= room ||
            (quantity + 1) * item.price > dolphin.coinBalance
          }
          onClick={() => setValue(String(quantity + 1))}
          className="grid w-8 shrink-0 place-items-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
        >
          +
        </button>
      </div>
      {!affordable && (
        <p id={`${id}-hint`} className="text-[11px] leading-4 text-amber-800">
          {t(
            room === 0
              ? item.category === "food"
                ? "errors.foodFull"
                : "errors.materialFull"
              : !valid
                ? "purchase.limit"
                : "errors.notEnoughCoins",
            { max: room },
          )}
        </p>
      )}
      <BuyButton
        item={item}
        dolphin={dolphin}
        busy={busy}
        onBuy={async (selected, count) => {
          const purchased = await onBuy(selected, count);
          if (purchased) setValue("1");
          return purchased;
        }}
        quantity={quantity}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- shop */

export function ShopPanel({
  dolphin,
  items,
  busyKey,
  onBuy,
  onTryOn,
}: {
  dolphin: Dolphin;
  items: PondItem[];
  busyKey: string | null;
  onBuy: (item: PondItem, quantity?: number) => Promise<boolean>;
  onTryOn: (item: PondItem | null) => void;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const until = useUntilMidnight();
  const [category, setCategory] = useState<PondCategory>("food");
  const [grade, setGrade] = useState<PondRarity | "all">("all");
  const [showcase, setShowcase] = useState<PondItem | null>(null);
  const [dealsOpen, setDealsOpen] = useState(false);
  const dealsId = useId();
  const deals = items.filter((i) => i.deal);
  const inCategory = items.filter(
    (i) =>
      i.category === category &&
      (i.originalPrice > 0 || i.category === "food") &&
      (!i.requiredSpecies || i.requiredSpecies === dolphin.species),
  );
  const grades = RARITY_ORDER.filter((r) =>
    inCategory.some((i) => i.rarity === r),
  );
  const shown = inCategory.filter((i) => grade === "all" || i.rarity === grade);

  const hover = (item: PondItem) => ({
    onMouseEnter: () =>
      item.category !== "food" &&
      item.category !== "decor" &&
      item.category !== "material" &&
      onTryOn(item),
    onMouseLeave: () => onTryOn(null),
    onFocus: () =>
      item.category !== "food" &&
      item.category !== "decor" &&
      item.category !== "material" &&
      onTryOn(item),
    onBlur: () => onTryOn(null),
  });

  return (
    <div>
      <div className="mb-3 border-b border-slate-100 pb-2">
        <PondFeedingGuide dolphin={dolphin} />
      </div>
      {deals.length > 0 && (
        <section className="mb-3 overflow-hidden rounded-xl bg-gradient-to-r from-orange-500 to-amber-400 text-white">
          <button
            type="button"
            onClick={() => setDealsOpen((value) => !value)}
            aria-expanded={dealsOpen}
            aria-controls={dealsId}
            className="flex min-h-9 w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Tag className="h-4 w-4" aria-hidden />
              {t("dealsTitle", { percent: POND_RULES.dealPercentOff })}
            </span>
            <span className="flex items-center gap-2 text-xs">
              <span className="hidden sm:inline">
                {t("dealsEnds", { hours: until.hours, minutes: until.minutes })}
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform",
                  dealsOpen && "rotate-180",
                )}
                aria-hidden
              />
            </span>
          </button>
          <div
            id={dealsId}
            aria-hidden={!dealsOpen}
            inert={!dealsOpen}
            className={cn(
              "grid transition-[grid-template-rows] duration-150 motion-reduce:transition-none",
              dealsOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="overflow-hidden">
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2 px-3 pb-3">
                {deals.map((item) => (
                  <li
                    key={item.key}
                    {...hover(item)}
                    className="flex items-center gap-3 rounded-xl bg-white/95 p-2 text-slate-800"
                  >
                    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-orange-50">
                      <ItemPreview
                        item={item}
                        species={dolphin.species}
                        equipment={dolphin.equipment}
                        width={64}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">
                        {itemName(item.key)}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {t(`categories.${item.category}`)}
                      </span>
                    </span>
                    <span className="w-24 shrink-0">
                      <BuyButton
                        item={item}
                        dolphin={dolphin}
                        busy={busyKey !== null}
                        onBuy={onBuy}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      <div
        data-pond-shop-toolbar
        className="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-2 bg-white py-2"
      >
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t("shopFilter")}
        >
          {CATEGORY_ORDER.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCategory(c);
                setGrade("all");
              }}
              aria-pressed={category === c}
              className={cn(
                "min-h-8 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500",
                category === c
                  ? c === "skin"
                    ? "bg-gradient-to-r from-violet-600 to-rose-500 text-white shadow-sm"
                    : "bg-blue-600 text-white shadow-sm"
                  : c === "skin"
                    ? "bg-violet-50 text-violet-700 hover:bg-violet-100"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
            >
              {t(`categories.${c}`)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span
            data-pond-shop-balance
            aria-label={t("coinsLabel", { coins: dolphin.coinBalance })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm font-bold tabular-nums text-amber-800"
          >
            <Coins className="h-4 w-4" aria-hidden />
            {dolphin.coinBalance.toLocaleString()}
            <span className="hidden text-xs font-medium sm:inline">
              {t("shopBalance")}
            </span>
          </span>
          {grades.length > 1 && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t("gradeFilter")}
            >
              <button
                type="button"
                onClick={() => setGrade("all")}
                aria-pressed={grade === "all"}
                className={cn(
                  "h-7 rounded-lg px-2.5 text-xs font-bold",
                  grade === "all"
                    ? "bg-slate-800 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                {t("allGrades")}
              </button>
              {grades.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setGrade(r)}
                  aria-pressed={grade === r}
                  aria-label={t("gradeLabel", { grade: GRADE[r] })}
                  className={cn(
                    "rounded-lg p-0.5 transition",
                    grade === r
                      ? "ring-2 ring-slate-800"
                      : "opacity-80 hover:opacity-100",
                  )}
                >
                  <GradeBadge rarity={r} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {category === "food" && (
        <p
          role="note"
          data-food-forecast-hint
          className="mt-2 text-xs leading-5 text-slate-600"
        >
          {t("locker.estimateHint")}
        </p>
      )}
      <ul
        data-pond-shop-items
        className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-2"
      >
        {shown.map((item) => (
          <li
            key={item.key}
            data-shop-item={item.key}
            {...hover(item)}
            className={cn(
              "group relative flex min-w-0 flex-col rounded-xl bg-white p-2.5 ring-1 transition-colors",
              RARITY_STYLE[item.rarity].ring,
            )}
          >
            {item.deal && (
              <span className="absolute -right-1 -top-1 z-10 rounded-full bg-orange-500 px-2 py-0.5 text-[11px] font-bold text-white">
                -{POND_RULES.dealPercentOff}%
              </span>
            )}
            <RarityHalo rarity={item.rarity}>
              {item.category === "skin" ? (
                <button
                  type="button"
                  onClick={() => setShowcase(item)}
                  aria-label={t("showcaseOpen", { item: itemName(item.key) })}
                  className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
                >
                  <ItemPreview
                    item={item}
                    species={dolphin.species}
                    equipment={dolphin.equipment}
                    width={88}
                  />
                </button>
              ) : (
                <ItemPreview
                  item={item}
                  species={dolphin.species}
                  equipment={dolphin.equipment}
                  width={64}
                />
              )}
            </RarityHalo>
            <div className="mt-2 flex min-h-8 items-start justify-between gap-1.5">
              <p className="min-w-0 text-sm font-semibold leading-4 text-slate-800 [overflow-wrap:anywhere]">
                {itemName(item.key)}
              </p>
              <GradeBadge rarity={item.rarity} />
            </div>
            {item.category === "material" && (
              <p className="mb-1 text-xs text-slate-600">
                {t("upgrade.ownedQuantity", { count: item.quantity ?? 0 })}
              </p>
            )}
            {item.category === "food" && (
              <div className="mb-1 space-y-0.5 text-xs">
                <p className="text-slate-600">
                  {t("locker.count", { count: item.quantity ?? 0 })}
                </p>
                <p
                  data-food-forecast
                  className="text-[11px] leading-4 text-slate-600"
                >
                  {t(
                    item.growthGrams > 0
                      ? "locker.estimate"
                      : "locker.nutritionCap",
                    {
                      kg: formatKg(item.growthGrams),
                    },
                  )}
                </p>
              </div>
            )}
            <div className="mt-auto pt-1">
              {["material", "food"].includes(item.category) ? (
                <StackPurchase
                  item={item}
                  dolphin={dolphin}
                  busy={busyKey !== null}
                  onBuy={onBuy}
                />
              ) : (
                <BuyButton
                  item={item}
                  dolphin={dolphin}
                  busy={busyKey !== null}
                  onBuy={onBuy}
                />
              )}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs leading-5 text-slate-500">
        {category === "food"
          ? t("locker.purchaseHint")
          : category === "skin"
            ? t("skinHint")
            : category === "decor"
              ? t("decorHint")
              : t("tryOnHint")}
      </p>
      {category === "food" && (
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {t("feeding.gateHint")}
        </p>
      )}
      {showcase && (
        <SkinShowcase
          item={items.find((i) => i.key === showcase.key) ?? showcase}
          dolphin={dolphin}
          busy={busyKey !== null}
          onBuy={onBuy}
          onClose={() => setShowcase(null)}
        />
      )}
    </div>
  );
}

const SKIN_STAGE: Record<PondRarity, string> = {
  common: "from-sky-100 to-white",
  rare: "from-sky-900 via-sky-800 to-slate-900",
  epic: "from-violet-950 via-indigo-900 to-slate-950",
  legendary: "from-amber-900 via-orange-950 to-slate-950",
  mythic: "from-rose-950 via-fuchsia-950 to-slate-950",
};

function SkinShowcase({
  item,
  dolphin,
  busy,
  onBuy,
  onClose,
}: {
  item: PondItem;
  dolphin: Dolphin;
  busy: boolean;
  onBuy: (item: PondItem, quantity?: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const close = useRef<HTMLButtonElement>(null);

  return (
    <Modal
      open
      title={itemName(item.key)}
      onClose={onClose}
      size="lg"
      hideHeader
      initialFocusRef={close}
      overlayClassName="bg-slate-950/70 backdrop-blur-sm"
      dialogClassName={cn(
        "bg-gradient-to-br text-white",
        SKIN_STAGE[item.rarity],
      )}
      contentClassName="relative p-4 text-white md:p-5"
    >
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden
      >
        <span className="pond-rays pointer-events-none absolute inset-[-60%] opacity-25" />
      </div>
      <button
        ref={close}
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20"
        aria-label={t("showcaseClose")}
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      <div className="relative flex items-center gap-3 pr-12">
        <GradeBadge rarity={item.rarity} large />
        <p className="text-sm font-bold text-white/70">
          {t(`rarity.${item.rarity}`)}
        </p>
      </div>
      <h3 className="relative mt-2 text-xl font-bold">{itemName(item.key)}</h3>
      <div className="relative my-4 flex justify-center">
        <PondDolphin
          species={dolphin.species}
          equipment={{ ...dolphin.equipment, skin: item.key }}
          width={460}
          swim
          mood="excited"
          className="h-auto max-w-full"
        />
      </div>
      <p className="relative max-w-[60ch] text-sm text-white/80">
        {t(`skinLore.${item.key}`, { defaultValue: "" })}
      </p>
      <div className="relative mt-5 w-full max-w-56">
        <BuyButton
          item={item}
          dolphin={dolphin}
          busy={busy}
          onBuy={onBuy}
          dark
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ wardrobe */

export function WardrobePanel({
  dolphin,
  items,
  busyKey,
  onEquip,
  onOpenShop,
}: {
  dolphin: Dolphin;
  items: PondItem[];
  busyKey: string | null;
  onEquip: (slot: WearSlot, key: string | null) => void;
  onOpenShop: () => void;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const ownedCount = items.filter((i) => i.owned && i.originalPrice > 0).length;

  return (
    <div
      data-pond-wardrobe
      className="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-4"
    >
      {ownedCount === 0 && (
        <div className="flex basis-full flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-50 px-3 py-2.5">
          <p className="text-sm text-blue-900">{t("wardrobeEmpty")}</p>
          <button
            type="button"
            onClick={onOpenShop}
            className="rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {t("openShop")}
          </button>
        </div>
      )}
      {items.some((i) => i.category === "decor" && i.owned) && (
        <section data-wardrobe-group="decor" className="min-w-0 max-w-full">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-700">
              {t("categories.decor")}
            </h3>
            <p className="text-xs font-semibold text-slate-500">
              {t("decorPlaced", {
                placed: dolphin.equipment.decor.length,
              })}
            </p>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {items
              .filter((i) => i.category === "decor" && i.owned)
              .map((item) => {
                const on = dolphin.equipment.decor.includes(item.key);
                return (
                  <button
                    key={item.key}
                    data-wardrobe-item={item.key}
                    type="button"
                    disabled={busyKey !== null || (item.locked && !on)}
                    title={item.locked ? t("change.lockedItem") : undefined}
                    onClick={() => onEquip("decor", item.key)}
                    aria-pressed={on}
                    className={cn(
                      "relative flex min-h-[104px] w-28 shrink-0 flex-col items-center rounded-xl border-2 bg-white p-2 transition-colors disabled:opacity-50",
                      on
                        ? "border-blue-500 bg-blue-50/40"
                        : "border-slate-200 hover:border-blue-300",
                    )}
                  >
                    {item.locked && (
                      <Lock
                        className="absolute left-1 top-1 size-3 text-slate-500"
                        aria-label={t("change.lockedItem")}
                      />
                    )}
                    {on && (
                      <span className="pointer-events-none absolute right-1 top-1 z-10 grid h-4 w-4 place-items-center rounded-full bg-blue-600 text-white">
                        <Check className="h-2.5 w-2.5" aria-hidden />
                      </span>
                    )}
                    <span className="grid h-12 w-full place-items-center overflow-hidden rounded-lg [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full">
                      <ItemPreview
                        item={item}
                        species={dolphin.species}
                        equipment={dolphin.equipment}
                        width={64}
                      />
                    </span>
                    <span className="mt-1 flex min-h-8 w-full items-center justify-center text-center text-xs font-semibold leading-4 text-slate-700 [overflow-wrap:anywhere]">
                      {itemName(item.key)}
                    </span>
                  </button>
                );
              })}
          </div>
        </section>
      )}
      {WEAR_SLOTS.map((slot) => {
        const owned = items.filter((i) => i.category === slot && i.owned);
        const current = dolphin.equipment[slot];
        const optional = slot !== "skin" && slot !== "background";
        if (owned.length === 0) return null;
        return (
          <section
            key={slot}
            data-wardrobe-group={slot}
            className="min-w-0 max-w-full"
          >
            <h3 className="text-sm font-bold text-slate-700">
              {t(`categories.${slot}`)}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {optional && (
                <button
                  type="button"
                  onClick={() => onEquip(slot, null)}
                  disabled={busyKey !== null}
                  aria-pressed={current === null}
                  className={cn(
                    "grid min-h-[104px] w-28 shrink-0 place-items-center rounded-xl border-2 border-dashed p-2 text-xs font-semibold leading-4",
                    current === null
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-slate-200 text-slate-400 hover:border-slate-300",
                  )}
                >
                  {t("nothing")}
                </button>
              )}
              {owned.map((item) => {
                const on = current === item.key;
                return (
                  <button
                    key={item.key}
                    data-wardrobe-item={item.key}
                    type="button"
                    disabled={busyKey !== null || (item.locked && !on)}
                    title={item.locked ? t("change.lockedItem") : undefined}
                    onClick={() =>
                      onEquip(slot, on && optional ? null : item.key)
                    }
                    aria-pressed={on}
                    className={cn(
                      "relative flex min-h-[104px] w-28 shrink-0 flex-col items-center rounded-xl border-2 bg-white p-2 transition-colors disabled:opacity-50",
                      on
                        ? "border-blue-500 bg-blue-50/40"
                        : "border-slate-200 hover:border-blue-300",
                    )}
                  >
                    {item.locked && (
                      <Lock
                        className="absolute left-1 top-1 size-3 text-slate-500"
                        aria-label={t("change.lockedItem")}
                      />
                    )}
                    {on && (
                      <span className="pointer-events-none absolute right-1 top-1 z-10 grid h-4 w-4 place-items-center rounded-full bg-blue-600 text-white">
                        <Check className="h-2.5 w-2.5" aria-hidden />
                      </span>
                    )}
                    <span className="grid h-12 w-full place-items-center overflow-hidden rounded-lg [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full">
                      <ItemPreview
                        item={item}
                        species={dolphin.species}
                        equipment={dolphin.equipment}
                        width={64}
                      />
                    </span>
                    <span className="mt-1 flex min-h-8 w-full items-center justify-center text-center text-xs font-semibold leading-4 text-slate-700 [overflow-wrap:anywhere]">
                      {itemName(item.key)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------- leaderboard */

function gearList(
  entry: PondLeaderboardEntry,
  itemName: (key: string) => string,
) {
  const e = entry.equipment;
  return [
    e.skin !== "ocean" ? e.skin : null,
    e.hat,
    e.glasses,
    e.neck,
    e.back,
    e.effect,
    e.background !== "lagoon" ? e.background : null,
  ]
    .filter((k): k is string => Boolean(k))
    .map(itemName);
}

const PODIUM = [
  {
    place: 2,
    height: "h-20 sm:h-28",
    tone: "from-slate-100 to-slate-200",
    number: "text-slate-600",
    width: 176,
  },
  {
    place: 1,
    height: "h-28 sm:h-36",
    tone: "from-amber-50 to-amber-200",
    number: "text-amber-800",
    width: 220,
  },
  {
    place: 3,
    height: "h-16 sm:h-24",
    tone: "from-orange-50 to-orange-200",
    number: "text-orange-800",
    width: 160,
  },
];

export function LeaderboardPanel({ board }: { board: PondLeaderboard | null }) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const [selected, setSelected] = useState<number | null>(null);
  const rows = useMemo(() => {
    if (!board) return [];
    return board.top.filter((entry) => entry.rank > 3 && entry.rank <= 10);
  }, [board]);

  if (!board)
    return <p className="text-sm text-slate-500">{t("boardLoading")}</p>;
  const byPlace = (place: number) => board.top.find((r) => r.rank === place);

  return (
    <div>
      <section
        className="rounded-2xl border border-slate-100 bg-white px-3 pb-4 pt-6 sm:px-8 sm:pb-6 sm:pt-8"
        aria-label={t("ranking.podium")}
      >
        <div
          data-ranking-podium
          className="mx-auto flex max-w-2xl items-end justify-center gap-2 sm:gap-5"
        >
          {PODIUM.map(({ place, height, tone, number, width }) => {
            const entry = byPlace(place);
            return (
              <div
                key={place}
                data-podium-place={place}
                className="flex min-w-0 flex-1 flex-col items-center"
                aria-label={t("ranking.place", { rank: place })}
              >
                <div className="relative flex h-24 w-full items-end justify-center sm:h-36">
                  {entry ? (
                    <>
                      {place === 1 && (
                        <Crown
                          className="absolute -top-3 left-1/2 size-6 -translate-x-1/2 text-amber-700 sm:size-7"
                          aria-hidden
                        />
                      )}
                      <PondDolphin
                        species={entry.species}
                        equipment={entry.equipment}
                        stage={entry.stage}
                        width={width}
                        swim={place === 1}
                        className="h-auto max-w-full"
                      />
                    </>
                  ) : (
                    <p className="mb-3 text-center text-xs text-slate-500">
                      {t("emptySpot")}
                    </p>
                  )}
                </div>
                <div
                  className={cn(
                    "mt-1 grid w-full place-items-center rounded-t-xl bg-gradient-to-b text-3xl font-bold tabular-nums sm:rounded-t-2xl sm:text-5xl",
                    height,
                    tone,
                    number,
                  )}
                >
                  {place}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mx-auto mt-4 grid max-w-2xl grid-cols-3 gap-2 sm:gap-5">
          {PODIUM.map(({ place }) => {
            const entry = byPlace(place);
            return (
              <div key={place} className="min-w-0 text-center">
                {entry && (
                  <>
                    <p
                      className="truncate text-sm font-semibold text-slate-900 sm:text-base"
                      title={entry.dolphinName}
                    >
                      {entry.dolphinName}
                    </p>
                    <p
                      className={cn(
                        "mt-1 truncate text-xs",
                        entry.isMe
                          ? "font-semibold text-blue-700"
                          : "text-slate-600",
                      )}
                      title={entry.studentName}
                    >
                      {entry.isMe ? t("you") : entry.studentName}
                    </p>
                    <p
                      data-ranking-score
                      className="mt-2 text-sm font-bold tabular-nums text-slate-900 sm:text-lg"
                    >
                      {formatKg(
                        entry.weightGrams + (entry.storedNutritionGrams ?? 0),
                      )}
                      <span className="ml-1 text-xs font-normal text-slate-600">
                        kg
                      </span>
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {rows.length > 0 && (
        <h2 className="mb-2 mt-6 text-sm font-semibold text-slate-800">
          {t("ranking.others")}
        </h2>
      )}
      {rows.length > 0 && (
        <ol
          data-ranking-list
          start={4}
          className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-100"
        >
          {rows.map((entry) => {
            const open = selected === entry.rank;
            const gear = gearList(entry, itemName);
            return (
              <li
                key={`${entry.rank}-${entry.dolphinName}`}
                className={cn(entry.isMe && "bg-blue-50/70")}
              >
                <button
                  type="button"
                  onClick={() => setSelected(open ? null : entry.rank)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-100 sm:gap-4 sm:px-4"
                >
                  <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-slate-500 sm:w-8">
                    {entry.rank}
                  </span>
                  <span className="grid w-12 shrink-0 place-items-center sm:w-20">
                    <PondDolphin
                      species={entry.species}
                      equipment={entry.equipment}
                      stage={entry.stage}
                      width={78}
                      className="h-auto max-w-full"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate font-bold text-slate-800"
                      title={entry.dolphinName}
                    >
                      {entry.dolphinName}
                      {entry.isMe && (
                        <span className="ml-2 rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                          {t("you")}
                        </span>
                      )}
                    </span>
                    <span
                      className="block truncate text-xs text-slate-500"
                      title={entry.studentName}
                    >
                      {[
                        entry.isMe ? null : entry.studentName,
                        t(`species.${entry.species}.name`, {
                          defaultValue: entry.species,
                        }),
                        t(`stages.${entry.stage}`),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
                  <span className="hidden text-right text-xs text-slate-500 sm:block">
                    {t("gearCount", { count: gear.length })}
                  </span>
                  <span className="w-20 shrink-0 text-right sm:w-24">
                    <span className="block text-sm font-semibold tabular-nums text-slate-800 sm:text-base">
                      {formatKg(
                        entry.weightGrams + (entry.storedNutritionGrams ?? 0),
                      )}
                    </span>
                    <span className="block text-[11px] text-slate-500">kg</span>
                  </span>
                </button>
                {open && (
                  <div className="px-4 pb-3 pl-14 text-sm text-slate-600 sm:pl-[8.5rem]">
                    {gear.length > 0
                      ? t("wearing", { list: gear.join(", ") })
                      : t("wearingNothing")}
                    <span className="ml-2 text-slate-500">
                      {t("earnedTotal", { coins: entry.coinsEarnedTotal })}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {board.me && board.me.rank > 10 && (
        <p
          data-ranking-outside
          className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-800"
        >
          {t("ranking.outside", {
            rank: board.me.rank,
            name: board.me.dolphinName,
            kg: formatKg(
              board.me.weightGrams + (board.me.storedNutritionGrams ?? 0),
            ),
          })}
        </p>
      )}
      <p className="mt-3 text-center text-xs text-slate-600">
        {t("boardTotal", { count: board.totalDolphins })}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ earning */

/** The repeating 7-day login week: today's day is highlighted and day 7 is the A-rank skin chest. */
function StreakWeek({ streak }: { streak: number }) {
  const { t } = useTranslation("pond");
  const week = POND_RULES.checkInWeek;
  const today = streak > 0 ? ((streak - 1) % week.length) + 1 : 0;
  return (
    <section
      aria-label={t("earn.streakTitle")}
      className="mt-4 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50 to-yellow-50 p-4 ring-1 ring-amber-100"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 font-black text-slate-900">
          <Flame className="h-5 w-5 text-orange-500" aria-hidden />
          {t("earn.streakTitle")}
        </h3>
        <p className="text-xs font-semibold text-amber-800">
          {streak > 0
            ? t("earn.streakNow", { count: streak, day: today })
            : t("earn.streakStart")}
        </p>
      </div>
      <ol className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-2">
        {week.map((coins, i) => {
          const day = i + 1;
          const done = day < today;
          const isToday = day === today;
          const chest = day === week.length;
          return (
            <li
              key={day}
              className={cn(
                "flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center ring-1 transition",
                chest
                  ? "bg-gradient-to-b from-violet-100 to-white ring-violet-200"
                  : "bg-white ring-amber-100",
                done && "opacity-60",
                isToday && "scale-105 shadow-md ring-2 ring-orange-400",
              )}
            >
              <span className="text-[10px] font-bold uppercase text-slate-400">
                {t("earn.streakDayShort", { day })}
              </span>
              {chest ? (
                <Gift className="h-6 w-6 text-violet-600" aria-hidden />
              ) : done ? (
                <Check className="h-6 w-6 text-emerald-500" aria-hidden />
              ) : (
                <Coins className="h-6 w-6 text-amber-500" aria-hidden />
              )}
              <span className="text-xs font-black text-slate-800">
                +{coins}
              </span>
              {chest && (
                <span className="rounded-full bg-violet-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                  {t("earn.chestBadge")}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs text-slate-600">{t("earn.streakNote")}</p>
    </section>
  );
}

export function EarnPanel({ streak = 0 }: { streak?: number }) {
  const { t } = useTranslation("pond");
  const r = POND_RULES;
  const rules: {
    icon: typeof Coins;
    title: string;
    coins: string;
    body: string;
    to?: string;
    cta?: string;
  }[] = [
    {
      icon: CalendarCheck,
      title: t("earn.checkin"),
      coins: `${r.checkInWeek[0]}–${r.checkInWeek[6]} + A`,
      body: t("earn.checkinBody", {
        first: r.checkInWeek[0],
        last: r.checkInWeek[6],
        fallback: r.weeklyChestFallbackCoins,
      }),
    },
    {
      icon: MessageCircle,
      title: t("earn.practice"),
      coins: `${r.practiceCompletion + r.practiceMinimumTurns * r.practicePerTurn}+`,
      body: t("earn.practiceBody", {
        base: r.practiceCompletion,
        perTurn: r.practicePerTurn,
        minimum: r.practiceMinimumTurns,
      }),
      to: "/student/ai",
      cta: t("earn.practiceCta"),
    },
    {
      icon: BookOpenCheck,
      title: t("earn.vocab"),
      coins: t("earn.vocabCoins", { perMinute: 2, perTest: 50 }),
      body: t("earn.vocabBody", {
        perMinute: 2,
        minutes: 30,
        studyMax: 60,
        perCorrect: 3,
        max: 50,
      }),
      to: "/student/vocab",
      cta: t("earn.vocabCta"),
    },
    {
      icon: Gamepad2,
      title: t("earn.arcade"),
      coins: t("earn.arcadeCoins"),
      body: t("earn.arcadeBody"),
      to: "/student/ai/dictation",
      cta: t("earn.arcadeCta"),
    },
  ];
  const balance = [
    {
      icon: TrendingDown,
      body: t("earn.burn", {
        unfed: r.unfedDayPercent,
        absent: r.absentDayPercent,
      }),
    },
    {
      icon: UtensilsCrossed,
      body: t("earn.efficiency", { kg: r.halfEfficiencyGrams / 1000 }),
    },
    { icon: Lock, body: t("earn.locks") },
    { icon: Tag, body: t("earn.deals", { percent: r.dealPercentOff }) },
  ];
  return (
    <div>
      <p className="max-w-[68ch] text-sm text-slate-600">{t("earn.intro")}</p>
      <StreakWeek streak={streak} />
      <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rules.map(({ icon: Icon, title, coins, body, to, cta }) => {
          const content = (
            <>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-blue-600 shadow-sm">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">{title}</span>
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                    <Coins className="h-3.5 w-3.5" aria-hidden />
                    {coins}
                  </span>
                </span>
                <span className="mt-1 block text-sm text-slate-600">
                  {body}
                </span>
                {cta && (
                  <span className="mt-3 inline-flex items-center gap-1 self-start rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition group-hover:bg-blue-500">
                    {cta}
                    <ChevronRight
                      className="h-3.5 w-3.5 transition group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </span>
                )}
              </span>
            </>
          );
          return (
            <li key={title}>
              {to ? (
                <Link
                  to={to}
                  className="group flex h-full gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-transparent transition hover:-translate-y-0.5 hover:bg-white hover:shadow-md hover:ring-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex h-full gap-3 rounded-2xl bg-slate-50 p-4">
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <h3 className="mt-6 text-base font-black text-slate-900">
        {t("earn.balanceTitle")}
      </h3>
      <p className="mt-1 max-w-[68ch] text-sm text-slate-600">
        {t("earn.balanceIntro")}
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {balance.map(({ icon: Icon, body }) => (
          <li
            key={body}
            className="flex gap-3 rounded-xl bg-blue-50/60 p-3 text-sm text-slate-700"
          >
            <Icon
              className="mt-0.5 h-4 w-4 shrink-0 text-blue-600"
              aria-hidden
            />
            {body}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------- ledger */

const SOURCE_ICON: Record<string, typeof Coins> = {
  checkin: Flame,
  set: Crown,
  milestone: Star,
  attendance: GraduationCap,
  submission: NotebookPen,
  score: Star,
  practice: MessageCircle,
  purchase: ShoppingBag,
  feed: UtensilsCrossed,
  upgrade: Hammer,
  change: RefreshCw,
  "checkin-chest": Gift,
  "vocab-test": BookOpenCheck,
  "vocab-study": BookOpen,
};

export function CoinLedger({
  entries,
  limit = 12,
  compact = false,
  columns = false,
}: {
  entries: PondCoinEntry[];
  limit?: number;
  compact?: boolean;
  columns?: boolean;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  if (entries.length === 0)
    return <p className="text-sm text-slate-500">{t("ledgerEmpty")}</p>;
  return (
    <ul
      className={
        compact
          ? "grid gap-1 md:grid-cols-3"
          : columns
            ? "grid gap-x-4 gap-y-1 md:grid-cols-2"
            : "space-y-1.5"
      }
    >
      {entries.slice(0, limit).map((e, i) => {
        const Icon = SOURCE_ICON[e.sourceType] ?? Coins;
        let detail =
          e.sourceType === "purchase" || e.sourceType === "feed"
            ? itemName(e.detail ?? "")
            : e.sourceType === "set"
              ? t(`sets.${e.detail ?? ""}`, { defaultValue: e.detail ?? "" })
              : e.sourceType === "checkin"
                ? t("streakDay", { count: Number(e.detail ?? 1) })
                : e.sourceType === "checkin-chest"
                  ? e.detail === "coins"
                    ? t("chestCoins")
                    : t("chestSkin", { item: itemName(e.detail ?? "") })
                  : e.sourceType.startsWith("vocab")
                    ? t("vocabDetail", {
                        list: (e.detail ?? "").split(".")[0],
                        lesson: (e.detail ?? "").split(".")[1],
                      })
                    : e.detail;
        if (e.sourceType === "upgrade") {
          detail = t("upgrade.ledgerResult");
          try {
            const outcome = JSON.parse(e.detail ?? "null") as {
              success?: boolean;
              Success?: boolean;
              toLevel?: number;
              ToLevel?: number;
            } | null;
            const success = outcome?.success ?? outcome?.Success;
            const level = outcome?.toLevel ?? outcome?.ToLevel;
            if (typeof success === "boolean" && typeof level === "number")
              detail = t(
                success ? "upgrade.historySuccess" : "upgrade.historyFailure",
                { level: level - 1 },
              );
          } catch {
            /* Older entries can still display the generic upgrade label. */
          }
        }
        if (e.sourceType === "change") {
          detail = t("change.history");
          try {
            const receipt = JSON.parse(e.detail ?? "null") as {
              Species?: string;
            } | null;
            if (receipt?.Species)
              detail = t(`species.${receipt.Species}.name`, {
                defaultValue: receipt.Species,
              });
          } catch {
            /* Older history still has a readable label. */
          }
        }
        return (
          <li
            key={`${e.createdAt}-${i}`}
            className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50"
          >
            <span
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                e.amount >= 0
                  ? "bg-amber-100 text-amber-700"
                  : "bg-slate-100 text-slate-500",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-800">
                {t(`sources.${e.sourceType}`, { defaultValue: e.sourceType })}
              </span>
              {detail && (
                <span className="block truncate text-xs text-slate-500">
                  {detail}
                </span>
              )}
            </span>
            <span
              className={cn(
                "text-sm font-black tabular-nums",
                e.amount >= 0 ? "text-amber-600" : "text-slate-500",
              )}
            >
              {e.amount === 0 ? "—" : e.amount > 0 ? `+${e.amount}` : e.amount}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------- collection */

export function CollectionPanel({
  state,
  dolphin,
}: {
  state: PondState;
  dolphin: Dolphin;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const collectable = state.items.filter(
    (i) =>
      i.category !== "food" &&
      i.category !== "material" &&
      i.originalPrice > 0 &&
      (!i.requiredSpecies || i.requiredSpecies === dolphin.species),
  );
  const owned = new Set(state.items.filter((i) => i.owned).map((i) => i.key));
  const ownedCount = collectable.filter((i) => owned.has(i.key)).length;
  const claimed = new Set(state.claimedRewards);
  const byKey = new Map(state.items.map((i) => [i.key, i]));
  const stageIndex = STAGE_ORDER.indexOf(dolphin.stage);

  const status = (key: string, done: boolean) =>
    claimed.has(key) ? "claimed" : done ? "ready" : "locked";

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 p-4 text-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">{t("collection.title")}</h3>
          <p className="text-sm font-bold">
            {t("collection.progress", {
              owned: ownedCount,
              total: collectable.length,
            })}
          </p>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/25">
          <div
            className="h-full rounded-full bg-white"
            style={{
              width: `${collectable.length ? Math.round((ownedCount / collectable.length) * 100) : 0}%`,
            }}
          />
        </div>
        <p className="mt-2 text-sm text-white/85">{t("collection.intro")}</p>
      </section>

      <section>
        <h3 className="text-base font-black text-slate-900">
          {t("collection.setsTitle")}
        </h3>
        <ul className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2">
          {SETS.map((set) => {
            const have = set.items.filter((k) => owned.has(k)).length;
            const state = status(`set:${set.key}`, have === set.items.length);
            return (
              <li
                key={set.key}
                className={cn(
                  "rounded-2xl p-3 ring-1",
                  state === "claimed"
                    ? "bg-emerald-50 ring-emerald-200"
                    : state === "ready"
                      ? "bg-amber-50 ring-amber-300"
                      : "bg-white ring-slate-200",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-black text-slate-800">
                      {t(`sets.${set.key}`, { defaultValue: set.key })}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t("collection.setCount", {
                        have,
                        total: set.items.length,
                      })}
                    </p>
                  </div>
                  <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                    <Coins className="h-3.5 w-3.5" aria-hidden />+{set.reward}
                  </span>
                </div>
                <div className="mt-2 flex gap-2">
                  {set.items.map((key) => {
                    const item = byKey.get(key);
                    const has = owned.has(key);
                    return (
                      <div
                        key={key}
                        className={cn(
                          "relative grid h-12 flex-1 place-items-center overflow-hidden rounded-lg bg-slate-50",
                          !has && "opacity-45 grayscale",
                        )}
                        title={itemName(key)}
                      >
                        {item && (
                          <ItemPreview
                            item={item}
                            species={dolphin.species}
                            equipment={dolphin.equipment}
                            width={64}
                          />
                        )}
                        {!has && (
                          <Lock
                            className="absolute right-1 top-1 h-3.5 w-3.5 text-slate-500"
                            aria-hidden
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <p
                  className={cn(
                    "mt-2 text-xs font-semibold",
                    state === "claimed"
                      ? "text-emerald-700"
                      : state === "ready"
                        ? "text-amber-800"
                        : "text-slate-500",
                  )}
                >
                  {t(`collection.${state}`)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h3 className="text-base font-black text-slate-900">
          {t("collection.milestonesTitle")}
        </h3>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {STAGE_MILESTONES.map((m) => {
            const state = status(
              `milestone:stage:${m.stage}`,
              STAGE_ORDER.indexOf(m.stage) <= stageIndex,
            );
            return (
              <li
                key={m.stage}
                className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2"
              >
                <Crown
                  className={cn(
                    "h-5 w-5",
                    state === "locked" ? "text-slate-300" : "text-amber-500",
                  )}
                  aria-hidden
                />
                <span className="flex-1 text-sm font-semibold text-slate-700">
                  {t("collection.reachStage", {
                    stage: t(`stages.${m.stage}`),
                  })}
                </span>
                <span className="text-xs font-bold text-amber-700">
                  +{m.reward}
                </span>
                <span className="w-20 text-right text-xs font-semibold text-slate-500">
                  {t(`collection.${state}Short`)}
                </span>
              </li>
            );
          })}
          {STREAK_MILESTONES.map((m) => {
            const state = status(
              `milestone:streak:${m.days}`,
              dolphin.checkInStreak >= m.days,
            );
            return (
              <li
                key={m.days}
                className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2"
              >
                <Flame
                  className={cn(
                    "h-5 w-5",
                    state === "locked" ? "text-slate-300" : "text-orange-500",
                  )}
                  aria-hidden
                />
                <span className="flex-1 text-sm font-semibold text-slate-700">
                  {t("collection.streak", { count: m.days })}
                </span>
                <span className="text-xs font-bold text-amber-700">
                  +{m.reward}
                </span>
                <span className="w-20 text-right text-xs font-semibold text-slate-500">
                  {t(`collection.${state}Short`)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
