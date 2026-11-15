import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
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
  useTranslation("hopeRep");
  return (
    <div className="rounded-xl border border-line bg-white p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Layers3 size={18} className="text-brand-700" />
            {tr("hopeRep:batchHeading")}
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {tr("hopeRep:batchIntro")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/hope-school-rep/import/history"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 transition-colors hover:text-brand-800"
          >
            {tr("hopeRep:batchHistory")}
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
            <p className="text-xl font-bold text-ink">
              {formatNumber(summary.totalBatchesSubmitted ?? 0)}
            </p>
            <p className="text-xs font-medium text-ink-muted">
              {tr("hopeRep:totalBatches")}
            </p>
            {(summary.cancelledBatchesCount ?? 0) > 0 && (
              <p className="text-xs text-ink-subtle">
                {tr("hopeRep:cancelledIncluded", {
                  count: summary.cancelledBatchesCount,
                })}
              </p>
            )}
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
              <p className="text-xl font-bold text-ink">
                {formatNumber(summary.pendingBatchesCount ?? 0)}
              </p>
            </div>
            <p className="text-xs font-medium text-ink-muted">
              {tr("hopeRep:pendingReview")}
            </p>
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
            <p className="text-xl font-bold text-ink">
              {formatNumber(summary.approvedBatchesCount ?? 0)}
            </p>
            <p className="text-xs font-medium text-ink-muted">
              {tr("hopeRep:approved")}
            </p>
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
              <p className="text-xl font-bold text-ink">
                {formatNumber(summary.rejectedBatchesCount ?? 0)}
              </p>
              {summary.rejectedBatchesCount > 0 && (
                <span className="inline-flex rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                  {tr("hopeRep:attention")}
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-ink-muted">
              {tr("hopeRep:rejected")}
            </p>
          </div>
        </Link>
      </div>

      {summary.pendingBatchesCount > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50/80 px-3 py-2 text-xs text-amber-800">
          <Clock size={14} className="shrink-0 text-amber-600" />
          <span>
            {tr("hopeRep:pendingHelp", { count: summary.pendingBatchesCount })}
          </span>
        </div>
      )}
    </div>
  );
}

export default function HopeSchoolDashboardPage() {
  useTranslation("hopeRep");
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
  const pendingStudents = summary?.awaitingReviewStudentsCount ?? 0;
  const totalClasses = summary?.totalClassesCount ?? 0;

  return (
    <div className="grid gap-6">
      <RoleDashboardHero
        role="hope-school"
        eyebrow={tr("hopeRep:dashboardEyebrow")}
        title={<>{tr("hopeRep:heroTitle")}</>}
        accent={tr("hopeRep:heroAccent")}
        description={tr("hopeRep:heroIntro")}
        image="/assets/page-headers/people.jpg"
        imageAlt={tr("hopeRep:heroAlt")}
        meta={[
          { icon: School, label: tr("hopeRep:representative") },
          { icon: Users, label: tr("hopeRep:intake") },
          { icon: ShieldCheck, label: tr("hopeRep:submissions") },
        ]}
      />

      {isLoading && <LoadingState label={tr("hopeRep:loadingDashboard")} />}

      {error && !summary && (
        <ErrorState
          error={normalizeApiError(error)}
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
                    {tr("hopeRep:unassignedCount", {
                      count: unassignedStudents,
                    })}
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-900/90 leading-relaxed">
                    {tr("hopeRep:unassignedHelp")}
                  </p>
                </div>
              </div>
              <Link
                to="/hope-school-rep/students?status=Unassigned"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-amber-700"
              >
                {tr("hopeRep:viewUnassigned")}
                <ArrowRight size={14} />
              </Link>
            </div>
          )}

          {/* Executive Summary Metric Cards (5 Core Totals) */}
          <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {/* 1. Total Students */}
            <Link
              to="/hope-school-rep/students"
              aria-label={tr("hopeRep:totalStudentsLink", {
                count: totalStudents,
              })}
              className="group flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {tr("hopeRep:totalStudents")}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700 transition-transform duration-200 group-hover:scale-105">
                  <Users size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(totalStudents ?? 0)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {tr("hopeRep:importedHelp")}
                </p>
              </div>
            </Link>

            {/* 2. Placed in Class */}
            <Link
              to="/hope-school-rep/students?status=Placed"
              aria-label={tr("hopeRep:placedLink", { count: assignedStudents })}
              className="group flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {tr("hopeRep:placedOption")}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700 transition-transform duration-200 group-hover:scale-105">
                  <UserCheck size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(assignedStudents ?? 0)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {tr("hopeRep:placedHelp")}
                </p>
              </div>
            </Link>

            {/* 3. Awaiting Placement */}
            <Link
              to="/hope-school-rep/students?status=Unassigned"
              aria-label={tr("hopeRep:unassignedLink", {
                count: unassignedStudents,
              })}
              className="group flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {tr("hopeRep:awaitingOption")}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-100 bg-amber-50 text-amber-700 transition-transform duration-200 group-hover:scale-105">
                  <UserX size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(unassignedStudents ?? 0)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {tr("hopeRep:unassignedShort")}
                </p>
              </div>
            </Link>

            {/* 4. Awaiting coordinator review */}
            <Link
              to="/hope-school-rep/import/history?status=Pending"
              aria-label={tr("hopeRep:pendingLink", { count: pendingStudents })}
              className="group flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {tr("hopeRep:pendingActivation")}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-purple-100 bg-purple-50 text-purple-700 transition-transform duration-200 group-hover:scale-105">
                  <Clock size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(pendingStudents ?? 0)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {tr("hopeRep:activationHelp")}
                </p>
              </div>
            </Link>

            {/* 5. Active Classes */}
            <Link
              to="/hope-school-rep/programs"
              aria-label={tr("hopeRep:classesLink", { count: totalClasses })}
              className="group flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  {tr("hopeRep:totalClasses")}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700 transition-transform duration-200 group-hover:scale-105">
                  <GraduationCap size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(totalClasses ?? 0)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {tr("hopeRep:classesScope")}
                </p>
              </div>
            </Link>
          </div>

          {/* Batch Summary Widget */}
          <BatchSummaryWidget summary={summary} />

          {/* Quick Action Hub */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">
                  {tr("hopeRep:quickHeading")}
                </h2>
                <p className="text-xs text-ink-muted">
                  {tr("hopeRep:quickIntro")}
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
                      {tr("hopeRep:intakeTag")}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">
                    {tr("hopeRep:submitBatch")}
                  </h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    {tr("hopeRep:submitHelp")}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/import"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    {tr("hopeRep:uploadRoster")}
                    <ArrowRight size={13} />
                  </Link>
                  <Link
                    to="/hope-school-rep/import/history"
                    className="text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
                  >
                    {tr("hopeRep:batchHistoryShort")}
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
                      {tr("hopeRep:trackingTag")}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">
                    {tr("hopeRep:trackHeading")}
                  </h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    {tr("hopeRep:trackHelp")}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/students"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    {tr("hopeRep:viewStudents")}
                    <ArrowRight size={13} />
                  </Link>
                  {unassignedStudents > 0 ? (
                    <Link
                      to="/hope-school-rep/students?status=Unassigned"
                      className="text-xs font-semibold text-amber-700 transition-colors hover:underline"
                    >
                      {tr("hopeRep:unassignedFilter", {
                        count: unassignedStudents,
                      })}
                    </Link>
                  ) : (
                    <Link
                      to="/hope-school-rep/students?status=Placed"
                      className="text-xs font-semibold text-emerald-700 transition-colors hover:underline"
                    >
                      {tr("hopeRep:placedFilter", { count: assignedStudents })}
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
                      {tr("hopeRep:curriculum")}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">
                    {tr("hopeRep:explorePrograms")}
                  </h3>
                  <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
                    {tr("hopeRep:exploreHelp")}
                  </p>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-4">
                  <Link
                    to="/hope-school-rep/programs"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
                  >
                    {tr("hopeRep:browseCatalog")}
                    <ArrowRight size={13} />
                  </Link>
                  <span className="text-xs font-medium text-ink-muted">
                    {tr("hopeRep:classCount", { count: totalClasses })}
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
