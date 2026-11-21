import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/shared/utils";

export interface FilterDropdownOption<T extends string | number> {
  value: T;
  label: string;
  icon?: ReactNode;
  dotColor?: string;
}

export interface FilterDropdownProps<T extends string | number> {
  id?: string;
  label?: string;
  value: T;
  options: FilterDropdownOption<T>[];
  onChange: (value: T) => void;
  leadingIcon?: ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  menuWidth?: string;
}

export function FilterDropdown<T extends string | number>({
  id,
  label,
  value,
  options,
  onChange,
  leadingIcon,
  className,
  align = "center",
  menuWidth,
}: FilterDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption =
    options.find((opt) => opt.value === value) || options[0];

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (val: T) => {
    onChange(val);
    setIsOpen(false);
  };

  return (
    <div
      className={cn("inline-flex items-center gap-1.5", className)}
      ref={containerRef}
    >
      {label && (
        <span className="text-xs font-bold text-slate-600 shrink-0 select-none">
          {label}
        </span>
      )}

      {/* Anchor wrapper for button and popover */}
      <div className="relative">
        <button
          type="button"
          id={id}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          className={cn(
            "inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-white border transition-all select-none",
            isOpen
              ? "border-purple-500 ring-2 ring-purple-500/20 shadow-sm text-slate-900"
              : "border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/70",
          )}
        >
          <div className="flex items-center gap-1.5 truncate">
            {leadingIcon}
            {selectedOption?.icon}
            <span className="truncate">
              {selectedOption?.label ?? String(value)}
            </span>
          </div>
          <ChevronDown
            className={cn(
              "w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ml-1",
              isOpen && "transform rotate-180 text-purple-600",
            )}
          />
        </button>

        {/* Popover Menu: perfectly aligned beneath the button */}
        {isOpen && (
          <div
            role="listbox"
            className={cn(
              "absolute top-full mt-1.5 z-50 p-1.5 bg-white rounded-2xl border border-slate-200/90 shadow-xl shadow-slate-900/10 animate-in fade-in-0 zoom-in-95 duration-100 max-w-[calc(100vw-24px)]",
              menuWidth ?? "min-w-full",
              align === "right"
                ? "right-0"
                : align === "left"
                  ? "left-0"
                  : "left-1/2 -translate-x-1/2",
            )}
          >
            <div className="space-y-0.5">
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <button
                    key={String(option.value)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(option.value)}
                    className={cn(
                      "w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors text-left",
                      isSelected
                        ? "bg-purple-50 text-purple-900 font-bold"
                        : "text-slate-700 hover:bg-slate-50 hover:text-slate-900",
                    )}
                  >
                    <div className="flex items-center gap-2 truncate">
                      {option.dotColor && (
                        <span
                          className={cn(
                            "w-2 h-2 rounded-full shrink-0",
                            option.dotColor,
                          )}
                          aria-hidden="true"
                        />
                      )}
                      {option.icon}
                      <span className="truncate">{option.label}</span>
                    </div>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-purple-600 shrink-0 font-bold" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
