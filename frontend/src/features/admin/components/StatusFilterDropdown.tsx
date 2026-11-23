import { useEffect, useRef, useState } from "react";
import { Activity, Check, ChevronDown, X } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { USER_STATUSES, type UserStatus } from "../types";

interface StatusDetail {
  label: string;
  dotClass: string;
}

interface StatusFilterDropdownProps {
  value: UserStatus | "";
  onChange: (status: UserStatus | "") => void;
}

export function StatusFilterDropdown({
  value,
  onChange,
}: StatusFilterDropdownProps) {
  const { t } = useTranslation(["admin", "common"]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const statusConfig: Record<UserStatus, StatusDetail> = {
    Active: {
      label: t("common:status.active", { defaultValue: "Active" }),
      dotClass: "bg-emerald-500",
    },
    Pending: {
      label: t("common:status.pending", { defaultValue: "Pending" }),
      dotClass: "bg-amber-500",
    },
    Inactive: {
      label: t("common:status.inactive", { defaultValue: "Inactive" }),
      dotClass: "bg-slate-400",
    },
  };

  const selectedStatus = value ? statusConfig[value] : null;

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

  const handleSelect = (status: UserStatus | "") => {
    onChange(status);
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange("");
    setIsOpen(false);
  };

  return (
    <div className="relative inline-flex items-center text-left" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={t("admin:dropdowns.filterByStatus")}
        className={`group flex items-center gap-2 h-[38px] pl-2.5 ${
          value ? "pr-7" : "pr-2.5"
        } rounded-md border text-xs transition-colors shadow-2xs ${
          value
            ? "bg-slate-50 border-slate-300 text-slate-900 font-medium"
            : isOpen
              ? "bg-white border-brand-500 ring-2 ring-brand-500/15 text-slate-800"
              : "bg-white border-line text-ink hover:border-slate-400 hover:bg-slate-50/60"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {selectedStatus ? (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${selectedStatus.dotClass}`}
            />
          ) : (
            <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}

          <span className="truncate max-w-[130px]">
            {selectedStatus
              ? selectedStatus.label
              : t("admin:dropdowns.allStatus")}
          </span>
        </div>

        {!value && (
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
              isOpen ? "rotate-180 text-brand-600" : ""
            }`}
          />
        )}
      </button>

      {value && (
        <button
          type="button"
          onClick={handleClear}
          aria-label={t("admin:dropdowns.clearStatusFilter")}
          title={t("admin:dropdowns.clearStatusFilter")}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-700 transition-colors"
        >
          <X className="w-3 h-3 stroke-[2.5]" />
        </button>
      )}

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-50 w-52 rounded-xl border border-slate-200 bg-white shadow-lg p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t("admin:dropdowns.filterByStatus")}
          </div>

          {/* Option: All Statuses */}
          <button
            type="button"
            onClick={() => handleSelect("")}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
              value === ""
                ? "bg-brand-50 text-brand-900 font-medium"
                : "hover:bg-slate-50 text-slate-700"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="text-xs text-slate-900">
                {t("admin:dropdowns.allStatus")}
              </div>
            </div>

            {value === "" && (
              <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 ml-2" />
            )}
          </button>

          {/* Status Options */}
          {USER_STATUSES.map((statusKey) => {
            const status = statusConfig[statusKey];
            const isSelected = statusKey === value;

            return (
              <button
                key={statusKey}
                type="button"
                onClick={() => handleSelect(statusKey)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  isSelected
                    ? "bg-brand-50 text-brand-900 font-medium"
                    : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${status.dotClass}`}
                  />
                  <div className="text-xs text-slate-900 truncate">
                    {status.label}
                  </div>
                </div>

                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 ml-2" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
