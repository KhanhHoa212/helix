import { Lock, Sparkles } from "lucide-react";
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
  Icon: typeof Lock;
  active: string;
  iconTone: string;
  badgeActive: string;
}> = [
  {
    bank: "Placement",
    labelKey: "assessments:catalog.bankPlacementShort",
    Icon: Lock,
    active: "text-indigo-900",
    iconTone: "text-indigo-600",
    badgeActive: "bg-indigo-100 text-indigo-800",
  },
  {
    bank: "Practice",
    labelKey: "assessments:catalog.bankPracticeShort",
    Icon: Sparkles,
    active: "text-emerald-800",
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
      className="inline-flex max-w-full flex-col items-stretch rounded-xl border border-slate-200 bg-slate-100/90 p-1 sm:flex-row sm:items-center"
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
              "flex min-w-0 flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-bold transition-all",
              selected
                ? cn("bg-white shadow-xs ring-1 ring-slate-200", active)
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <Icon className={cn("h-3.5 w-3.5", iconTone)} />
            <span>{t(labelKey)}</span>
            {approved ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                  selected ? badgeActive : "bg-slate-200 text-slate-600",
                )}
              >
                {t("assessments:catalog.tabApprovedBadge", {
                  count: approved[bank],
                  defaultValue: "{{count, number}} approved",
                })}
              </span>
            ) : (
              <span className="h-4 w-14 animate-pulse rounded-full bg-slate-200/80" />
            )}
          </button>
        );
      })}
    </div>
  );
}
