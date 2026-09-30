import { useState } from "react";
import {
  ArrowRight,
  Award,
  Clock3,
  FileCheck,
  GraduationCap,
  Search,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  StatusBadge,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import { EmptyState, ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import type { Assignment } from "@/features/assignments/types";
import type { Session } from "@/features/sessions/types";

type FilterTab = "all" | "graded" | "pending" | "missing";

export default function StudentGradesPage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  const resource = useApiResource(async (signal) => {
    const [assignmentsPage, sessionsPage] = await Promise.all([
      assignmentsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
      sessionsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
    ]);

    const assignments = pageItems<Assignment>(assignmentsPage);
    const sessions = pageItems<Session>(sessionsPage);

    return {
      assignments,
      sessions,
    };
  }, []);

  if (resource.loading) {
    return <SkeletonState />;
  }

  if (resource.error) {
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  }

  const { assignments, sessions } = resource.data || {
    assignments: [],
    sessions: [],
  };

  // Grade statistics
  const gradedAssignments = assignments.filter(
    (a) => a.currentSubmission?.status === "Returned" && a.currentSubmission?.currentGrade,
  );
  const pendingReviewAssignments = assignments.filter(
    (a) =>
      a.currentSubmission &&
      a.currentSubmission.status !== "NotSubmitted" &&
      a.currentSubmission.status !== "Returned",
  );
  const unsubmittedAssignments = assignments.filter(
    (a) => !a.currentSubmission || a.currentSubmission.status === "NotSubmitted",
  );

  let averageScore = 0;
  if (gradedAssignments.length > 0) {
    const totalScorePercent = gradedAssignments.reduce((acc, curr) => {
      const grade = curr.currentSubmission?.currentGrade;
      const max = curr.maxScore || 100;
      const score = grade?.score ?? 0;
      return acc + (score / max) * 100;
    }, 0);
    averageScore = Math.round(totalScorePercent / gradedAssignments.length);
  }

  // Attendance statistics
  const completedSessions = sessions.filter((s) => s.status === "Done").length;
  const attendanceRate =
    sessions.length > 0 ? Math.round((completedSessions / sessions.length) * 100) : null;

  // Filter assignments
  const filteredAssignments = assignments.filter((item) => {
    const matchesSearch =
      item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.className.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.skillAreaName && item.skillAreaName.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;

    if (activeTab === "graded") {
      return item.currentSubmission?.status === "Returned";
    }
    if (activeTab === "pending") {
      return (
        item.currentSubmission &&
        item.currentSubmission.status !== "NotSubmitted" &&
        item.currentSubmission.status !== "Returned"
      );
    }
    if (activeTab === "missing") {
      return !item.currentSubmission || item.currentSubmission.status === "NotSubmitted";
    }
    return true;
  });

  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment & Class",
      render: (row) => (
        <div className="grid gap-1 py-1">
          <strong className="text-sm font-bold text-ink">{row.title}</strong>
          <span className="text-xs text-ink-muted">
            {row.className} · Due: {new Date(row.deadline).toLocaleDateString()}
          </span>
        </div>
      ),
    },
    {
      key: "skillAreaName",
      label: "Skill Area",
      render: (row) => (
        <span className="text-xs font-semibold text-ink-muted">
          {row.skillAreaName || "General English"}
        </span>
      ),
    },
    {
      key: "submissionStatus",
      label: "Status",
      render: (row) => (
        <StatusBadge status={row.currentSubmission?.status || "NotSubmitted"} />
      ),
    },
    {
      key: "score",
      label: "Score",
      render: (row) => {
        const grade = row.currentSubmission?.currentGrade;
        if (grade && row.currentSubmission?.status === "Returned") {
          return (
            <span className="font-extrabold text-sm text-brand-900">
              {grade.score} <span className="text-ink-subtle font-normal text-xs">/ {row.maxScore}</span>
            </span>
          );
        }
        return <span className="text-xs text-ink-subtle italic">Not graded</span>;
      },
    },
    {
      key: "feedback",
      label: "Mentor Feedback",
      render: (row) => {
        const feedback = row.currentSubmission?.currentGrade?.feedback;
        if (feedback) {
          return (
            <p className="text-xs text-ink-muted max-w-xs truncate" title={feedback}>
              "{feedback}"
            </p>
          );
        }
        return <span className="text-xs text-ink-subtle">—</span>;
      },
    },
    {
      key: "actions",
      label: "",
      render: (row) => {
        const isReturned = row.currentSubmission?.status === "Returned";
        return (
          <Button
            size="sm"
            variant={isReturned ? "secondary" : "ghost"}
            icon={ArrowRight}
            onClick={() =>
              navigate(
                isReturned
                  ? `/student/grades/${row.id}`
                  : `/student/assignments/${row.id}`,
              )
            }
          >
            {isReturned ? "Feedback" : "Open"}
          </Button>
        );
      },
    },
  ];

  return (
    <main className="grid gap-6">
      <PageHeader
        eyebrow="STUDENT · ACADEMIC RECORD"
        title="Grades & performance"
        description="Track your assignment scores, evaluations, mentor feedback comments, and attendance record."
      />

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
            <Award size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Average score
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {gradedAssignments.length > 0 ? `${averageScore}%` : "N/A"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <FileCheck size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Graded items
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {gradedAssignments.length} / {assignments.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[var(--yellow-100)] text-[var(--yellow-800)]">
            <Clock3 size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Pending review
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {pendingReviewAssignments.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
            <GraduationCap size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Attendance rate
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {attendanceRate !== null ? `${attendanceRate}%` : "N/A"}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-center gap-1.5 p-1 bg-[#f1f5f7] rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "all"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            All assignments ({assignments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("graded")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "graded"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Graded ({gradedAssignments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "pending"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Pending review ({pendingReviewAssignments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("missing")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "missing"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Unsubmitted ({unsubmittedAssignments.length})
          </button>
        </div>

        <div className="relative sm:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            className={filterControlClassName}
            style={{ paddingLeft: "34px" }}
            placeholder="Search assignments or classes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Grade Table */}
      {filteredAssignments.length > 0 ? (
        <DataTable columns={columns} rows={filteredAssignments} />
      ) : (
        <EmptyState
          title={
            searchTerm
              ? "No assignments found"
              : assignments.length === 0
              ? "No grades recorded yet"
              : "No assignments match this filter"
          }
          description={
            searchTerm
              ? "No assignments matched your search criteria."
              : assignments.length === 0
              ? "Your scores and mentor evaluation feedback will appear here as you submit coursework and your mentor completes grading."
              : "No assignments match the selected filter category."
          }
          action={
            searchTerm ? (
              <Button
                variant="secondary"
                onClick={() => setSearchTerm("")}
              >
                Clear search
              </Button>
            ) : assignments.length === 0 ? (
              <div className="flex flex-wrap justify-center gap-3 mt-2">
                <Button
                  variant="primary"
                  onClick={() => navigate("/student/assignments")}
                >
                  View assignments
                </Button>
                <Button
                  variant="light"
                  onClick={() => navigate("/student/courses")}
                >
                  Browse classes & courses
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                onClick={() => navigate("/student/courses")}
              >
                Browse classes & courses
              </Button>
            )
          }
        />
      )}
    </main>
  );
}
