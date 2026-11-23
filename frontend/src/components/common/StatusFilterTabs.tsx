import type { KeyboardEvent } from "react";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";

export interface StatusFilterItem {
  label: string;
  value: string;
  count?: number;
  badgeClassName?: string;
}

interface StatusFilterTabsProps {
  items: StatusFilterItem[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}

export default function StatusFilterTabs({
  items,
  value,
  onChange,
  label,
  disabled = false,
}: StatusFilterTabsProps) {
  const { t } = useTranslation();
  const moveFocus = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) %
            items.length;
    const target = event.currentTarget.parentElement?.children[nextIndex] as
      | HTMLButtonElement
      | undefined;
    target?.focus();
  };

  return (
    <div
      className="flex min-h-12 items-end gap-1 overflow-x-auto border-b border-line px-1"
      role="group"
      aria-label={label ?? t("academic:fields.filterStatus")}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value || "all"}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => onChange(item.value)}
            className={`relative inline-flex min-h-11 shrink-0 items-center gap-2 border-0 bg-transparent px-4 text-sm font-bold transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-[-2px] ${
              selected
                ? "text-brand-800 after:bg-brand-600"
                : "text-ink-muted after:bg-transparent hover:text-ink"
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === "number" ? (
              <span
                className={cn(
                  "min-w-6 rounded-full px-1.5 py-0.5 text-[11px] font-bold transition-colors",
                  selected
                    ? "bg-brand-100 text-brand-800"
                    : item.badgeClassName ?? "bg-surface-muted text-ink-muted",
                )}
              >
                {formatNumber(item.count)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
