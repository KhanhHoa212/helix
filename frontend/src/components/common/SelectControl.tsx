import { Select } from "@base-ui/react/select";
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";

/** Accessible select for short option lists; keyboard, touch and modal support. */
export function SelectControl<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  required = false,
  size = "default",
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  required?: boolean;
  size?: "default" | "sm";
  className?: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const isSm = size === "sm";

  const visibleOptions = options.filter((option) =>
    option.label
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <Select.Root
      value={value}
      items={options}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
      disabled={disabled}
      required={required}
      modal={false}
      onOpenChange={(open) => {
        if (!open) setSearch("");
      }}
    >
      <Select.Trigger
        aria-label={label}
        className={cn(
          "group flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 text-left font-medium text-ink outline-none transition-[border-color,box-shadow]",
          "hover:border-slate-400 focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-brand-600/15 aria-expanded:border-brand-600 aria-expanded:ring-2 aria-expanded:ring-brand-600/15 disabled:cursor-not-allowed disabled:opacity-50",
          isSm ? "h-[38px] min-h-[38px] py-1.5 text-xs shadow-2xs" : "min-h-10 py-2 text-sm shadow-xs",
          className,
        )}
      >
        <Select.Value className="truncate" />
        <Select.Icon>
          <ChevronDown
            className={cn(
              "shrink-0 text-ink-muted transition-transform group-aria-expanded:rotate-180",
              isSm ? "size-3.5" : "size-4",
            )}
          />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        {/* Floating coordinates are screen pixels; undo root zoom on the positioner,
            then restore it on the content so menus match both anchors and app text. */}
        <Select.Positioner
          positionMethod="fixed"
          sideOffset={6}
          align="start"
          alignItemWithTrigger={false}
          className="z-[10050] outline-none"
          style={{ zoom: "calc(1 / var(--app-zoom, 1))" }}
        >
          <Select.Popup
            data-select-popup
            onKeyDown={(event) => {
              if (event.key === "Escape") event.stopPropagation();
            }}
            style={{
              zoom: "var(--app-zoom, 1)",
              minWidth: "max(calc(var(--anchor-width) / var(--app-zoom, 1)), 200px)",
              maxWidth: "min(90vw, 360px)",
            }}
            className="min-w-48 origin-[var(--transform-origin)] rounded-2xl border border-line bg-surface p-1.5 shadow-xl outline-none transition-[opacity,transform] duration-150 data-[starting-style]:translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:translate-y-1 data-[ending-style]:opacity-0 motion-reduce:transition-none"
          >
            {options.length > 8 && (
              <div className="relative mb-1 border-b border-line p-0.5">
                <Search
                  className="pointer-events-none absolute left-3 top-3 size-3.5 text-ink-muted"
                  aria-hidden
                />
                <input
                  type="search"
                  aria-label={t("common:actions.search")}
                  placeholder={t("common:actions.search")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") return;
                    event.stopPropagation();
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      event.currentTarget
                        .closest("[data-select-popup]")
                        ?.querySelector<HTMLElement>('[role="option"]')
                        ?.focus();
                    }
                  }}
                  className="h-8 w-full rounded-lg bg-surface pl-8 pr-2.5 text-xs text-ink outline-none placeholder:text-ink-muted"
                />
              </div>
            )}
            <Select.List className="max-h-[304px] overflow-y-auto overscroll-contain space-y-0.5 p-0.5">
              {visibleOptions.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2.5 rounded-xl text-ink outline-none transition-colors",
                    "data-[highlighted]:bg-slate-100/80 data-[selected]:bg-brand-50 data-[selected]:font-semibold data-[selected]:text-brand-900",
                    isSm ? "min-h-8 px-2.5 py-1.5 text-xs" : "min-h-10 px-3 py-2 text-sm",
                  )}
                >
                  <Select.ItemText className="truncate">{option.label}</Select.ItemText>
                </Select.Item>
              ))}
              {!visibleOptions.length && (
                <p className="px-3 py-4 text-center text-xs text-ink-muted">
                  {t("common:selectNoOptions")}
                </p>
              )}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
