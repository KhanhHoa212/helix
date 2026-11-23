import { memo } from "react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import {
  USER_ROLE_LABELS,
  USER_STATUS_LABELS,
  type UserRole,
  type UserStatus,
} from "../types";

const ROLE_STYLES: Record<UserRole, string> = {
  Admin: "bg-purple-50 text-purple-700 border-purple-200",
  Coordinator: "bg-sky-50 text-sky-700 border-sky-200",
  Mentor: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Student: "bg-amber-50 text-amber-700 border-amber-200",
  HopeSchoolRepresentative: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

const STATUS_STYLES: Record<UserStatus, string> = {
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Inactive: "bg-slate-100 text-slate-600 border-slate-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
};

const STATUS_DOT: Record<UserStatus, string> = {
  Active: "bg-emerald-500",
  Inactive: "bg-slate-400",
  Pending: "bg-amber-500",
};

interface BadgeProps {
  className?: string;
}

export const UserRoleBadge = memo(function UserRoleBadge({
  role,
  className,
}: BadgeProps & { role: UserRole }) {
  const { t } = useTranslation("common");

  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        ROLE_STYLES[role],
        className,
      )}
    >
      {t(`roles.${role}`, { defaultValue: USER_ROLE_LABELS[role] })}
    </span>
  );
});

export const UserStatusBadge = memo(function UserStatusBadge({
  status,
  className,
}: BadgeProps & { status: UserStatus }) {
  const { t } = useTranslation("common");
  const statusKey =
    status === "Active"
      ? "active"
      : status === "Inactive"
        ? "inactive"
        : "pending";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        STATUS_STYLES[status],
        className,
      )}
    >
      <span
        className={cn("w-1.5 h-1.5 rounded-full", STATUS_DOT[status])}
        aria-hidden="true"
      />
      {t(`status.${statusKey}`, { defaultValue: USER_STATUS_LABELS[status] })}
    </span>
  );
});
