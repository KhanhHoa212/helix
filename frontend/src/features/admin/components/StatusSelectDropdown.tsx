import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { type UserStatus } from "../types";

interface StatusSelectDropdownProps {
  value: UserStatus;
  onChange: (status: UserStatus) => void;
  disabled?: boolean;
  error?: string;
}

export function StatusSelectDropdown({
  value,
  onChange,
  disabled = false,
  error,
}: StatusSelectDropdownProps) {
  const { t } = useTranslation("common");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const statuses: { value: UserStatus; label: string; dotClass: string }[] = [
    {
      value: "Active",
      label: t("status.active", { defaultValue: "Active" }),
      dotClass: "bg-emerald-500",
    },
    {
      value: "Pending",
      label: t("status.pending", { defaultValue: "Pending" }),
      dotClass: "bg-amber-500",
    },
    {
      value: "Inactive",
      label: t("status.inactive", { defaultValue: "Inactive" }),
      dotClass: "bg-slate-400",
    },
  ];

  const currentStatus = statuses.find((s) => s.value === value) || statuses[0];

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

  const handleSelect = (status: UserStatus) => {
    if (disabled) return;
    onChange(status);
    setIsOpen(false);
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full h-11 px-3.5 rounded-xl border bg-white flex items-center justify-between text-left transition-all ${
          disabled
            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
            : isOpen
              ? "border-brand-600 ring-2 ring-brand-500/15"
              : "border-slate-300 hover:border-slate-400"
        } ${error ? "border-red-400 ring-2 ring-red-400/15" : ""}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${currentStatus.dotClass}`}
          />
          <span className="truncate text-sm font-medium text-slate-800">
            {currentStatus.label}
          </span>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-180 text-brand-600" : ""
          }`}
        />
      </button>

      {/* Clean Single-Line Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-xl border border-slate-200 bg-white shadow-lg p-1 animate-in fade-in zoom-in-95 duration-100">
          {statuses.map(({ value: statusKey, label, dotClass }) => {
            const isSelected = statusKey === value;

            return (
              <button
                key={statusKey}
                type="button"
                onClick={() => handleSelect(statusKey)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isSelected
                    ? "bg-brand-50 text-brand-700 font-semibold"
                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                  />
                  <span>{label}</span>
                </div>

                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
