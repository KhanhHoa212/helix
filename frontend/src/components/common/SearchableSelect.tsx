import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/shared/utils/cn";

export type BadgeTone =
  | "success"
  | "neutral"
  | "warning"
  | "danger"
  | "info"
  | "purple";

export const BADGE_TONE_CLASSES: Record<BadgeTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  neutral: "border-slate-200 bg-slate-100 text-slate-600",
  warning: "border-amber-200 bg-amber-50 text-amber-700",
  danger: "border-rose-200 bg-rose-50 text-rose-700",
  info: "border-sky-200 bg-sky-50 text-sky-700",
  purple: "border-purple-200 bg-purple-50 text-purple-700",
};

export function resolveBadgeTone(badge?: string, tone?: BadgeTone): BadgeTone {
  if (tone) return tone;
  if (!badge) return "neutral";
  const lower = badge.trim().toLowerCase();
  if (lower.includes("draft") || lower.includes("archived")) {
    return "neutral";
  }
  if (lower.includes("active") || lower.includes("progress")) {
    return "success";
  }
  if (lower.includes("full") || lower.includes("cancel")) {
    return "danger";
  }
  return "neutral";
}

export interface SearchableSelectOption {
  id: number;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: BadgeTone;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  id?: string;
  label?: string;
  required?: boolean;
  placeholder: string;
  searchPlaceholder?: string;
  options: SearchableSelectOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
  statusBadge?: string;
  statusTone?: BadgeTone;
  emptyMessage?: string;
  className?: string;
}

export function SearchableSelect({
  id,
  label,
  required = false,
  placeholder,
  searchPlaceholder = "Search...",
  options,
  value,
  onChange,
  disabled = false,
  statusBadge,
  statusTone,
  emptyMessage = "No options available",
  className,
}: SearchableSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [previousOpen, setPreviousOpen] = useState(false);
  if (previousOpen !== isOpen) {
    setPreviousOpen(isOpen);
    if (!isOpen) setSearch("");
  }

  const selectedOption = useMemo(
    () => options.find((opt) => opt.id === value) ?? null,
    [options, value],
  );

  const displayBadge = selectedOption
    ? selectedOption.badge || statusBadge
    : undefined;
  const displayTone = resolveBadgeTone(
    displayBadge,
    selectedOption?.badgeTone || statusTone,
  );

  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return options;
    return options.filter(
      (opt) =>
        opt.title.toLowerCase().includes(term) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(term)) ||
        (opt.badge && opt.badge.toLowerCase().includes(term)),
    );
  }, [options, search]);

  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (optionId: number) => {
    onChange(optionId);
    setIsOpen(false);
    setSearch("");
  };

  return (
    <div
      ref={containerRef}
      className={cn("relative flex flex-col", isOpen && "z-40", className)}
    >
      {label && (
        <label
          htmlFor={selectId}
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      {/* Trigger Button with in-box badge & text truncation */}
      <button
        id={selectId}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 text-left text-xs font-semibold text-ink shadow-xs transition-colors",
          "hover:border-brand-400 focus:border-brand-600 focus:outline-none",
          isOpen && "border-brand-600 ring-2 ring-brand-100",
          disabled &&
            "cursor-not-allowed border-line bg-slate-50 text-ink-muted opacity-80",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-left",
            !selectedOption && "font-normal text-ink-muted",
          )}
          title={selectedOption ? selectedOption.title : undefined}
        >
          {selectedOption ? selectedOption.title : placeholder}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {displayBadge && (
            <span
              className={cn(
                "whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                BADGE_TONE_CLASSES[displayTone],
              )}
            >
              {displayBadge}
            </span>
          )}
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200",
              isOpen && "rotate-180 text-brand-600",
            )}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Floating Dropdown Popup with Rounded Corners */}
      {isOpen && (
        <div
          role="listbox"
          tabIndex={-1}
          className="absolute left-0 top-[calc(100%+6px)] z-50 w-full min-w-[260px] rounded-2xl border border-line bg-surface p-1.5 shadow-xl transition-all"
        >
          {/* Internal Search Input when more than 4 items */}
          {options.length > 4 && (
            <div className="relative mb-1 border-b border-line/60 p-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setIsOpen(false);
                  }
                }}
                className="h-8 w-full rounded-lg border border-line bg-slate-50/70 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus:border-brand-600 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto overscroll-contain space-y-0.5 p-0.5">
            {filteredOptions.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-ink-muted">
                {emptyMessage}
              </p>
            ) : (
              filteredOptions.map((option) => {
                const isSelected = option.id === value;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    onClick={() => handleSelect(option.id)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors",
                      isSelected
                        ? "bg-brand-50 font-semibold text-brand-900"
                        : "text-ink hover:bg-slate-100/80 hover:text-ink-dark",
                      option.disabled &&
                        "cursor-not-allowed opacity-50 hover:bg-transparent",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col pr-1">
                      <span className="truncate font-medium">
                        {option.title}
                      </span>
                      {option.subtitle && (
                        <span className="truncate text-[11px] text-ink-muted">
                          {option.subtitle}
                        </span>
                      )}
                    </div>
                    {option.badge && (
                      <div className="flex shrink-0 items-center">
                        <span
                          className={cn(
                            "whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            BADGE_TONE_CLASSES[
                              resolveBadgeTone(option.badge, option.badgeTone)
                            ],
                          )}
                        >
                          {option.badge}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
