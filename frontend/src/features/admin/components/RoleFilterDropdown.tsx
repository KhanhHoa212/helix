import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  GraduationCap,
  Layers,
  School,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { USER_ROLES, type UserRole } from "../types";

interface RoleDetail {
  label: string;
  subtitle: string;
  icon: typeof GraduationCap;
}

interface RoleFilterDropdownProps {
  value: UserRole | "";
  onChange: (role: UserRole | "") => void;
}

export function RoleFilterDropdown({
  value,
  onChange,
}: RoleFilterDropdownProps) {
  const { t } = useTranslation("admin");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const roleConfig: Record<UserRole, RoleDetail> = {
    Student: {
      label: t("dropdowns.roleLabels.student"),
      subtitle: t("dropdowns.roleDescriptions.student"),
      icon: GraduationCap,
    },
    Mentor: {
      label: t("dropdowns.roleLabels.mentor"),
      subtitle: t("dropdowns.roleDescriptions.mentor"),
      icon: UserCheck,
    },
    Coordinator: {
      label: t("dropdowns.roleLabels.coordinator"),
      subtitle: t("dropdowns.roleDescriptions.coordinator"),
      icon: Layers,
    },
    Admin: {
      label: t("dropdowns.roleLabels.admin"),
      subtitle: t("dropdowns.roleDescriptions.admin"),
      icon: ShieldCheck,
    },
    HopeSchoolRepresentative: {
      label: t("dropdowns.roleLabels.hopeRep"),
      subtitle: t("dropdowns.roleDescriptions.hopeRep"),
      icon: School,
    },
  };

  const selectedRole = value ? roleConfig[value] : null;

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

  const handleSelect = (role: UserRole | "") => {
    onChange(role);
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
        aria-label={t("dropdowns.filterByRole")}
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
          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate max-w-[130px]">
            {selectedRole ? selectedRole.label : t("dropdowns.allRoles")}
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
          aria-label={t("dropdowns.clearRoleFilter")}
          title={t("dropdowns.clearRoleFilter")}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate-200/80 text-slate-500 hover:text-slate-700 transition-colors"
        >
          <X className="w-3 h-3 stroke-[2.5]" />
        </button>
      )}

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-50 w-64 rounded-xl border border-slate-200 bg-white shadow-lg p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t("dropdowns.filterByRole")}
          </div>

          {/* Option: All Roles */}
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
              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="text-xs text-slate-900">
                {t("dropdowns.allRoles")}
              </div>
            </div>

            {value === "" && (
              <Check className="w-3.5 h-3.5 text-brand-600 shrink-0 ml-2" />
            )}
          </button>

          {/* Role Options */}
          {USER_ROLES.map((roleKey) => {
            const role = roleConfig[roleKey];
            const RoleIcon = role.icon;
            const isSelected = roleKey === value;

            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => handleSelect(roleKey)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                  isSelected
                    ? "bg-brand-50 text-brand-900 font-medium"
                    : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RoleIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs text-slate-900 truncate">
                      {role.label}
                    </div>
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

export default RoleFilterDropdown;
