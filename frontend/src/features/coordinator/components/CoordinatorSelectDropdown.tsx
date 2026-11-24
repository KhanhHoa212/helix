import { useTranslation } from "@/shared/i18n";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { toPagePx, toScreenPx } from "@/shared/utils/zoom";

export interface DropdownOption<T extends string | number = string> {
  value: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export interface CoordinatorSelectDropdownProps<
  T extends string | number = string,
> {
  value: T;
  onChange: (value: T) => void;
  options: DropdownOption<T>[];
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  size?: "sm" | "md" | "lg";
  align?: "left" | "right";
  placeholder?: string;
  /** Make the open list exactly as wide as the button, for form fields whose options are long. */
  matchTriggerWidth?: boolean;
}

const sizeClasses = {
  sm: "h-8 text-xs px-2.5",
  md: "h-9 text-xs px-3",
  lg: "h-11 text-sm px-3",
};

export function CoordinatorSelectDropdown<T extends string | number = string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled = false,
  className,
  buttonClassName,
  menuClassName,
  size = "md",
  align = "left",
  placeholder,
  matchTriggerWidth = false,
}: CoordinatorSelectDropdownProps<T>) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  // Inside a modal the list is portalled to <body>; the modal needs to know it belongs to it (focus trap, Escape).
  const [dialogOwner, setDialogOwner] = useState<string | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ value: "", at: 0 });
  const baseId = useId();
  const menuId = `coordinator-dropdown-${baseId}`;

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node) &&
        !menuRef.current?.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !menuRef.current || !buttonRef.current) return;
    const menu = menuRef.current;
    setDialogOwner(
      containerRef.current
        ?.closest('[role="dialog"]')
        ?.getAttribute("aria-labelledby") ?? undefined,
    );
    const position = () => {
      const rect = buttonRef.current!.getBoundingClientRect();
      if (matchTriggerWidth) {
        menu.style.width = `${toPagePx(rect.width)}px`;
        menu.style.maxWidth = `${toPagePx(window.innerWidth - 16)}px`;
      }
      const menuWidth = toScreenPx(menu.offsetWidth);
      const menuHeight = toScreenPx(menu.offsetHeight);
      menu.style.minWidth = `${toPagePx(rect.width)}px`;
      menu.style.left = `${toPagePx(Math.max(8, Math.min(align === "right" ? rect.right - menuWidth : rect.left, window.innerWidth - menuWidth - 8)))}px`;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const opensAbove =
        below < Math.min(toScreenPx(menu.scrollHeight), 256) && above > below;
      menu.style.maxHeight = `${toPagePx(Math.max(40, Math.min(256, opensAbove ? above : below)))}px`;
      menu.style.top = `${toPagePx(opensAbove ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4)}px`;
    };
    position();
    (
      menu.querySelector<HTMLButtonElement>(
        '[aria-selected="true"]:not(:disabled)',
      ) ?? menu.querySelector<HTMLButtonElement>("button:not(:disabled)")
    )?.focus();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [isOpen, align, matchTriggerWidth]);

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) ?? []),
    ];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (index + 1) % buttons.length;
    if (event.key === "ArrowUp")
      next = (index - 1 + buttons.length) % buttons.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = buttons.length - 1;
    if (next >= 0) {
      event.preventDefault();
      buttons[next].focus();
    } else if (event.key === "Tab") {
      setIsOpen(false);
      buttonRef.current?.focus();
    } else if (
      event.key.length === 1 &&
      event.key !== " " &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const now = Date.now();
      typeahead.current = {
        at: now,
        value:
          (now - typeahead.current.at < 700 ? typeahead.current.value : "") +
          event.key.toLowerCase(),
      };
      buttons
        .find((button) =>
          button.textContent
            ?.trim()
            .toLowerCase()
            .startsWith(typeahead.current.value),
        )
        ?.focus();
      event.preventDefault();
    }
  };

  const handleButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      if (!isOpen) {
        event.preventDefault();
        setIsOpen(true);
      }
    }
  };

  const displayCount =
    selectedOption?.count !== undefined && selectedOption.count > 0
      ? ` (${selectedOption.count})`
      : "";

  return (
    <div
      ref={containerRef}
      className={cn("relative min-w-0 text-left", className)}
    >
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={ariaLabel ?? t("academic:actions.select")}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleButtonKeyDown}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-lg border bg-white font-medium transition-colors select-none",
          sizeClasses[size],
          isOpen
            ? "border-brand-600 ring-1 ring-brand-600 text-slate-900 shadow-2xs"
            : "border-slate-200 text-slate-700 shadow-2xs hover:border-slate-300 hover:bg-slate-50/80",
          disabled &&
            "opacity-50 cursor-not-allowed hover:border-slate-200 hover:bg-white",
          buttonClassName,
        )}
      >
        <span
          className="min-w-0 flex-1 truncate text-left"
          title={`${selectedOption?.label ?? placeholder ?? String(value)}${displayCount}`}
        >
          {selectedOption?.label ?? placeholder ?? String(value)}
          {displayCount}
        </span>
        <ChevronDown
          size={13}
          className={cn(
            "text-slate-400 transition-transform duration-150 shrink-0 ml-1",
            isOpen && "rotate-180 text-brand-600",
          )}
          aria-hidden="true"
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="listbox"
            aria-label={ariaLabel ?? t("academic:actions.select")}
            data-dialog-owner={dialogOwner}
            onKeyDown={handleMenuKeyDown}
            className={cn(
              // Above the modal overlay (z-[9999]) so a list opened inside a dialog is visible.
              "fixed z-[10000] max-h-64 w-max max-w-[min(100vw-32px,320px)] overflow-y-auto rounded-xl border border-slate-200/90 bg-white p-1 shadow-lg shadow-slate-900/5",
              menuClassName,
            )}
          >
            {options.map((option) => {
              const isSelected = option.value === value;
              const countText =
                option.count !== undefined ? ` (${option.count})` : "";

              return (
                <button
                  key={String(option.value)}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={isSelected}
                  disabled={option.disabled}
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                    buttonRef.current?.focus();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                    isSelected
                      ? "bg-brand-50 text-brand-900 font-semibold"
                      : "text-slate-700 hover:bg-slate-50 hover:text-slate-900",
                    option.disabled &&
                      "opacity-40 cursor-not-allowed hover:bg-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "min-w-0",
                      // Long option text (full-width form lists) wraps to two lines so its tail, such as a count, stays readable.
                      matchTriggerWidth
                        ? "line-clamp-2 [overflow-wrap:anywhere]"
                        : "truncate",
                    )}
                    title={option.label}
                  >
                    {option.label}
                    {countText && (
                      <span
                        className={
                          isSelected
                            ? "text-brand-700 font-normal"
                            : "text-slate-400"
                        }
                      >
                        {countText}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check
                      size={13}
                      className="text-brand-600 shrink-0 font-bold"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
