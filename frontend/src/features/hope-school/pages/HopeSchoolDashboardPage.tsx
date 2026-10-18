import { useQuery } from "@tanstack/react-query";
import {
  ClipboardList,
  FileSpreadsheet,
  School,
  ShieldCheck,
  Users,
  BookOpen,
  UserCheck,
  UserX,
  Clock,
  ArrowRight,
  Layers3,
  CheckCircle2,
  XCircle,
  Hourglass,
  AlertTriangle,
  GraduationCap,
} from "lucide-react";
import { Link } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { LoadingState, ErrorState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import type { HopeSchoolSummary } from "../types";

function BatchSummaryWidget({ summary }: { summary: HopeSchoolSummary }) {
  return (
    <div className="rounded-xl border border-line bg-white p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Layers3 size={18} className="text-brand-700" />
            Student Intake & Import Batches
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Status of submitted Excel rosters sent for coordinator review and enrollment processing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/hope-school-rep/import/history"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 transition-colors hover:text-brand-800"
          >
            View Batch History
            <ArrowRight size={13} />
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {/* Total Batches */}
        <Link
          to="/hope-school-rep/import/history"
          className="group flex items-center gap-3 rounded-lg border border-line/80 bg-slate-50/60 p-3.5 transition-all hover:border-brand-200 hover:bg-brand-50/30"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-colors group-hover:bg-brand-100 group-hover:text-brand-700">
            <Layers3 size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-bold text-ink">{summary.totalBatchesSubmitted}</p>
            <p className="text-xs font-medium text-ink-muted">Total Batches</p>
          </div>
        </Link>

        {/* Pending Batches */}
        <Link
          to="/hope-school-rep/import/history?status=Pending"
          className={`group flex items-center gap-3 rounded-lg border p-3.5 transition-all ${
            summary.pendingBatchesCount > 0
              ? "border-amber-200 bg-amber-50/50 hover:bg-amber-50"
              : "border-line/80 bg-slate-50/60 hover:bg-slate-100/60"
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              summary.pendingBatchesCount > 0
                ? "bg-amber-100 text-amber-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <Hourglass size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xl font-bold text-ink">{summary.pendingBatchesCount}</p>
              {summary.pendingBatchesCount > 0 && (
                <span className="inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  Review
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-ink-muted">Pending Review</p>
          </div>
        </Link>

        {/* Approved Batches */}
        <Link
          to="/hope-school-rep/import/history?status=Approved"
          className="group flex items-center gap-3 rounded-lg border border-line/80 bg-slate-50/60 p-3.5 transition-all hover:border-emerald-200 hover:bg-emerald-50/30"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            <CheckCircle2 size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-bold text-ink">{summary.approvedBatchesCount}</p>
            <p className="text-xs font-medium text-ink-muted">Approved</p>
          </div>
        </Link>

        {/* Rejected Batches */}
        <Link
          to="/hope-school-rep/import/history?status=Rejected"
          className={`group flex items-center gap-3 rounded-lg border p-3.5 transition-all ${
            summary.rejectedBatchesCount > 0
              ? "border-red-200 bg-red-50/50 hover:bg-red-50"
              : "border-line/80 bg-slate-50/60 hover:bg-slate-100/60"
          }`}
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              summary.rejectedBatchesCount > 0
                ? "bg-red-100 text-red-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            <XCircle size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xl font-bold text-ink">{summary.rejectedBatchesCount}</p>
              {summary.rejectedBatchesCount > 0 && (
                <span className="inline-flex rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                  Attention
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-ink-muted">Rejected</p>
          </div>
        </Link>
      </div>

      {summary.pendingBatchesCount > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-800">
          <Clock size={14} className="shrink-0 text-amber-600" />
          <span>
            You have {summary.pendingBatchesCount} batch(es) awaiting coordinator review. Once approved, learner accounts will be provisioned automatically.
          </span>
        </div>
      )}
    </div>
  );
}

export default function HopeSchoolDashboardPage() {
  const { user } = useAuth();
  const {
    data: summary,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["hope-school", user?.id, "summary"],
    queryFn: ({ signal }) => hopeSchoolApi.getSummary(signal),
    // Dashboard counts: cache 1 minute; submit/approve/cancel mutations
    // invalidate ["hope-school"] so fresh data follows user actions.
    staleTime: 60 * 1000,
  });

  const totalStudents = summary?.totalStudentsImported ?? 0;
  const assignedStudents = summary?.assignedStudentsCount ?? 0;
  const unassignedStudents = summary?.unassignedStudentsCount ?? 0;
  const pendingStudents = summary?.pendingStudentsCount ?? 0;
  const totalClasses = summary?.totalClassesCount ?? 0;

  return (
    <div className="grid gap-6">
      <RoleDashboardHero
        role="hope-school"
        eyebrow="HOPE SCHOOL · OVERVIEW"
        title={<>Support every learner </>}
        accent="from the first step."
        description="Track Hope School students from import through enrollment. Monitor placements, explore programs, and manage the shared student lists."
        image="/assets/page-headers/people.jpg"
        imageAlt="Hope School learners working together"
        meta={[
          { icon: School, label: "School representative" },
          { icon: Users, label: "Student intake" },
          { icon: ShieldCheck, label: "Hope School submissions" },
        ]}
      />

      {isLoading && <LoadingState label="Loading your dashboard..." />}

      {error && !summary && (
        <ErrorState
          error={{ message: "We couldn't fetch your summary data. Please try again." }}
          onRetry={() => refetch()}
        />
      )}

      {summary && (
        <>
          {/* Actionable Unassigned Students Banner */}
          {unassignedStudents > 0 && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-amber-900 shadow-2xs">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    {unassignedStudents} learner{unassignedStudents > 1 ? "s" : ""} awaiting class placement
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-900/90 leading-relaxed">
                    These students have been imported and approved, but are not yet enrolled in any active class cohort. Check the tracking list or coordinate with Academic Coordinators.
                  </p>
                </div>
              </div>
              <Link
                to="/hope-school-rep/students?status=Unassigned"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-amber-700"
              >
                Filter Awaiting Students
                <ArrowRight size={14} />
              </Link>
            </div>
          )}

          {/* Executive Summary Metric Cards (5 Core Totals) */}
          <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {/* 1. Total Students */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs transition-all hover:shadow-sm hover:border-slate-300 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Total Students
                  </span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700 border border-brand-100">
                    <Users size={18} />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-3xl font-extrabold tracking-tight text-ink">{totalStudents}</p>
                  <p className="mt-1 text-xs text-ink-muted">Imported through Hope School batches</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-2.5">
                <Link
                  to="/hope-school-rep/students"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 transition-colors"
                >
                  View all students <ArrowRight size={11} />
                </Link>
              </div>
            </div>

            {/* 2. Placed in Class */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs transition-all hover:shadow-sm hover:border-emerald-300 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Placed in Class
                  </span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100">
                    <UserCheck size={18} />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-3xl font-extrabold tracking-tight text-ink">{assignedStudents}</p>
                  <p className="mt-1 text-xs text-ink-muted">Enrolled in active cohorts</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-2.5">
                <Link
                  to="/hope-school-rep/students?status=Placed"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 transition-colors"
                >
                  View placed students <ArrowRight size={11} />
                </Link>
              </div>
            </div>

            {/* 3. Awaiting Placement */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs transition-all hover:shadow-sm hover:border-amber-300 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Awaiting Placement
                  </span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 border border-amber-100">
                    <UserX size={18} />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-3xl font-extrabold tracking-tight text-ink">{unassignedStudents}</p>
                  <p className="mt-1 text-xs text-ink-muted">No class assignment yet</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-2.5">
                {unassignedStudents > 0 ? (
                  <Link
                    to="/hope-school-rep/students?status=Unassigned"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800 transition-colors"
                  >
                    Needs placement <ArrowRight size={11} />
                  </Link>
                ) : (
                  <span className="text-xs text-ink-subtle">All placed</span>
                )}
              </div>
            </div>

            {/* 4. Pending Activation */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs transition-all hover:shadow-sm hover:border-purple-300 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Pending Activation
                  </span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-700 border border-purple-100">
                    <Clock size={18} />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-3xl font-extrabold tracking-tight text-ink">{pendingStudents}</p>
                  <p className="mt-1 text-xs text-ink-muted">Awaiting account setup</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-2.5">
                <Link
                  to="/hope-school-rep/students"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 hover:text-purple-800 transition-colors"
                >
                  View accounts <ArrowRight size={11} />
                </Link>
              </div>
            </div>

            {/* 5. Active Classes */}
            <div className="rounded-xl border border-line bg-white p-5 shadow-2xs transition-all hover:shadow-sm hover:border-blue-300 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Total Classes
                  </span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700 border border-blue-100">
                    <GraduationCap size={18} />
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-3xl font-extrabold tracking-tight text-ink">{totalClasses}</p>
                  <p className="mt-1 text-xs text-ink-muted">Across program catalog</p>
                </div>
              </div>
              <div className="mt-4 border-t border-line/60 pt-2.5">
                <Link
                  to="/hope-school-rep/programs"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 transition-colors"
                >
                  Explore cohorts <ArrowRight size={11} />
                </Link>
              </div>
            </div>
          </div>

          {/* Batch Summary Widget */}
          <BatchSummaryWidget summary={summary} />

          {/* Quick Action Hub */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">Quick Management Hub</h2>
                <p className="text-xs text-ink-muted">
                  Direct workflows to manage student intake, verify placements, and explore curriculum.
                </p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {/* Action 1: Submit Batch */}
              <div className="group flex flex-col justify-between rounded-xl border border-line bg-white p-6 shadow-sm transition-all hover:border-brand-200 hover:shadow-md">
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
                      <FileSpreadsheet size={24} />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                      Intake
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">Submit New Student Batch</h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    Download the standard Excel template, enter student records, and submit for coordinator approval and automatic provisioning.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/import"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    Upload Roster
                    <ArrowRight size={13} />
                  </Link>
                  <Link
                    to="/hope-school-rep/import/history"
                    className="text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
                  >
                    Batch History
                  </Link>
                </div>
              </div>

              {/* Action 2: Track Placements */}
              <div className="group flex flex-col justify-between rounded-xl border border-line bg-white p-6 shadow-sm transition-all hover:border-brand-200 hover:shadow-md">
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 border border-brand-100">
                      <ClipboardList size={24} />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                      Tracking
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">Track Placements & Classes</h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    Monitor which learners have enrolled into classes and identify students who still need course allocation.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/students"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    View All Students
                    <ArrowRight size={13} />
                  </Link>
                  {unassignedStudents > 0 ? (
                    <Link
                      to="/hope-school-rep/students?status=Unassigned"
                      className="text-xs font-semibold text-amber-700 transition-colors hover:underline"
                    >
                      Awaiting ({unassignedStudents})
                    </Link>
                  ) : (
                    <Link
                      to="/hope-school-rep/students?status=Placed"
                      className="text-xs font-semibold text-emerald-700 transition-colors hover:underline"
                    >
                      Placed ({assignedStudents})
                    </Link>
                  )}
                </div>
              </div>

              {/* Action 3: Explore Programs */}
              <div className="group flex flex-col justify-between rounded-xl border border-line bg-white p-6 shadow-sm transition-all hover:border-brand-200 hover:shadow-md">
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100">
                      <BookOpen size={24} />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                      Curriculum
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">Explore Academic Programs</h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    Browse all available English programs, course structures, and inspect student counts across different cohorts.
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/programs"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    Browse Catalog
                    <ArrowRight size={13} />
                  </Link>
                  <span className="text-xs font-medium text-ink-muted">
                    {totalClasses} cohort{totalClasses !== 1 ? "s" : ""}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

