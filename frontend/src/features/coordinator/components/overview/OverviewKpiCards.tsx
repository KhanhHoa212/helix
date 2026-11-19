import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { Link } from "react-router-dom";
import {
  Layers,
  GraduationCap,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CoordinatorOverview } from "@/features/coordinator/types";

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
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="min-h-[140px] rounded-2xl border border-slate-200/60 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-3 w-24 rounded-md bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-5 h-9 w-14 rounded-md bg-slate-100 motion-safe:animate-pulse" />
            <div className="mt-2.5 space-y-1.5">
              <div className="h-3 w-32 rounded-md bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-3 w-20 rounded-md bg-slate-100 motion-safe:animate-pulse" />
            </div>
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

  // Derived: how many operational classes have mentors assigned
  const assignedRatio =
    value.operationalClassesCount > 0
      ? Math.round(
          (value.assignedClassesCount / value.operationalClassesCount) * 100,
        )
      : 100;
  const allAssigned = assignedRatio === 100;

  return (
    <div
      aria-label={t("overview:indicators")}
      className="grid grid-cols-2 gap-4 lg:grid-cols-4"
    >
      {/* ─── 1. Active Programs ─── */}
      <Link
        to={coordinatorRoutes.programs}
        className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus-visible:outline-brand-600"
      >
        {/* Header row: icon + label */}
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-600/10 transition-colors group-hover:bg-brand-100">
            <Layers size={16} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t("overview:activePrograms")}
          </span>
        </div>

        {/* Primary metric */}
        <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
          {formatNumber(value.activeProgramsCount)}
        </strong>

        {/* Secondary context */}
        <div className="mt-2 space-y-0.5 text-xs text-slate-500">
          <p className="font-medium">
            {value.draftProgramsCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                {t("overview:draftCount", { count: value.draftProgramsCount })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {t("overview:noDraftPrograms")}
              </span>
            )}
          </p>
          <p className="text-slate-400">
            {t("overview:totalPrograms", {
              count:
                value.totalProgramsCount == null
                  ? "—"
                  : formatNumber(value.totalProgramsCount),
            })}
          </p>
        </div>

        {/* Bottom accent */}
        <div className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-all group-hover:bg-brand-400" />
      </Link>

      {/* ─── 2. Operational Classes ─── */}
      <Link
        to={coordinatorRoutes.classes}
        className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md focus-visible:outline-brand-600"
      >
        {/* Header row */}
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-700/10 transition-colors group-hover:bg-emerald-100">
            <GraduationCap size={16} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t("overview:activeClasses")}
          </span>
        </div>

        {/* Primary metric */}
        <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
          {formatNumber(value.operationalClassesCount)}
        </strong>

        {/* Secondary context — mentor coverage */}
        <div className="mt-2 space-y-1 text-xs">
          <p className="flex items-center gap-1 font-medium">
            <UserCheck
              size={12}
              className={allAssigned ? "text-emerald-500" : "text-amber-500"}
            />
            <span
              className={allAssigned ? "text-emerald-700" : "text-amber-700"}
            >
              {allAssigned
                ? t("overview:allAssigned")
                : t("overview:mentorCoverage", {
                    assigned: formatNumber(value.assignedClassesCount),
                    total: formatNumber(value.operationalClassesCount),
                  })}
            </span>
          </p>
          <p className="text-slate-400">{t("overview:operationalStates")}</p>
        </div>

        {/* Mentor coverage bar */}
        <div className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-emerald-100 transition-all group-hover:bg-emerald-400" />
      </Link>

      {/* ─── 3. Sessions Today ─── */}
      <Link
        to={coordinatorRoutes.sessions}
        className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md focus-visible:outline-brand-600"
      >
        {/* Header row */}
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700 ring-1 ring-sky-700/10 transition-colors group-hover:bg-sky-100">
            <CalendarDays size={16} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t("overview:todaySessions")}
          </span>
        </div>

        {/* Primary metric */}
        <strong
          className={`mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums ${
            value.sessionsToday === 0 ? "text-slate-400" : "text-slate-900"
          }`}
        >
          {formatNumber(value.sessionsToday)}
        </strong>

        {/* Secondary context */}
        <div className="mt-2 space-y-0.5 text-xs text-slate-500">
          <p className="font-medium text-slate-700">
            {t("overview:weekSessions", { count: value.sessionsThisWeek })}
          </p>
          <p className="text-slate-400">
            {value.sessionsToday === 0
              ? t("overview:noneRunning")
              : t("overview:liveDelivery")}
          </p>
        </div>

        {/* Bottom accent */}
        <div className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-sky-100 transition-all group-hover:bg-sky-400" />
      </Link>

      {/* ─── 4. Needs Attention ─── */}
      <button
        type="button"
        onClick={onScrollToActionCenter}
        className={`group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border text-left p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-brand-600 ${
          hasAttention
            ? "border-amber-200 bg-amber-50/40 hover:border-amber-300"
            : "border-slate-200/80 bg-white hover:border-emerald-300"
        }`}
      >
        {/* Header row */}
        <div className="flex items-center gap-2.5">
          <span
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 transition-colors ${
              hasAttention
                ? "bg-amber-100 text-amber-700 ring-amber-700/15 group-hover:bg-amber-200/70"
                : "bg-emerald-50 text-emerald-700 ring-emerald-700/10 group-hover:bg-emerald-100"
            }`}
          >
            {hasAttention ? (
              <AlertTriangle size={16} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} aria-hidden="true" />
            )}
          </span>
          <span
            className={`text-[11px] font-bold uppercase tracking-wider ${
              hasAttention ? "text-amber-800" : "text-slate-500"
            }`}
          >
            {t("overview:needsAttention")}
          </span>
        </div>

        {/* Primary metric */}
        <strong
          className={`mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums ${
            hasAttention ? "text-amber-900" : "text-emerald-700"
          }`}
        >
          {formatNumber(attentionCount)}
        </strong>

        {/* Secondary context */}
        <div className="mt-2 space-y-0.5 text-xs">
          {hasAttention ? (
            <>
              <p className="font-semibold text-amber-800">
                {t("overview:classesHaveGaps", { count: attentionCount })}
              </p>
              <p className="text-amber-600/70">
                {t("overview:reviewActionCenter")}
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-emerald-700">
                {value.operationalClassesCount === 0
                  ? t("overview:noOperational")
                  : t("overview:noSetupGaps")}
              </p>
              <p className="text-slate-400">{t("overview:checkScope")}</p>
            </>
          )}
        </div>

        {/* Bottom accent */}
        <div
          className={`absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl transition-all ${
            hasAttention
              ? "bg-amber-200 group-hover:bg-amber-400"
              : "bg-emerald-100 group-hover:bg-emerald-400"
          }`}
        />
      </button>
    </div>
  );
}
