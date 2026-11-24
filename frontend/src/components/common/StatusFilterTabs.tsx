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
  variant?: "underline" | "segmented";
  className?: string;
}

export default function StatusFilterTabs({
  items,
  value,
  onChange,
  label,
  disabled = false,
  variant = "segmented",
  className,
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

  if (variant === "segmented") {
    return (
      <div
        className={cn(
          "inline-flex max-w-full items-center overflow-x-auto p-1 rounded-xl border border-line bg-surface-muted self-start shadow-2xs",
          className,
        )}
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
              className={cn(
                "min-h-8 shrink-0 whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                selected
                  ? "bg-white text-brand-900 shadow-xs border border-line/60"
                  : "text-ink-muted hover:text-ink hover:bg-white/60",
                disabled && "opacity-50 cursor-not-allowed",
              )}
            >
              <span>{item.label}</span>
              {typeof item.count === "number" ? (
                <span
                  className={cn(
                    "min-w-5 rounded-full px-1.5 py-0.2 text-[10.5px] font-bold tabular-nums transition-colors",
                    selected
                      ? "bg-brand-100 text-brand-800"
                      : item.badgeClassName ?? "bg-slate-200/70 text-ink-muted",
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

  return (
    <div
      className={cn(
        "flex min-h-12 items-end gap-1 overflow-x-auto border-b border-line px-1",
        className,
      )}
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
