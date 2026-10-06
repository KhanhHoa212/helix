import { Link } from "react-router-dom";
import {
  Layers,
  GraduationCap,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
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
  const value = data;

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading overview indicators"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="min-h-[128px] rounded-[20px] border border-slate-200/60 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 rounded-md bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-9 w-9 rounded-xl bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-4 h-8 w-16 rounded-md bg-slate-100 motion-safe:animate-pulse" />
            <div className="mt-2 h-3.5 w-28 rounded-md bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (!value) return null;

  const attentionCount =
    value.classesNeedingSetupCount - value.preparationClassesCount;
  const hasAttention = attentionCount > 0;

  return (
    <div
      aria-label="Key operational indicators"
      className="grid grid-cols-2 gap-4 lg:grid-cols-4"
    >
      {/* 1. Active Programs */}
      <Link
        to={coordinatorRoutes.programs}
        className="group relative flex min-w-0 min-h-[128px] flex-col justify-between overflow-hidden rounded-[20px] border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-md focus-visible:outline-brand-600"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Active Programs
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-700/10 transition-colors group-hover:bg-brand-100">
            <Layers size={17} aria-hidden="true" />
          </span>
        </div>
        <div className="mt-3">
          <strong className="block text-3xl font-extrabold tracking-tight tabular-nums text-brand-950">
            {value.activeProgramsCount}
          </strong>
          <p className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate">
              {value.draftProgramsCount > 0
                ? `${value.draftProgramsCount} draft in prep`
                : "All programs active"}
            </span>
            <ArrowRight
              size={13}
              className="text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          </p>
        </div>
      </Link>

      {/* 2. Operational Classes */}
      <Link
        to={coordinatorRoutes.classes}
        className="group relative flex min-w-0 min-h-[128px] flex-col justify-between overflow-hidden rounded-[20px] border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md focus-visible:outline-brand-600"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Active Classes
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-700/10 transition-colors group-hover:bg-emerald-100">
            <GraduationCap size={18} aria-hidden="true" />
          </span>
        </div>
        <div className="mt-3">
          <strong className="block text-3xl font-extrabold tracking-tight tabular-nums text-brand-950">
            {value.operationalClassesCount}
          </strong>
          <p className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate">Upcoming &amp; in progress</span>
            <ArrowRight
              size={13}
              className="text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          </p>
        </div>
      </Link>

      {/* 3. Sessions Today */}
      <Link
        to={coordinatorRoutes.sessions}
        className="group relative flex min-w-0 min-h-[128px] flex-col justify-between overflow-hidden rounded-[20px] border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgb(6,43,74,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-400 hover:shadow-md focus-visible:outline-brand-600"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Today's Sessions
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-700/10 transition-colors group-hover:bg-sky-100">
            <CalendarDays size={17} aria-hidden="true" />
          </span>
        </div>
        <div className="mt-3">
          <strong className="block text-3xl font-extrabold tracking-tight tabular-nums text-brand-950">
            {value.sessionsToday}
          </strong>
          <p className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span className="truncate">
              {value.sessionsThisWeek} scheduled this week
            </span>
            <ArrowRight
              size={13}
              className="text-slate-400 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          </p>
        </div>
      </Link>

      {/* 4. Needs Attention */}
      <button
        type="button"
        onClick={onScrollToActionCenter}
        className={`group relative flex min-w-0 min-h-[128px] flex-col justify-between overflow-hidden rounded-[20px] border text-left p-5 shadow-[0_2px_12px_rgb(6,43,74,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-brand-600 ${
          hasAttention
            ? "border-amber-300 bg-gradient-to-br from-amber-50/60 via-amber-50/20 to-white hover:border-amber-400 hover:shadow-amber-100/50"
            : "border-slate-200/90 bg-white hover:border-emerald-300"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <span
            className={`text-[11px] font-bold uppercase tracking-wider ${
              hasAttention ? "text-amber-800" : "text-slate-500"
            }`}
          >
            Needs Attention
          </span>
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${
              hasAttention
                ? "bg-amber-100 text-amber-800 ring-1 ring-amber-800/15 group-hover:bg-amber-200/80"
                : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-700/10"
            }`}
          >
            {hasAttention ? (
              <AlertTriangle size={17} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={17} aria-hidden="true" />
            )}
          </span>
        </div>
        <div className="mt-3">
          <strong
            className={`block text-3xl font-extrabold tracking-tight tabular-nums ${
              hasAttention ? "text-amber-950" : "text-emerald-700"
            }`}
          >
            {attentionCount}
          </strong>
          <p
            className={`mt-1 flex items-center justify-between text-xs ${
              hasAttention ? "font-semibold text-amber-800" : "text-slate-500"
            }`}
          >
            <span className="truncate">
              {hasAttention
                ? "Setup blockers to resolve"
                : "All classes configured"}
            </span>
            <ArrowRight
              size={13}
              className="opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          </p>
        </div>
      </button>
    </div>
  );
}
