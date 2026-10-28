import { vietnamHour } from "@/shared/utils/vietnamTime";
import { useTranslation } from "@/shared/i18n";
import { RefreshCw, CheckCircle2, AlertTriangle, Plus } from "lucide-react";
import { Button } from "@/components/ui";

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
  const firstName = userName ? userName.trim().split(" ").pop() : "";

  const hour = vietnamHour();
  const greeting =
    hour < 12
      ? t("overview:greeting.morning")
      : hour < 18
        ? t("overview:greeting.afternoon")
        : t("overview:greeting.evening");

  const hasIssues = attentionCount > 0;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_16px_rgb(6,43,74,0.05)]">
      {/* Decorative left accent stripe */}
      <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-brand-500 to-brand-700 rounded-l-2xl" />

      {/* Subtle background texture */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(239_246_255_/_0.6)_0%,_transparent_65%)] pointer-events-none" />

      <div className="relative flex flex-col gap-5 px-7 py-5 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Greeting block */}
        <div className="min-w-0">
          {/* Eyebrow label */}
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-brand-600/80">
            {t("overview:eyebrow")}
          </p>

          {/* Headline greeting */}
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
            {greeting}
            {firstName ? (
              <>
                , <span className="text-brand-700">{firstName}</span>
              </>
            ) : (
              ""
            )}
          </h1>

          {/* Operational pulse row */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {/* Sessions pulse */}
            <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
              <span className="relative flex h-2 w-2 shrink-0">
                <span
                  className={`absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping ${
                    sessionsToday > 0 ? "bg-emerald-400" : "bg-slate-300"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    sessionsToday > 0 ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
              </span>
              <span className="font-medium">
                {!statusKnown
                  ? statusLoading
                    ? t("overview:checking")
                    : t("overview:unavailable")
                  : sessionsToday > 0
                    ? t("overview:sessionsToday", { count: sessionsToday })
                    : t("overview:noToday")}
              </span>
            </span>

            {/* Divider */}
            <span
              className="hidden text-slate-200 sm:inline"
              aria-hidden="true"
            >
              |
            </span>

            {/* Setup health indicator */}
            {!statusKnown ? null : hasIssues ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                {t("overview:needAttention", { count: attentionCount })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                {operationalClassesCount === 0
                  ? t("overview:noOperational")
                  : t("overview:noGaps")}
              </span>
            )}
          </div>
        </div>

        {/* Right: CTA cluster */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            disabled={refreshing}
            onClick={onRefresh}
            className={`rounded-xl border-slate-200 bg-white/80 shadow-2xs hover:border-brand-300 hover:bg-white transition-all ${
              refreshing ? "opacity-60" : ""
            }`}
          >
            {refreshing ? t("overview:refreshing") : t("overview:refresh")}
          </Button>

          {onCreateProgram && (
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={onCreateProgram}
              className="rounded-xl shadow-sm transition-all hover:shadow-md hover:-translate-y-px active:translate-y-0 active:shadow-xs"
            >
              <span>{t("overview:newProgram")}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
