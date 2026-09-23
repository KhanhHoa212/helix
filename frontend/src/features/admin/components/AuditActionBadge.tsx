import { memo } from "react";
import {
  Activity,
  Download,
  FileEdit,
  Mail,
  ShieldAlert,
  ToggleRight,
  Upload,
  UserPlus,
} from "lucide-react";
import { cn } from "@/shared/utils";
import { formatAuditAction } from "@/features/admin/utils/auditDisplay";

interface AuditActionBadgeProps {
  action: string;
  className?: string;
  showIcon?: boolean;
}

interface ActionConfig {
  label: string;
  className: string;
  icon: typeof Activity;
  iconColor: string;
}

const ACTION_CONFIGS: Record<string, ActionConfig> = {
  "User.Created": {
    label: "Create account",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: UserPlus,
    iconColor: "text-emerald-600",
  },
  "User.RoleChanged": {
    label: "Change role",
    className: "bg-purple-50 text-purple-700 border-purple-200/90",
    icon: ShieldAlert,
    iconColor: "text-purple-600",
  },
  "User.StatusChanged": {
    label: "Change status",
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: ToggleRight,
    iconColor: "text-amber-600",
  },
  "User.Updated": {
    label: "Update info",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "User.BulkImported": {
    label: "Bulk import",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Upload,
    iconColor: "text-blue-600",
  },
  "User.ActivationResent": {
    label: "Resend activation",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: Mail,
    iconColor: "text-indigo-600",
  },
  "Audit.Exported": {
    label: "Export report",
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Download,
    iconColor: "text-teal-600",
  },
};

const DEFAULT_CONFIG: ActionConfig = {
  label: "System action",
  className: "bg-slate-100 text-slate-700 border-slate-200",
  icon: Activity,
  iconColor: "text-slate-500",
};

export const AuditActionBadge = memo(function AuditActionBadge({
  action,
  className,
  showIcon = true,
}: AuditActionBadgeProps) {
  const config = ACTION_CONFIGS[action] ?? {
    ...DEFAULT_CONFIG,
    label: formatAuditAction(action),
  };
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shadow-xs transition-colors select-none",
        config.className,
        className,
      )}
    >
      {showIcon ? (
        <Icon className={cn("w-3.5 h-3.5 shrink-0", config.iconColor)} aria-hidden="true" />
      ) : null}
      <span className="truncate">{config.label}</span>
    </span>
  );
});
