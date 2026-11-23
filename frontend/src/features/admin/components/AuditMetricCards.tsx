import { memo } from "react";
import {
  Activity,
  ShieldAlert,
  ToggleRight,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/utils";
import { useTranslation } from "@/shared/i18n";
import { useAuditActionStats } from "@/features/admin/hooks/useAuditLogs";

interface AuditMetricCardsProps {
  totalCount?: number;
  selectedAction?: string;
  onSelectAction?: (action: string) => void;
  isLoading?: boolean;
}

interface CardItem {
  id: string;
  label: string;
  actionKey: string;
  value: number | undefined;
  note: string;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
  activeBorder: string;
  badgeColor: string;
}

export const AuditMetricCards = memo(function AuditMetricCards({
  totalCount,
  selectedAction = "",
  onSelectAction,
  isLoading = false,
}: AuditMetricCardsProps) {
  const { t } = useTranslation("admin");
  const [roleStats, statusStats, createdStats] = useAuditActionStats();

  const cards: CardItem[] = [
    {
      id: "total",
      label: t("audit.cardTotal"),
      actionKey: "",
      value: totalCount,
      note: t("audit.cardTotalNote"),
      icon: Activity,
      iconBg: "bg-blue-50",
      iconColor: "text-blue-700",
      activeBorder: "border-blue-500 ring-2 ring-blue-500/20",
      badgeColor: "bg-blue-100 text-blue-800",
    },
    {
      id: "role-changed",
      label: t("audit.cardRole"),
      actionKey: "User.RoleChanged",
      value: roleStats.data?.totalCount,
      note: t("audit.cardRoleNote"),
      icon: ShieldAlert,
      iconBg: "bg-purple-50",
      iconColor: "text-purple-700",
      activeBorder: "border-purple-500 ring-2 ring-purple-500/20",
      badgeColor: "bg-purple-100 text-purple-800",
    },
    {
      id: "status-changed",
      label: t("audit.cardStatus"),
      actionKey: "User.StatusChanged",
      value: statusStats.data?.totalCount,
      note: t("audit.cardStatusNote"),
      icon: ToggleRight,
      iconBg: "bg-amber-50",
      iconColor: "text-amber-700",
      activeBorder: "border-amber-500 ring-2 ring-amber-500/20",
      badgeColor: "bg-amber-100 text-amber-800",
    },
    {
      id: "user-created",
      label: t("audit.cardCreated"),
      actionKey: "User.Created",
      value: createdStats.data?.totalCount,
      note: t("audit.cardCreatedNote"),
      icon: UserPlus,
      iconBg: "bg-emerald-50",
      iconColor: "text-emerald-700",
      activeBorder: "border-emerald-500 ring-2 ring-emerald-500/20",
      badgeColor: "bg-emerald-100 text-emerald-800",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 mb-6">
      {cards.map((card) => {
        const Icon = card.icon;
        const isSelected = selectedAction === card.actionKey;
        const isInteractive = Boolean(onSelectAction);

        return (
          <button
            key={card.id}
            type="button"
            disabled={!isInteractive}
            onClick={() => {
              if (onSelectAction) {
                onSelectAction(
                  isSelected && card.actionKey !== "" ? "" : card.actionKey,
                );
              }
            }}
            className={cn(
              "group relative flex flex-col justify-between p-4 rounded-xl border bg-white text-left transition-all duration-200 shadow-xs",
              isInteractive &&
                "cursor-pointer hover:shadow-md hover:-translate-y-0.5",
              isSelected
                ? card.activeBorder
                : "border-line hover:border-slate-300",
            )}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <span className="text-xs font-bold text-ink-muted leading-tight">
                {card.label}
              </span>
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-transform duration-200 group-hover:scale-105",
                  card.iconBg,
                  card.iconColor,
                )}
                aria-hidden="true"
              >
                <Icon size={18} />
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 mt-auto">
              <span className="text-2xl font-black tracking-tight text-ink font-sans">
                {isLoading ||
                (card.value === undefined && card.actionKey !== "") ? (
                  <span className="inline-block h-7 w-12 animate-pulse rounded bg-slate-200/80" />
                ) : (
                  (card.value?.toLocaleString() ?? "0")
                )}
              </span>
              <span className="text-[11px] font-medium text-ink-subtle truncate max-w-[140px]">
                {card.note}
              </span>
            </div>

            {isSelected && (
              <span className="absolute -top-2 right-3 rounded-full bg-slate-900 text-white px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide shadow-xs">
                {t("audit.activeFilteredBadge", { defaultValue: "Filtered" })}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});
