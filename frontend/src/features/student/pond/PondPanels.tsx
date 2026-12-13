import { memo, useId, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Crown,
  Fish,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  Glasses,
  GraduationCap,
  Hammer,
  HelpCircle,
  Image,
  Lock,
  MessageCircle,
  NotebookPen,
  Palette,
  RefreshCw,
  Ribbon,
  Rocket,
  ShoppingBag,
  Star,
  Trees,
  TrendingDown,
  UtensilsCrossed,
  Wind,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { Modal } from "@/components/ui";
import { StreakFlame } from "@/features/student/components/StreakFlame";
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

const CATEGORY_ICON: Record<PondCategory, typeof Fish> = {
  food: Fish,
  material: Gem,
  skin: Palette,
  hat: Crown,
  glasses: Glasses,
  neck: Ribbon,
  back: Rocket,
  effect: Wind,
  decor: Trees,
  background: Image,
};

export const RARITY_STYLE: Record<PondRarity, { ring: string; chip: string }> =
  {
    common: { ring: "border-line", chip: "bg-surface-muted text-ink-muted" },
    rare: { ring: "border-sky-500/40", chip: "bg-sky-500/15 text-sky-700" },
    epic: {
      ring: "border-cyan-500/45",
      chip: "bg-cyan-500/15 text-cyan-700",
    },
    legendary: {
      ring: "border-amber-500/50",
      chip: "bg-amber-500/15 text-amber-700",
    },
    mythic: {
      ring: "border-rose-500/50",
      chip: "bg-gradient-to-r from-rose-700 to-amber-700 text-white",
    },
  };

const GRADE_STYLE: Record<PondRarity, string> = {
  common: "bg-slate-600 text-white",
  rare: "bg-sky-700 text-white",
  epic: "bg-cyan-700 text-white",
  legendary: "bg-amber-600 text-white",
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
        "inline-grid shrink-0 place-items-center rounded-md font-black italic leading-none tracking-tight",
        large ? "h-9 min-w-9 px-2 text-lg" : "h-5 min-w-5 px-1 text-[10px]",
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

function PriceTag({
  item,
  quantity = 1,
}: {
  item: PondItem;
  quantity?: number;
}) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <Coins className="size-3.5" aria-hidden />
      {Number.isSafeInteger(quantity) && quantity > 0
        ? (item.price * quantity).toLocaleString()
        : "—"}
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
          "flex h-9 items-center justify-center gap-1 rounded-xl text-xs font-bold",
          dark
            ? "bg-white/10 text-emerald-300"
            : "bg-emerald-500/10 text-emerald-700",
        )}
      >
        <Check className="size-3.5" aria-hidden />
        {t("owned")}
      </span>
    );
  if (item.locked)
    return (
      <span
        className={cn(
          "flex h-9 items-center justify-center gap-1 rounded-xl px-2 text-center text-[11px] font-semibold",
          dark
            ? "bg-white/10 text-white/70"
            : "bg-surface-muted text-ink-muted",
        )}
      >
        <Lock className="size-3 shrink-0" aria-hidden />
        <span className="truncate">
          {t(`stages.${item.requiredStage ?? "adult"}`)}
        </span>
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
      aria-busy={busy}
      onClick={() => onBuy(item, quantity)}
      aria-label={t(quantity > 1 ? "purchase.buyManyLabel" : "buyLabel", {
        item: t(`items.${item.key}`, { defaultValue: item.key }),
        price: item.price * quantity,
        count: quantity,
      })}
      className={cn(
        "flex h-9 w-full cursor-pointer items-center justify-center gap-1 rounded-xl text-xs font-bold transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500",
        affordable
          ? "bg-orange-500 text-white hover:bg-orange-600"
          : dark
            ? "cursor-not-allowed bg-white/10 text-white/45"
            : "cursor-not-allowed bg-surface-muted text-ink-subtle",
      )}
    >
      {busy ? t("buying") : <PriceTag item={item} quantity={quantity} />}
    </button>
  );
}

