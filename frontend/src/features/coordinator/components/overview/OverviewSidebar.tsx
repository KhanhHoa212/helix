import { Link } from "react-router-dom";
import {
  Plus,
  CalendarDays,
  Activity,
  FileEdit,
  ArrowRight,
  TrendingUp,
  GraduationCap,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CoordinatorOverview } from "@/features/coordinator/types";

export function OverviewSidebar({
  overview,
  onCreateProgram,
}: {
  overview: CoordinatorOverview | null | undefined;
  onCreateProgram: () => void;
}) {
  const prepItems = overview?.preparation || [];
  const prepCount = overview?.preparationClassesCount || 0;

  return (
    <div className="space-y-6">
      {/* 1. Quick Actions Command Deck */}
      <section
        aria-label="Quick operations"
        className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
      >
        <h2 className="text-base font-bold tracking-tight text-brand-950">
          Quick Workflows
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Frequently accessed management workspaces.
        </p>

        <div className="mt-4 space-y-2.5">
          {/* Primary Create Button */}
          <button
            type="button"
            onClick={onCreateProgram}
            className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-brand-700 to-brand-800 px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:from-brand-600 hover:to-brand-700 active:scale-[0.99] focus-visible:outline-brand-600"
          >
            <span className="flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded-lg bg-white/20 text-white">
                <Plus size={15} />
              </span>
              <span className="font-bold">Create new program</span>
            </span>
            <ArrowRight size={14} className="text-white/70" />
          </button>

          {/* Action 2: Timetable */}
          <Link
            to={coordinatorRoutes.sessions}
            className="group flex w-full items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 text-xs transition hover:border-brand-300 hover:bg-white hover:shadow-2xs focus-visible:outline-brand-600"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-sky-50 text-sky-700 ring-1 ring-sky-700/10 transition group-hover:bg-sky-100">
                <CalendarDays size={16} />
              </span>
              <div>
                <strong className="block font-bold text-slate-900 group-hover:text-brand-950">
                  Weekly Timetable
                </strong>
                <span className="text-[11px] text-slate-500">
                  Room links &amp; live slots
                </span>
              </div>
            </div>
            <ArrowRight
              size={13}
              className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700"
            />
          </Link>

          {/* Action 3: Monitoring */}
          <Link
            to={coordinatorRoutes.monitoring}
            className="group flex w-full items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 text-xs transition hover:border-brand-300 hover:bg-white hover:shadow-2xs focus-visible:outline-brand-600"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-700/10 transition group-hover:bg-indigo-100">
                <Activity size={16} />
              </span>
              <div>
                <strong className="block font-bold text-slate-900 group-hover:text-brand-950">
                  Monitoring Workspace
                </strong>
                <span className="text-[11px] text-slate-500">
                  Academic health &amp; workload
                </span>
              </div>
            </div>
            <ArrowRight
              size={13}
              className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700"
            />
          </Link>

          {/* Action 4: Classes Directory */}
          <Link
            to={coordinatorRoutes.classes}
            className="group flex w-full items-center justify-between rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 text-xs transition hover:border-brand-300 hover:bg-white hover:shadow-2xs focus-visible:outline-brand-600"
          >
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-700/10 transition group-hover:bg-emerald-100">
                <GraduationCap size={16} />
              </span>
              <div>
                <strong className="block font-bold text-slate-900 group-hover:text-brand-950">
                  Active Classes
                </strong>
                <span className="text-[11px] text-slate-500">
                  Rosters &amp; students
                </span>
              </div>
            </div>
            <ArrowRight
              size={13}
              className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700"
            />
          </Link>
        </div>
      </section>

      {/* 2. Program Preparation (Draft classes) */}
      <section
        aria-label="Program preparation"
        className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-700/10">
              <FileEdit size={15} aria-hidden="true" />
            </span>
            <h2 className="text-sm font-bold tracking-tight text-brand-950">
              Cycle Preparation
            </h2>
          </div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
            {prepCount} in draft
          </span>
        </div>

        <p className="mt-1.5 text-xs text-slate-500">
          Classes under draft programs. Finalize before active launch.
        </p>

        {prepItems.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
            No draft classes currently in preparation.
          </p>
        ) : (
          <div className="mt-3.5 divide-y divide-slate-100">
            {prepItems.slice(0, 3).map((item) => (
              <div key={item.classId} className="py-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`${coordinatorRoutes.classSetup(item.classId)}#${
                      item.missingMentor
                        ? "mentor"
                        : item.missingPeriod
                          ? "period"
                          : "schedule"
                    }`}
                    className="font-bold text-slate-900 hover:text-brand-700 hover:underline line-clamp-1"
                  >
                    {item.className}
                  </Link>
                  <span className="shrink-0 text-[11px] text-brand-700 font-semibold hover:underline">
                    Setup →
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {item.programName}
                </p>
              </div>
            ))}

            <div className="pt-2.5">
              <Link
                to={coordinatorRoutes.programs}
                className="text-xs font-semibold text-brand-700 hover:underline block text-right"
              >
                View all programs →
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* 3. Deep Monitoring Teaser Banner */}
      <section
        aria-label="Monitoring analytics banner"
        className="rounded-[22px] border border-brand-900/30 bg-gradient-to-br from-brand-950 via-brand-900 to-indigo-950 p-5 sm:p-6 text-white shadow-md relative overflow-hidden"
      >
        <div className="flex items-start gap-3.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-brand-200 ring-1 ring-white/20">
            <TrendingUp size={18} />
          </span>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-200">
              Academic Intelligence
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Need attendance trends, assignment completion rates, or mentor
              grading queue analysis?
            </p>
            <Link
              to={coordinatorRoutes.monitoring}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 hover:text-white"
            >
              <span>Explore Monitoring</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
