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
} from "lucide-react";
import { Link } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { LoadingState, ErrorState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import type { HopeSchoolSummary } from "../types";

function StatCard({
  icon: Icon,
  label,
  value,
  accent = "brand",
  sublabel,
}: {
  icon: typeof Users;
  label: string;
  value: number | string;
  accent?: "brand" | "emerald" | "amber" | "red" | "sky" | "indigo" | "purple";
  sublabel?: string;
}) {
  const accentMap = {
    brand:
      "bg-brand-50 text-brand-700 border-brand-200/60 [--icon-bg:theme(colors.brand.100)] [--icon-fg:theme(colors.brand.700)]",
    emerald:
      "bg-emerald-50 text-emerald-700 border-emerald-200/60 [--icon-bg:theme(colors.emerald.100)] [--icon-fg:theme(colors.emerald.700)]",
    amber:
      "bg-amber-50 text-amber-700 border-amber-200/60 [--icon-bg:theme(colors.amber.100)] [--icon-fg:theme(colors.amber.700)]",
    red: "bg-red-50 text-red-700 border-red-200/60 [--icon-bg:theme(colors.red.100)] [--icon-fg:theme(colors.red.700)]",
    sky: "bg-sky-50 text-sky-700 border-sky-200/60 [--icon-bg:theme(colors.sky.100)] [--icon-fg:theme(colors.sky.700)]",
    indigo:
      "bg-indigo-50 text-indigo-700 border-indigo-200/60 [--icon-bg:theme(colors.indigo.100)] [--icon-fg:theme(colors.indigo.700)]",
    purple:
      "bg-purple-50 text-purple-700 border-purple-200/60 [--icon-bg:theme(colors.purple.100)] [--icon-fg:theme(colors.purple.700)]",
  };

  return (
    <div className="rounded-xl border border-line bg-white p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-lg border ${accentMap[accent]}`}
          style={{
            background: `var(--icon-bg)`,
            color: `var(--icon-fg)`,
          }}
        >
          <Icon size={20} />
        </div>
      </div>
      <div className="mt-3">
        <p className="text-2xl font-bold text-ink">{value}</p>
        <p className="mt-0.5 text-sm font-medium text-ink-muted">{label}</p>
        {sublabel && (
          <p className="mt-0.5 text-xs text-ink-subtle">{sublabel}</p>
        )}
      </div>
    </div>
  );
}

function QuickActionCard({
  icon: Icon,
  title,
  description,
  to,
  buttonLabel,
  accent = "brand",
}: {
  icon: typeof Users;
  title: string;
  description: string;
  to: string;
  buttonLabel: string;
  accent?: "brand" | "emerald" | "amber" | "indigo";
}) {
  const accentBg = {
    brand: "text-brand-700",
    emerald: "text-emerald-700",
    amber: "text-amber-700",
    indigo: "text-indigo-700",
  };

  return (
    <section className="rounded-xl border border-line bg-white p-6 transition-shadow hover:shadow-md">
      <Icon className={`mb-4 ${accentBg[accent]}`} size={28} />
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="my-3 text-sm text-ink-muted">{description}</p>
      <Link
        to={to}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
      >
        {buttonLabel}
        <ArrowRight size={14} />
      </Link>
    </section>
  );
}

function BatchSummary({ summary }: { summary: HopeSchoolSummary }) {
  return (
    <div className="rounded-xl border border-line bg-white p-6">
      <h2 className="mb-4 text-base font-bold text-ink">Import Batches</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Layers3 size={16} />
          </div>
          <div>
            <p className="text-lg font-bold text-ink">
              {summary.totalBatchesSubmitted}
            </p>
            <p className="text-xs text-ink-muted">Total</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <Hourglass size={16} />
          </div>
          <div>
            <p className="text-lg font-bold text-ink">
              {summary.pendingBatchesCount}
            </p>
            <p className="text-xs text-ink-muted">Pending</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            <CheckCircle2 size={16} />
          </div>
          <div>
            <p className="text-lg font-bold text-ink">
              {summary.approvedBatchesCount}
            </p>
            <p className="text-xs text-ink-muted">Approved</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-700">
            <XCircle size={16} />
          </div>
          <div>
            <p className="text-lg font-bold text-ink">
              {summary.rejectedBatchesCount}
            </p>
            <p className="text-xs text-ink-muted">Rejected</p>
          </div>
        </div>
      </div>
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
  });

  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="hope-school"
        eyebrow="HOPE SCHOOL · OVERVIEW"
        title={<>Support every learner </>}
        accent="from the first step."
        description="Track your students from import through enrollment. Monitor placements, explore programs, and manage your student lists."
        image="/assets/page-headers/people.jpg"
        imageAlt="Hope School learners working together"
        meta={[
          { icon: School, label: "School representative" },
          { icon: Users, label: "Student intake" },
          { icon: ShieldCheck, label: "Your submitted lists" },
        ]}
      />

      {isLoading && (
        <LoadingState label="Loading your dashboard..." />
      )}

      {error && !summary && (
        <ErrorState
          error={{ message: "We couldn't fetch your summary data. Please try again." }}
          onRetry={() => refetch()}
        />
      )}

      {summary && (
        <>
          {/* Student metric cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Users}
              label="Total Students"
              value={summary.totalStudentsImported}
              accent="brand"
              sublabel="Imported through your batches"
            />
            <StatCard
              icon={UserCheck}
              label="Placed in Class"
              value={summary.assignedStudentsCount}
              accent="emerald"
              sublabel="Enrolled in active classes"
            />
            <StatCard
              icon={UserX}
              label="Awaiting Placement"
              value={summary.unassignedStudentsCount}
              accent="amber"
              sublabel="No class assignment yet"
            />
            <StatCard
              icon={Clock}
              label="Pending Activation"
              value={summary.pendingStudentsCount}
              accent="purple"
              sublabel="Awaiting account setup"
            />
          </div>

          {/* Batch summary */}
          <BatchSummary summary={summary} />

          {/* Quick actions */}
          <div className="grid gap-5 md:grid-cols-3">
            <QuickActionCard
              icon={FileSpreadsheet}
              title="Submit New Student Batch"
              description="Download the Excel template, fill in student details, and submit a new batch for review."
              to="/hope-school-rep/import"
              buttonLabel="Import students"
              accent="brand"
            />
            <QuickActionCard
              icon={ClipboardList}
              title="Track Placements"
              description="See which students have been assigned to classes and who is still awaiting placement."
              to="/hope-school-rep/students"
              buttonLabel="View tracking"
              accent="emerald"
            />
            <QuickActionCard
              icon={BookOpen}
              title="Explore Programs"
              description="Browse available programs, courses, and see how your students are distributed."
              to="/hope-school-rep/programs"
              buttonLabel="View programs"
              accent="indigo"
            />
          </div>
        </>
      )}
    </div>
  );
}
