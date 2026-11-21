import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  GraduationCap,
  Layers,
  School,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { type UserRole } from "../types";

interface RoleSelectDropdownProps {
  value: UserRole;
  onChange: (role: UserRole) => void;
  disabled?: boolean;
  error?: string;
}

export function RoleSelectDropdown({
  value,
  onChange,
  disabled = false,
  error,
}: RoleSelectDropdownProps) {
  const { t } = useTranslation("admin");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const roles: {
    value: UserRole;
    label: string;
    icon: typeof GraduationCap;
  }[] = [
    {
      value: "Student",
      label: t("dropdowns.roleLabels.student"),
      icon: GraduationCap,
    },
    {
      value: "Mentor",
      label: t("dropdowns.roleLabels.mentor"),
      icon: UserCheck,
    },
    {
      value: "Coordinator",
      label: t("dropdowns.roleLabels.coordinator"),
      icon: Layers,
    },
    {
      value: "Admin",
      label: t("dropdowns.roleLabels.admin"),
      icon: ShieldCheck,
    },
    {
      value: "HopeSchoolRepresentative",
      label: t("dropdowns.roleLabels.hopeRep"),
      icon: School,
    },
  ];

  const currentRole = roles.find((r) => r.value === value) || roles[0];
  const CurrentIcon = currentRole.icon;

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

  const handleSelect = (role: UserRole) => {
    if (disabled) return;
    onChange(role);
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
          <CurrentIcon className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="truncate text-sm font-medium text-slate-800">
            {currentRole.label}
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
          {roles.map(({ value: roleKey, label, icon: RoleIcon }) => {
            const isSelected = roleKey === value;

            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => handleSelect(roleKey)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isSelected
                    ? "bg-brand-50 text-brand-700 font-semibold"
                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <RoleIcon
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? "text-brand-600" : "text-slate-400"
                    }`}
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

export default RoleSelectDropdown;
