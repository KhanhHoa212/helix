import { BookOpen, Lock, type LucideIcon } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { CatalogBankType } from "../types/catalog";

interface BankTabsProps {
  bankType: CatalogBankType;
  /** Approved counts per bank; omit while they are still loading to show placeholders. */
  approved?: Record<CatalogBankType, number>;
  onSwitch: (bank: CatalogBankType) => void;
}

const BANKS: Array<{
  bank: CatalogBankType;
  labelKey:
    | "assessments:catalog.bankPlacementShort"
    | "assessments:catalog.bankPracticeShort";
  Icon: LucideIcon;
  active: string;
  iconTone: string;
  badgeActive: string;
}> = [
  {
    bank: "Placement",
    labelKey: "assessments:catalog.bankPlacementShort",
    Icon: Lock,
    active: "text-brand-900",
    iconTone: "text-brand-600",
    badgeActive: "bg-brand-100 text-brand-800",
  },
  {
    bank: "Practice",
    labelKey: "assessments:catalog.bankPracticeShort",
    Icon: BookOpen,
    active: "text-emerald-900",
    iconTone: "text-emerald-600",
    badgeActive: "bg-emerald-100 text-emerald-800",
  },
];

/** Switches between the two question banks. Placement leads because it is the bank with release rules. */
export function BankTabs({ bankType, approved, onSwitch }: BankTabsProps) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t("assessments:catalog.bankSwitchLabel")}
      className="inline-flex max-w-full flex-col items-stretch rounded-xl border border-line bg-surface-muted p-1 shadow-2xs sm:flex-row sm:items-center"
    >
      {BANKS.map(({ bank, labelKey, Icon, active, iconTone, badgeActive }) => {
        const selected = bankType === bank;
        return (
          <button
            key={bank}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSwitch(bank)}
            className={cn(
              "flex min-h-8 min-w-0 flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs font-bold transition-all duration-150",
              selected
                ? cn("border-line/70 bg-surface shadow-xs", active)
                : "border-transparent text-ink-muted hover:bg-surface/60 hover:text-ink",
            )}
          >
            <Icon
              className={cn(
                "h-3.5 w-3.5 shrink-0 transition-colors",
                selected ? iconTone : "text-ink-subtle",
              )}
              aria-hidden="true"
            />
            <span>{t(labelKey)}</span>
            {approved ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums transition-colors",
                  selected ? badgeActive : "bg-slate-200/80 text-ink-muted",
                )}
              >
                {t("assessments:catalog.tabApprovedBadge", {
                  count: approved[bank],
                  defaultValue: "{{count, number}} approved",
                })}
              </span>
            ) : (
              <span className="h-4 w-14 rounded-full assessments-shimmer" />
            )}
          </button>
        );
      })}
    </div>
  );
}