/** Compact kid-friendly quantity stepper + 1-tap buy button (no extra text labels). */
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
      <div className="flex h-8 overflow-hidden rounded-xl border border-line bg-surface">
        <button
          type="button"
          aria-label={t("purchase.decrease", { item: name })}
          disabled={busy || !valid || quantity <= 1}
          onClick={() => setValue(String(quantity - 1))}
          className="grid w-8 shrink-0 cursor-pointer place-items-center text-sm font-bold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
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
          className="min-w-0 flex-1 border-x border-line bg-transparent px-1 text-center text-xs font-bold tabular-nums text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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
          className="grid w-8 shrink-0 cursor-pointer place-items-center text-sm font-bold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
        >
          +
        </button>
      </div>
      {!affordable && room === 0 ? (
        <p className="m-0 text-center text-[10px] font-semibold text-amber-700">
          {t(
            item.category === "food"
              ? "errors.foodFullShort"
              : "errors.materialFullShort",
          )}
        </p>
      ) : null}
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
  busyKeys,
  onBuy,
  onTryOn,
}: {
  dolphin: Dolphin;
  items: PondItem[];
  busyKeys: ReadonlySet<string>;
  onBuy: (item: PondItem, quantity?: number) => Promise<boolean>;
  onTryOn: (item: PondItem | null) => void;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const [category, setCategory] = useState<PondCategory>("food");
  const [grade, setGrade] = useState<PondRarity | "all">("all");
  const [showcase, setShowcase] = useState<PondItem | null>(null);
  const [tipOpen, setTipOpen] = useState(false);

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
    <div className="space-y-3">
      {/* Clean symmetrical category strip: single straight row on desktop, neat 2x5 / 5x2 grid on smaller widths */}
      <div
        data-pond-shop-toolbar
        className="space-y-2.5 border-b border-line pb-3"
      >
        <div
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:flex lg:flex-nowrap lg:items-center lg:gap-1.5"
          role="group"
          aria-label={t("shopFilter")}
        >
          {CATEGORY_ORDER.map((c) => {
            const Icon = CATEGORY_ICON[c];
            const active = category === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCategory(c);
                  setGrade("all");
                }}
                aria-pressed={active}
                className={cn(
                  "inline-flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 lg:shrink-0 lg:justify-start",
                  active
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-line bg-surface-muted/60 text-ink-muted hover:bg-surface-hover hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate whitespace-nowrap">
                  {t(`categories.${c}`)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Balance + compact grade filter + optional help tip toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              data-pond-shop-balance
              aria-label={t("coinsLabel", { coins: dolphin.coinBalance })}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-bold tabular-nums text-amber-700"
            >
              <Coins className="size-3.5" aria-hidden />
              {dolphin.coinBalance.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={() => setTipOpen((prev) => !prev)}
              aria-expanded={tipOpen}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <HelpCircle className="size-3.5" aria-hidden />
              {t("shopTipToggle")}
            </button>
          </div>

          {grades.length > 1 && (
            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label={t("gradeFilter")}
            >
              <button
                type="button"
                onClick={() => setGrade("all")}
                aria-pressed={grade === "all"}
                className={cn(
                  "h-6 cursor-pointer rounded-md px-2 text-[11px] font-bold transition-colors",
                  grade === "all"
                    ? "bg-ink text-surface"
                    : "bg-surface-muted text-ink-muted hover:text-ink",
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
                    "cursor-pointer rounded-md p-0.5 transition",
                    grade === r
                      ? "ring-2 ring-ink"
                      : "opacity-75 hover:opacity-100",
                  )}
                >
                  <GradeBadge rarity={r} />
                </button>
              ))}
            </div>
          )}
        </div>

        {tipOpen ? (
          <p className="m-0 rounded-xl border border-line bg-surface-muted/60 px-3 py-2 text-xs leading-5 text-ink-muted">
            {category === "food"
              ? t("locker.shortTip")
              : category === "skin"
                ? t("skinHint")
                : category === "decor"
                  ? t("decorHint")
                  : t("tryOnHint")}
          </p>
        ) : null}
      </div>

      {/* Full-width picture-first item grid */}
      <ul
        data-pond-shop-items
        className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
      >
        {shown.map((item) => {
          const isStack =
            item.category === "food" || item.category === "material";
          const stockCount = item.quantity ?? 0;
          return (
            <li
              key={item.key}
              data-shop-item={item.key}
              {...hover(item)}
              className={cn(
                "group relative flex min-w-0 flex-col rounded-2xl border bg-surface p-2.5 transition-colors hover:border-brand-400",
                RARITY_STYLE[item.rarity].ring,
              )}
            >
              {/* Visual preview stage with corner badges */}
              <div className="relative">
                {isStack && stockCount > 0 ? (
                  <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-surface/90 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-ink ring-1 ring-line">
                    ×{stockCount}
                  </span>
                ) : null}
                <span className="absolute right-1.5 top-1.5 z-10">
                  <GradeBadge rarity={item.rarity} />
                </span>
                <RarityHalo rarity={item.rarity}>
                  {item.category === "skin" ? (
                    <button
                      type="button"
                      onClick={() => setShowcase(item)}
                      aria-label={t("showcaseOpen", {
                        item: itemName(item.key),
                      })}
                      className="cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                    >
                      <ItemPreview
                        item={item}
                        species={dolphin.species}
                        equipment={dolphin.equipment}
                        width={84}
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
              </div>

              {/* Clean 1-line title + compact stat chip for food */}
              <div className="mt-2 flex items-center justify-between gap-1.5">
                <p className="m-0 min-w-0 truncate text-xs font-bold text-ink sm:text-sm">
                  {itemName(item.key)}
                </p>
                {item.category === "food" ? (
                  <span
                    data-food-forecast
                    className={cn(
                      "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      item.growthGrams > 0
                        ? "bg-emerald-500/12 text-emerald-700"
                        : "bg-amber-500/15 text-amber-700",
                    )}
                  >
                    {item.growthGrams > 0
                      ? `+${formatKg(item.growthGrams)} kg`
                      : t("upgrade.atCap")}
                  </span>
                ) : null}
              </div>

              <div className="mt-auto pt-2">
                {isStack ? (
                  <StackPurchase
                    item={item}
                    dolphin={dolphin}
                    busy={busyKeys.has(item.key)}
                    onBuy={onBuy}
                  />
                ) : (
                  <BuyButton
                    item={item}
                    dolphin={dolphin}
                    busy={busyKeys.has(item.key)}
                    onBuy={onBuy}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {showcase && (
        <SkinShowcase
          item={items.find((i) => i.key === showcase.key) ?? showcase}
          dolphin={dolphin}
          busy={busyKeys.has(showcase.key)}
          onBuy={onBuy}
          onClose={() => setShowcase(null)}
        />
      )}
    </div>
  );
}

const SKIN_STAGE: Record<PondRarity, string> = {
  common: "from-sky-900 to-slate-900",
  rare: "from-sky-900 via-sky-800 to-slate-900",
  epic: "from-cyan-950 via-sky-900 to-slate-950",
  legendary: "from-amber-900 via-orange-950 to-slate-950",
  mythic: "from-rose-950 via-amber-950 to-slate-950",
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
        className="absolute right-4 top-4 z-10 grid size-9 cursor-pointer place-items-center rounded-full bg-white/10 hover:bg-white/20"
        aria-label={t("showcaseClose")}
      >
        <X className="size-5" aria-hidden />
      </button>
      <div className="relative flex items-center gap-3 pr-12">
        <GradeBadge rarity={item.rarity} large />
        <p className="m-0 text-sm font-bold text-white/75">
          {t(`rarity.${item.rarity}`)}
        </p>
      </div>
      <h3 className="relative mt-2 text-xl font-bold">{itemName(item.key)}</h3>
      <div className="relative my-4 flex justify-center">
        <PondDolphin
          species={dolphin.species}
          equipment={{ ...dolphin.equipment, skin: item.key }}
          width={420}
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

type WardrobeFilter = "all" | "decor" | SingleSlot;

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
  const [filter, setFilter] = useState<WardrobeFilter>("all");
  const ownedCount = items.filter((i) => i.owned && i.originalPrice > 0).length;

  const decorOwned = items.filter((i) => i.category === "decor" && i.owned);
  const availableGroups: { key: "decor" | SingleSlot; count: number }[] = [
    ...(decorOwned.length > 0
      ? [{ key: "decor" as const, count: decorOwned.length }]
      : []),
    ...WEAR_SLOTS.map((slot) => ({
      key: slot,
      count: items.filter((i) => i.category === slot && i.owned).length,
    })).filter((g) => g.count > 0),
  ];

  const activeFilter: WardrobeFilter =
    filter === "all" || availableGroups.some((g) => g.key === filter)
      ? filter
      : "all";

  return (
    <div data-pond-wardrobe className="min-w-0 space-y-3">
      {ownedCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-brand-500/30 bg-brand-50/70 px-3.5 py-2.5">
          <p className="m-0 text-xs font-medium text-ink">
            {t("wardrobeEmpty")}
          </p>
          <button
            type="button"
            onClick={onOpenShop}
            className="h-8 cursor-pointer rounded-xl bg-brand-600 px-3 text-xs font-bold text-white hover:bg-brand-700"
          >
            {t("openShop")}
          </button>
        </div>
      )}

      {/* Compact category filter pills so kids don't scroll past 20 items */}
      {availableGroups.length > 1 ? (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            aria-pressed={activeFilter === "all"}
            className={cn(
              "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
              activeFilter === "all"
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-line bg-surface-muted/60 text-ink-muted hover:text-ink",
            )}
          >
            {t("allGrades")}
          </button>
          {availableGroups.map(({ key, count }) => {
            const Icon = CATEGORY_ICON[key];
            const active = activeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={active}
                className={cn(
                  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-line bg-surface-muted/60 text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden />
                <span className="whitespace-nowrap">
                  {t(`categories.${key}`)}
                </span>
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-bold tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-surface text-ink-muted",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="space-y-4">
        {decorOwned.length > 0 &&
          (activeFilter === "all" || activeFilter === "decor") && (
            <section data-wardrobe-group="decor" className="min-w-0">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="m-0 text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t("categories.decor")}
                </h3>
                <span className="text-xs font-semibold text-ink-muted tabular-nums">
                  {t("decorPlaced", {
                    placed: dolphin.equipment.decor.length,
                  })}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {decorOwned.map((item) => {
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
                        "relative flex min-h-[92px] cursor-pointer flex-col items-center justify-between rounded-xl border-2 bg-surface p-2 transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45",
                        on
                          ? "border-brand-500 bg-brand-50/50"
                          : "border-line hover:border-brand-300",
                      )}
                    >
                      {item.locked && (
                        <Lock
                          className="absolute left-1.5 top-1.5 size-3 text-ink-subtle"
                          aria-label={t("change.lockedItem")}
                        />
                      )}
                      {on && (
                        <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 grid size-4 place-items-center rounded-full bg-brand-600 text-white">
                          <Check className="size-2.5" aria-hidden />
                        </span>
                      )}
                      <span className="grid h-11 w-full place-items-center overflow-hidden [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full">
                        <ItemPreview
                          item={item}
                          species={dolphin.species}
                          equipment={dolphin.equipment}
                          width={56}
                        />
                      </span>
                      <span className="mt-1 line-clamp-2 w-full text-center text-[11px] font-semibold leading-3.5 text-ink">
                        {itemName(item.key)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

        {WEAR_SLOTS.map((slot) => {
          if (activeFilter !== "all" && activeFilter !== slot) return null;
          const owned = items.filter((i) => i.category === slot && i.owned);
          const current = dolphin.equipment[slot];
          const optional = slot !== "skin" && slot !== "background";
          if (owned.length === 0) return null;
          return (
            <section key={slot} data-wardrobe-group={slot} className="min-w-0">
              <h3 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t(`categories.${slot}`)}
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {optional && (
                  <button
                    type="button"
                    onClick={() => onEquip(slot, null)}
                    disabled={busyKey !== null}
                    aria-pressed={current === null}
                    className={cn(
                      "grid min-h-[92px] cursor-pointer place-items-center rounded-xl border-2 border-dashed p-2 text-xs font-semibold transition-colors",
                      current === null
                        ? "border-brand-500 bg-brand-50/50 text-brand-700"
                        : "border-line text-ink-subtle hover:border-line-dark hover:text-ink-muted",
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
                        "relative flex min-h-[92px] cursor-pointer flex-col items-center justify-between rounded-xl border-2 bg-surface p-2 transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45",
                        on
                          ? "border-brand-500 bg-brand-50/50"
                          : "border-line hover:border-brand-300",
                      )}
                    >
                      {item.locked && (
                        <Lock
                          className="absolute left-1.5 top-1.5 size-3 text-ink-subtle"
                          aria-label={t("change.lockedItem")}
                        />
                      )}
                      {on && (
                        <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 grid size-4 place-items-center rounded-full bg-brand-600 text-white">
                          <Check className="size-2.5" aria-hidden />
                        </span>
                      )}
                      <span className="grid h-11 w-full place-items-center overflow-hidden [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:max-w-full">
                        <ItemPreview
                          item={item}
                          species={dolphin.species}
                          equipment={dolphin.equipment}
                          width={56}
                        />
                      </span>
                      <span className="mt-1 line-clamp-2 w-full text-center text-[11px] font-semibold leading-3.5 text-ink">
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
    tone: "bg-surface-muted border border-line",
    number: "text-ink-muted",
    width: 176,
  },
  {
    place: 1,
    height: "h-28 sm:h-36",
    tone: "bg-amber-500/15 border border-amber-500/35",
    number: "text-amber-700",
    width: 220,
  },
  {
    place: 3,
    height: "h-16 sm:h-24",
    tone: "bg-orange-500/12 border border-orange-500/30",
    number: "text-orange-700",
    width: 160,
  },
];

export const LeaderboardPanel = memo(function LeaderboardPanel({
  board,
}: {
  board: PondLeaderboard | null;
}) {
  const { t } = useTranslation("pond");
  const itemName = useItemName();
  const [selected, setSelected] = useState<number | null>(null);
  const rows = useMemo(() => {
    if (!board) return [];
    return board.top.filter((entry) => entry.rank > 3 && entry.rank <= 10);
  }, [board]);

  if (!board)
    return <p className="text-sm text-ink-muted">{t("boardLoading")}</p>;
  const byPlace = (place: number) => board.top.find((r) => r.rank === place);
  const topScore = Math.max(
    1,
    ...(board.top.map(
      (e) => e.weightGrams + (e.storedNutritionGrams ?? 0),
    ) as number[]),
  );

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-5",
        rows.length > 0 &&
          "lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1.18fr)] lg:items-start",
      )}
    >
      {/* Left / Wide Top-3 Champions Podium Card */}
      <div className="min-w-0 space-y-3">
        <section
          className="overflow-hidden rounded-2xl border border-line bg-surface"
          aria-label={t("ranking.podium")}
        >
          <div className="bg-gradient-to-b from-sky-500/[0.08] via-brand-500/[0.03] to-transparent px-4 pb-5 pt-7 sm:px-7 sm:pb-6 sm:pt-8">
            <div
              data-ranking-podium
              className={cn(
                "mx-auto flex items-end justify-center gap-2.5 sm:gap-5",
                rows.length === 0 ? "max-w-3xl" : "max-w-xl",
              )}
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
                              className="absolute -top-3 left-1/2 size-6 -translate-x-1/2 text-amber-500 sm:size-7"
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
                        <p className="mb-3 text-center text-xs text-ink-muted">
                          {t("emptySpot")}
                        </p>
                      )}
                    </div>
                    <div
                      className={cn(
                        "mt-1 grid w-full place-items-center rounded-t-xl text-3xl font-bold tabular-nums sm:rounded-t-2xl sm:text-5xl",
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
            <div
              className={cn(
                "mx-auto mt-4 grid grid-cols-3 gap-2.5 sm:gap-5",
                rows.length === 0 ? "max-w-3xl" : "max-w-xl",
              )}
            >
              {PODIUM.map(({ place }) => {
                const entry = byPlace(place);
                return (
                  <div key={place} className="min-w-0 text-center">
                    {entry && (
                      <>
                        <p
                          className="m-0 truncate text-sm font-bold text-ink sm:text-base"
                          title={entry.dolphinName}
                        >
                          {entry.dolphinName}
                        </p>
                        <p
                          className={cn(
                            "m-0 mt-0.5 truncate text-xs",
                            entry.isMe
                              ? "font-semibold text-brand-700"
                              : "text-ink-muted",
                          )}
                          title={entry.studentName}
                        >
                          {entry.isMe ? t("you") : entry.studentName}
                        </p>
                        <p
                          data-ranking-score
                          className="m-0 mt-2 inline-flex items-baseline gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-sm font-bold tabular-nums text-ink sm:text-base"
                        >
                          {formatKg(
                            entry.weightGrams +
                              (entry.storedNutritionGrams ?? 0),
                          )}
                          <span className="text-[11px] font-medium text-ink-muted">
                            kg
                          </span>
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-muted/40 px-4 py-2.5 text-xs text-ink-muted">
            <span>{t("boardTotal", { count: board.totalDolphins })}</span>
            {board.me && board.me.rank <= 3 ? (
              <span className="font-semibold text-brand-700">
                {t("ranking.myRank", { rank: board.me.rank })}
              </span>
            ) : null}
          </div>
        </section>

        {board.me && board.me.rank > 10 && (
          <p
            data-ranking-outside
            className="m-0 rounded-2xl border border-brand-500/30 bg-brand-50/70 p-3.5 text-sm font-medium text-ink"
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
      </div>

      {/* Right Column: Ranked List (#4–#10) with Visual Weight Bar */}
      {rows.length > 0 && (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="m-0 text-sm font-bold text-ink">
              {t("ranking.others")}
            </h2>
            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">
              #4 – #{rows[rows.length - 1]?.rank ?? 10}
            </span>
          </div>
          <ol
            data-ranking-list
            start={4}
            className="m-0 divide-y divide-line p-0"
          >
            {rows.map((entry) => {
              const open = selected === entry.rank;
              const gear = gearList(entry, itemName);
              const score =
                entry.weightGrams + (entry.storedNutritionGrams ?? 0);
              const barPct = Math.max(6, Math.round((score / topScore) * 100));
              return (
                <li
                  key={`${entry.rank}-${entry.dolphinName}`}
                  className={cn(entry.isMe && "bg-brand-50/60")}
                >
                  <button
                    type="button"
                    onClick={() => setSelected(open ? null : entry.rank)}
                    aria-expanded={open}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover sm:gap-3.5 sm:px-4"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-muted text-xs font-bold tabular-nums text-ink-muted">
                      {entry.rank}
                    </span>
                    <span className="grid w-12 shrink-0 place-items-center sm:w-16">
                      <PondDolphin
                        species={entry.species}
                        equipment={entry.equipment}
                        stage={entry.stage}
                        width={68}
                        className="h-auto max-w-full"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="truncate font-bold text-ink"
                          title={entry.dolphinName}
                        >
                          {entry.dolphinName}
                        </span>
                        {entry.isMe && (
                          <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                            {t("you")}
                          </span>
                        )}
                      </span>
                      <span
                        className="block truncate text-xs text-ink-muted"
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
                          .join(" · ")}
                      </span>
                      <span className="mt-1.5 block h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-surface-muted">
                        <span
                          className="block h-full rounded-full bg-sky-500/75"
                          style={{ width: `${barPct}%` }}
                        />
                      </span>
                    </span>
                    <span className="hidden rounded-lg bg-surface-muted/80 px-2 py-0.5 text-[11px] font-medium text-ink-muted sm:inline-flex">
                      {t("gearCount", { count: gear.length })}
                    </span>
                    <span className="w-[72px] shrink-0 text-right sm:w-[88px]">
                      <span className="block text-sm font-bold tabular-nums text-ink sm:text-base">
                        {formatKg(score)}
                      </span>
                      <span className="block text-[11px] text-ink-muted">
                        kg
                      </span>
                    </span>
                  </button>
                  {open && (
                    <div className="border-t border-line/60 bg-surface-muted/35 px-4 py-2.5 pl-14 text-xs text-ink-muted sm:pl-[7.25rem]">
                      {gear.length > 0
                        ? t("wearing", { list: gear.join(", ") })
                        : t("wearingNothing")}
                      <span className="ml-2 text-ink-subtle">
                        {t("earnedTotal", { coins: entry.coinsEarnedTotal })}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
});

/* ------------------------------------------------------------ earning */

/**
 * Clean 7-day study streak tracker (semantic 4-theme tokens, kid-readable). Before the student studies today, the streak still counts up
 * to yesterday, so today is the day after it in the week.
 */
function StreakWeek({
  streak,
  studiedToday,
}: {
  streak: number;
  studiedToday: boolean;
}) {
  const { t } = useTranslation("pond");
  const week = POND_RULES.checkInWeek;
  const reached = studiedToday ? streak : streak + 1;
  const today = ((Math.max(1, reached) - 1) % week.length) + 1;
  const doneThisWeek = studiedToday ? today : today - 1;
  return (
    <section
      aria-label={t("earn.streakTitle")}
      className="rounded-2xl border border-line bg-surface-muted/45 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface">
            <StreakFlame size={24} active={streak > 0} />
          </span>
          <div>
            <h3 className="m-0 text-sm font-bold text-ink">
              {t("earn.streakTitle")}
            </h3>
            <p className="m-0 text-xs text-ink-muted">
              {streak > 0
                ? t("earn.streakNow", { count: streak, day: today })
                : t("earn.streakStart")}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-ink">
          <StreakFlame size={15} active={streak > 0} />
          {doneThisWeek}/{week.length}
        </span>
      </div>

      <ol className="m-0 mt-3 grid list-none grid-cols-4 gap-1.5 p-0 sm:grid-cols-7">
        {week.map((coins, i) => {
          const day = i + 1;
          const done = day < today;
          const isToday = day === today;
          const chest = day === week.length;
          return (
            <li
              key={day}
              className={cn(
                "flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition",
                chest && "col-span-2 sm:col-span-1",
                isToday
                  ? "border-2 border-brand-500 bg-brand-50/70 text-ink"
                  : chest
                    ? "border-amber-500/45 bg-amber-500/10 text-ink"
                    : done
                      ? "border-emerald-500/35 bg-emerald-500/10 text-ink"
                      : "border-line bg-surface text-ink-muted",
              )}
            >
              <span className="text-[10px] font-bold uppercase text-ink-muted">
                {t("earn.streakDayShort", { day })}
              </span>
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full",
                  isToday
                    ? "bg-brand-600 text-white"
                    : chest
                      ? "bg-amber-500 text-white"
                      : done
                        ? "bg-emerald-500/20 text-emerald-700"
                        : "bg-amber-500/15 text-amber-600",
                )}
              >
                {chest ? (
                  <Gift className="size-3.5" aria-hidden />
                ) : done ? (
                  <Check className="size-3.5" aria-hidden />
                ) : (
                  <Coins className="size-3.5" aria-hidden />
                )}
              </span>
              <span className="text-xs font-extrabold tabular-nums text-ink">
                +{coins}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Kid-friendly action quests for earning coins — short 1-line text, zero economics lectures. */
export function EarnPanel({
  streak = 0,
  studiedToday = false,
}: {
  streak?: number;
  studiedToday?: boolean;
}) {
  const { t } = useTranslation("pond");
  const [tipsOpen, setTipsOpen] = useState(false);
  const r = POND_RULES;
  const quests: {
    icon: typeof Coins;
    tone: string;
    title: string;
    coins: string;
    body: string;
    to?: string;
    cta?: string;
  }[] = [
    {
      icon: Gamepad2,
      tone: "bg-sky-600 text-white",
      title: t("earn.arcadeShort"),
      coins: t("earn.arcadeCoins"),
      body: t("earn.arcadeBodyShort"),
      to: "/student/games",
      cta: t("earn.arcadeCtaShort"),
    },
    {
      icon: BookOpenCheck,
      tone: "bg-emerald-600 text-white",
      title: t("earn.vocab"),
      coins: t("earn.vocabCoins"),
      body: t("earn.vocabBodyShort"),
      to: "/student/vocab",
      cta: t("earn.vocabCta"),
    },
    {
      icon: MessageCircle,
      tone: "bg-brand-600 text-white",
      title: t("earn.practice"),
      coins: `${r.practiceCompletion + r.practiceMinimumTurns * r.practicePerTurn}+`,
      body: t("earn.practiceBodyShort"),
      to: "/student/learning",
      cta: t("earn.practiceCta"),
    },
    {
      icon: CalendarCheck,
      tone: "bg-amber-500 text-white",
      title: t("earn.checkin"),
      coins: `${r.checkInWeek[0]}–${r.checkInWeek[6]}`,
      body: t("earn.checkinBodyShort"),
    },
  ];

  const tips = [
    {
      icon: TrendingDown,
      body: t("earn.burnShort", {
        unfed: r.unfedDayPercent,
        absent: r.absentDayPercent,
      }),
    },
    {
      icon: UtensilsCrossed,
      body: t("earn.efficiency", { kg: r.halfEfficiencyGrams / 1000 }),
    },
    { icon: Lock, body: t("earn.locks") },
  ];

  return (
    <div className="space-y-3">
      <StreakWeek streak={streak} studiedToday={studiedToday} />

      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
        {quests.map(({ icon: Icon, tone, title, coins, body, to, cta }) => {
          const inner = (
            <>
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl",
                  tone,
                )}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-ink">
                    {title}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                    <Coins className="size-3" aria-hidden />
                    {coins}
                  </span>
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-muted">
                  {body}
                </span>
              </span>
              {cta ? (
                <span className="inline-flex h-8 shrink-0 items-center gap-1 self-center rounded-xl bg-brand-600 px-3 text-xs font-bold text-white transition-colors group-hover:bg-brand-700">
                  {cta}
                  <ChevronRight className="size-3.5" aria-hidden />
                </span>
              ) : null}
            </>
          );
          return (
            <li key={title}>
              {to ? (
                <Link
                  to={to}
                  className="group flex items-start gap-3 rounded-2xl border border-line bg-surface p-3 transition-all hover:border-brand-400 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                >
                  {inner}
                </Link>
              ) : (
                <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-muted/45 p-3">
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Optional collapsible care tips (keeps page ultra-clean for elementary students) */}
      <div className="rounded-xl border border-line bg-surface-muted/40">
        <button
          type="button"
          onClick={() => setTipsOpen((prev) => !prev)}
          aria-expanded={tipsOpen}
          className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <span>{t("earn.careTipsToggle")}</span>
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-150",
              tipsOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        {tipsOpen ? (
          <ul className="m-0 list-none space-y-2 border-t border-line px-3 py-2.5 text-xs text-ink-muted">
            {tips.map(({ icon: Icon, body }) => (
              <li key={body} className="flex items-start gap-2">
                <Icon
                  className="mt-0.5 size-3.5 shrink-0 text-brand-600"
                  aria-hidden
                />
                <span>{body}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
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
  ArcadeGame: Gamepad2,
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
    return <p className="text-sm text-ink-muted">{t("ledgerEmpty")}</p>;
  return (
    <ul
      className={
        compact
          ? "m-0 grid list-none gap-1 p-0 md:grid-cols-3"
          : columns
            ? "m-0 grid list-none gap-x-4 gap-y-1 p-0 md:grid-cols-2"
            : "m-0 list-none space-y-1.5 p-0"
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
        if (e.sourceType === "ArcadeGame" && e.detail) {
          const match = e.detail.match(
            /^([A-Za-z0-9]+):\s*(\d+)%\s*accuracy$/i,
          );
          if (match) {
            detail = t("arcadeDetail", {
              mode: t(`arcadeModes.${match[1]}`, { defaultValue: match[1] }),
              accuracy: match[2],
            });
          }
        }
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
            className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface-hover"
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-lg",
                e.amount >= 0
                  ? "bg-amber-500/15 text-amber-700"
                  : "bg-surface-muted text-ink-muted",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">
                {t(`sources.${e.sourceType}`, { defaultValue: e.sourceType })}
              </span>
              {detail && (
                <span className="block truncate text-xs text-ink-muted">
                  {detail}
                </span>
              )}
            </span>
            <span
              className={cn(
                "text-sm font-black tabular-nums",
                e.amount >= 0 ? "text-amber-600" : "text-ink-muted",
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

  const pct = collectable.length
    ? Math.round((ownedCount / collectable.length) * 100)
    : 0;

  return (
    <div className="space-y-4">
      {/* Compact visual progress card */}
      <section className="rounded-2xl border border-brand-500/30 bg-brand-600 p-3.5 text-white">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="m-0 text-sm font-bold">{t("collection.title")}</h3>
          <span className="text-xs font-extrabold tabular-nums">
            {ownedCount}/{collectable.length} ({pct}%)
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/25">
          <div
            className="h-full rounded-full bg-white/95 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      <section>
        <h3 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
          {t("collection.setsTitle")}
        </h3>
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {SETS.map((set) => {
            const have = set.items.filter((k) => owned.has(k)).length;
            const st = status(`set:${set.key}`, have === set.items.length);
            return (
              <li
                key={set.key}
                className={cn(
                  "rounded-2xl border p-3",
                  st === "claimed"
                    ? "border-emerald-500/35 bg-emerald-500/[0.08]"
                    : st === "ready"
                      ? "border-amber-500/45 bg-amber-500/10"
                      : "border-line bg-surface",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="m-0 truncate text-sm font-bold text-ink">
                      {t(`sets.${set.key}`, { defaultValue: set.key })}
                    </p>
                    <span className="text-xs font-semibold tabular-nums text-ink-muted">
                      {have}/{set.items.length}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-700">
                    <Coins className="size-3" aria-hidden />+{set.reward}
                  </span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  {set.items.map((key) => {
                    const item = byKey.get(key);
                    const has = owned.has(key);
                    return (
                      <div
                        key={key}
                        className={cn(
                          "relative grid h-11 flex-1 place-items-center overflow-hidden rounded-lg bg-surface-muted",
                          !has && "opacity-40 grayscale",
                        )}
                        title={itemName(key)}
                      >
                        {item && (
                          <ItemPreview
                            item={item}
                            species={dolphin.species}
                            equipment={dolphin.equipment}
                            width={52}
                          />
                        )}
                        {!has && (
                          <Lock
                            className="absolute right-1 top-1 size-3 text-ink-subtle"
                            aria-hidden
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h3 className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
          {t("collection.milestonesTitle")}
        </h3>
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
          {STAGE_MILESTONES.map((m) => {
            const st = status(
              `milestone:stage:${m.stage}`,
              STAGE_ORDER.indexOf(m.stage) <= stageIndex,
            );
            return (
              <li
                key={m.stage}
                className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-muted/45 px-3 py-2"
              >
                <Crown
                  className={cn(
                    "size-4 shrink-0",
                    st === "locked" ? "text-ink-subtle" : "text-amber-500",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink">
                  {t("collection.reachStage", {
                    stage: t(`stages.${m.stage}`),
                  })}
                </span>
                <span className="text-xs font-bold tabular-nums text-amber-700">
                  +{m.reward}
                </span>
                <span className="w-16 text-right text-[11px] font-semibold text-ink-muted">
                  {t(`collection.${st}Short`)}
                </span>
              </li>
            );
          })}
          {STREAK_MILESTONES.map((m) => {
            const st = status(
              `milestone:streak:${m.days}`,
              dolphin.checkInStreak >= m.days,
            );
            return (
              <li
                key={m.days}
                className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-muted/45 px-3 py-2"
              >
                <Flame
                  className={cn(
                    "size-4 shrink-0",
                    st === "locked" ? "text-ink-subtle" : "text-orange-500",
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink">
                  {t("collection.streak", { count: m.days })}
                </span>
                <span className="text-xs font-bold tabular-nums text-amber-700">
                  +{m.reward}
                </span>
                <span className="w-16 text-right text-[11px] font-semibold text-ink-muted">
                  {t(`collection.${st}Short`)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
