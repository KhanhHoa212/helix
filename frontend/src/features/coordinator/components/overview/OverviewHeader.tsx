import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { vietnamHour } from "@/shared/utils/vietnamTime";

export function OverviewHeader({
  userName,
  asOf: _asOf,
  attentionCount,
  sessionsToday,
  statusKnown = true,
  statusLoading = false,
  operationalClassesCount,
  refreshing,
  onRefresh,
  onCreateProgram,
}: {
  userName?: string;
  asOf?: string;
  attentionCount: number;
  sessionsToday: number;
  statusKnown?: boolean;
  statusLoading?: boolean;
  operationalClassesCount?: number;
  refreshing: boolean;
  onRefresh: () => void;
  onCreateProgram?: () => void;
}) {
  const { t } = useTranslation();

  const hour = vietnamHour();
  const greeting =
    hour < 12
      ? t("overview:greeting.morning")
      : hour < 18
        ? t("overview:greeting.afternoon")
        : t("overview:greeting.evening");

  const displayName = userName?.trim() || t("academic:programs.coordinator");

  const sessionSummary = !statusKnown
    ? statusLoading
      ? t("overview:checking")
      : t("overview:unavailable")
    : sessionsToday > 0
      ? t("overview:sessionsToday", { count: sessionsToday })
      : t("overview:noToday");

  const readinessSummary = !statusKnown
    ? null
    : attentionCount > 0
      ? t("overview:needAttention", { count: attentionCount })
      : operationalClassesCount === 0
        ? t("overview:noOperational")
        : t("overview:noGaps");

  return (
    <section
      aria-labelledby="coordinator-dashboard-title"
      aria-busy={refreshing}
      className="relative overflow-hidden rounded-2xl border border-line bg-brand-900"
    >
      {/* Full-bleed photo + single continuous theme-aware scrim — zero split seam across all 4 themes */}
      <img
        src="/assets/roles/coordinator-dashboard.jpg"
        alt={t("overview:heroAlt")}
        decoding="async"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[78%_28%]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-slate-950/60 sm:hidden"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-brand-900 from-30% via-brand-900/80 via-52% to-transparent sm:block"
      />

      <div className="relative z-10 flex min-h-[176px] flex-col justify-center gap-3 px-6 py-5 sm:min-h-[196px] sm:px-8 sm:py-6">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-brand-100">
          <span className="h-px w-5 bg-brand-300" aria-hidden="true" />
          {t("overview:eyebrow")}
        </span>

        <div className="max-w-lg">
          <h1
            id="coordinator-dashboard-title"
            className="m-0 text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl"
          >
            <span className="font-medium text-white/80">{greeting}, </span>
            <span>{displayName}</span>
          </h1>
          <p className="mt-1 text-sm text-white/80">
            {sessionSummary}
            {readinessSummary ? ` · ${readinessSummary}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {onCreateProgram ? (
            <Button
              size="sm"
              icon={Plus}
              onClick={onCreateProgram}
              className="h-9 rounded-xl px-3.5"
            >
              {t("overview:newProgram")}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            disabled={refreshing}
            onClick={onRefresh}
            className="h-9 rounded-xl px-3 text-white/90 hover:bg-white/15 hover:text-white"
          >
            {refreshing ? t("overview:refreshing") : t("overview:refresh")}
          </Button>
        </div>
      </div>
    </section>
  );
}
