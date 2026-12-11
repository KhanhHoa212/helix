import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { Link } from "react-router-dom";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import { cn } from "@/shared/utils/cn";

export function OverviewKpiCards({
  data,
  loading = false,
  onScrollToActionCenter,
}: {
  data: CoordinatorOverview | null | undefined;
  loading?: boolean;
  onScrollToActionCenter?: () => void;
}) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <div
        role="status"
        aria-label={t("overview:loadingIndicators")}
        className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2 p-4 sm:px-5 sm:py-4">
            <div className="h-3 w-24 rounded bg-surface-muted motion-safe:animate-pulse" />
            <div className="h-7 w-12 rounded bg-surface-muted motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (!data) return null;

  const value = data;
  const attentionCount =
    value.classesNeedingSetupCount - value.preparationClassesCount;
  const hasAttention = attentionCount > 0;

  const cellClass =
    "group flex min-w-0 flex-col justify-center px-5 py-4 text-left no-underline transition-colors hover:bg-surface-hover/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-600";

  return (
    <div
      aria-label={t("overview:indicators")}
      className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0"
    >
      {/* 1. Active Programs */}
      <Link
        to={coordinatorRoutes.programs}
        className={cn(cellClass, "border-r border-line lg:border-r-0")}
      >
        <span className="truncate text-xs font-medium text-ink-muted">
          {t("overview:activePrograms")}
        </span>
        <div className="mt-1.5 flex items-baseline gap-2">
          <strong className="text-2xl font-bold leading-none tabular-nums text-ink">
            {formatNumber(value.activeProgramsCount)}
          </strong>
          {value.draftProgramsCount > 0 ? (
            <span className="truncate text-xs text-ink-subtle">
              {t("overview:draftCount", { count: value.draftProgramsCount })}
            </span>
          ) : null}
        </div>
      </Link>

      {/* 2. Operational Classes */}
      <Link to={coordinatorRoutes.classes} className={cellClass}>
        <span className="truncate text-xs font-medium text-ink-muted">
          {t("overview:activeClasses")}
        </span>
        <div className="mt-1.5 flex items-baseline gap-2">
          <strong className="text-2xl font-bold leading-none tabular-nums text-ink">
            {formatNumber(value.operationalClassesCount)}
          </strong>
          <span className="truncate text-xs text-ink-subtle tabular-nums">
            {formatNumber(value.assignedClassesCount)}/
            {formatNumber(value.operationalClassesCount)}{" "}
            {t("academic:fields.mentor").toLowerCase()}
          </span>
        </div>
      </Link>

      {/* 3. Sessions Today */}
      <Link
        to={coordinatorRoutes.sessions}
        className={cn(cellClass, "border-r border-line lg:border-r-0")}
      >
        <span className="truncate text-xs font-medium text-ink-muted">
          {t("overview:todaySessions")}
        </span>
        <div className="mt-1.5 flex items-baseline gap-2">
          <strong
            className={cn(
              "text-2xl font-bold leading-none tabular-nums",
              value.sessionsToday === 0 ? "text-ink-subtle" : "text-ink",
            )}
          >
            {formatNumber(value.sessionsToday)}
          </strong>
          <span className="truncate text-xs text-ink-subtle">
            {t("overview:weekSessions", { count: value.sessionsThisWeek })}
          </span>
        </div>
      </Link>

      {/* 4. Needs Attention */}
      <button
        type="button"
        onClick={onScrollToActionCenter}
        className={cn(cellClass, "cursor-pointer")}
      >
        <span className="truncate text-xs font-medium text-ink-muted">
          {t("overview:needsAttention")}
        </span>
        <div className="mt-1.5 flex items-baseline gap-2">
          <strong
            className={cn(
              "text-2xl font-bold leading-none tabular-nums",
              hasAttention ? "text-amber-700" : "text-emerald-700",
            )}
          >
            {formatNumber(attentionCount)}
          </strong>
          <span
            className={cn(
              "truncate text-xs",
              hasAttention ? "font-medium text-amber-700" : "text-ink-subtle",
            )}
          >
            {hasAttention
              ? t("overview:classesHaveGaps", { count: attentionCount })
              : t("overview:noSetupGaps")}
          </span>
        </div>
      </button>
    </div>
  );
}
