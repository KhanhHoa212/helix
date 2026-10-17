import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck,
  FileText,
  GraduationCap,
  Layers,
  ListChecks,
  RotateCcw,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  DataTable,
  PageHeader,
  StatusBadge,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Assignment } from "@/features/assignments/types";
import type { Session } from "@/features/sessions/types";

type StatusTab = "all" | "pending" | "submitted" | "graded" | "overdue";
type AssignmentTypeFilter = "all" | "interactive" | "written";

interface ClassCardSummary {
  id: number;
  name: string;
  mentorName: string;
  totalCount: number;
  pendingCount: number;
  submittedCount: number;
  gradedCount: number;
  overdueCount: number;
}

function getSkillBadgeStyle(skillName?: string) {
  switch (skillName?.toLowerCase()) {
    case "grammar":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "vocabulary":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "reading":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "writing":
      return "bg-purple-50 text-purple-700 border-purple-200";
    case "listening":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "speaking":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-50 text-slate-700 border-slate-200";
  }
}

export default function AssignmentListPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Current view: selected class or "classes" list overview
  const selectedClassId = searchParams.get("classId");

  // Filters within class assignments view
  const [activeTab, setActiveTab] = useState<StatusTab>("all");
  const [selectedType, setSelectedType] = useState<AssignmentTypeFilter>("all");
  const [selectedSkill, setSelectedSkill] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  // Load assignments and sessions (to capture all enrolled classes and mentors)
  const resource = useApiResource(async (signal) => {
    const [assignmentsData, sessionsData] = await Promise.all([
      assignmentsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
      sessionsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
    ]);

    return {
      assignments: pageItems<Assignment>(assignmentsData),
      sessions: pageItems<Session>(sessionsData),
    };
  }, []);

  const rawAssignments = useMemo(
    () => resource.data?.assignments || [],
    [resource.data?.assignments],
  );
  const rawSessions = useMemo(
    () => resource.data?.sessions || [],
    [resource.data?.sessions],
  );

  // Helper classification functions per report BR-19, BR-20, BR-21
  const isSubmissionGraded = (a: Assignment) =>
    a.currentSubmission?.status === "Returned";

  const isSubmissionAwaiting = (a: Assignment) => {
    const st = a.currentSubmission?.status;
    return Boolean(st && st !== "NotSubmitted" && st !== "Returned");
  };

  const isAssignmentOverdue = (a: Assignment) => {
    const hasSubmitted = Boolean(
      a.currentSubmission && a.currentSubmission.status !== "NotSubmitted",
    );
    return !hasSubmitted && a.isPastDue;
  };

  const isAssignmentPending = (a: Assignment) => {
    const hasSubmitted = Boolean(
      a.currentSubmission && a.currentSubmission.status !== "NotSubmitted",
    );
    return !hasSubmitted && !a.isPastDue;
  };

  // Compile list of classes with metrics
  const classSummaries = useMemo<ClassCardSummary[]>(() => {
    const map = new Map<number, ClassCardSummary>();

    // 1. Initialize from assignments
    for (const a of rawAssignments) {
      if (!a.classId) continue;
      if (!map.has(a.classId)) {
        map.set(a.classId, {
          id: a.classId,
          name: a.className || `Class #${a.classId}`,
          mentorName: "Lê Hoàng Nam",
          totalCount: 0,
          pendingCount: 0,
          submittedCount: 0,
          gradedCount: 0,
          overdueCount: 0,
        });
      }

      const item = map.get(a.classId)!;
      item.totalCount += 1;
      if (isAssignmentPending(a)) item.pendingCount += 1;
      if (isSubmissionAwaiting(a)) item.submittedCount += 1;
      if (isSubmissionGraded(a)) item.gradedCount += 1;
      if (isAssignmentOverdue(a)) item.overdueCount += 1;
    }

    // 2. Supplement mentor names and any classes from sessions
    for (const s of rawSessions) {
      if (!s.classId) continue;
      if (!map.has(s.classId)) {
        map.set(s.classId, {
          id: s.classId,
          name: s.className || `Class #${s.classId}`,
          mentorName: s.mentorName || "Teacher",
          totalCount: 0,
          pendingCount: 0,
          submittedCount: 0,
          gradedCount: 0,
          overdueCount: 0,
        });
      } else {
        const item = map.get(s.classId)!;
        if (s.mentorName) item.mentorName = s.mentorName;
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [rawAssignments, rawSessions]);

  // The currently active class if a class is selected
  const currentClass = useMemo(() => {
    if (!selectedClassId || selectedClassId === "all") return null;
    return (
      classSummaries.find((c) => c.id.toString() === selectedClassId) || {
        id: Number(selectedClassId),
        name: `Class #${selectedClassId}`,
        mentorName: "Teacher",
        totalCount: 0,
        pendingCount: 0,
        submittedCount: 0,
        gradedCount: 0,
        overdueCount: 0,
      }
    );
  }, [selectedClassId, classSummaries]);

  // Overall totals across all classes
  const overallAll = rawAssignments.length;
  const overallPending = rawAssignments.filter(isAssignmentPending).length;
  const overallSubmitted = rawAssignments.filter(isSubmissionAwaiting).length;
  const overallGraded = rawAssignments.filter(isSubmissionGraded).length;
  const overallOverdue = rawAssignments.filter(isAssignmentOverdue).length;

  // Filter assignments for the selected class (or all if selectedClassId === "all")
  const classAssignments = useMemo(() => {
    if (!selectedClassId || selectedClassId === "all") return rawAssignments;
    return rawAssignments.filter((a) => a.classId.toString() === selectedClassId);
  }, [rawAssignments, selectedClassId]);

  // Unique skills for the selected view
  const availableSkills = useMemo(() => {
    const set = new Set<string>();
    for (const a of classAssignments) {
      if (a.skillAreaName) set.add(a.skillAreaName);
    }
    return Array.from(set).sort();
  }, [classAssignments]);

  // Filtered assignments within the active view
  const filteredAssignments = useMemo(() => {
    return classAssignments.filter((a) => {
      // 1. Status Tab filter
      if (activeTab === "pending" && !isAssignmentPending(a)) return false;
      if (activeTab === "submitted" && !isSubmissionAwaiting(a)) return false;
      if (activeTab === "graded" && !isSubmissionGraded(a)) return false;
      if (activeTab === "overdue" && !isAssignmentOverdue(a)) return false;

      // 2. Assignment Type filter
      if (selectedType === "interactive" && !a.hasInteractiveExercise) return false;
      if (selectedType === "written" && a.hasInteractiveExercise) return false;

      // 3. Skill filter
      if (selectedSkill !== "all" && a.skillAreaName !== selectedSkill) return false;

      // 4. Search query
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = a.title.toLowerCase().includes(query);
        const matchesClass = (a.className || "").toLowerCase().includes(query);
        const matchesSkill = (a.skillAreaName || "").toLowerCase().includes(query);
        const matchesInst = (a.instructions || "").toLowerCase().includes(query);
        if (!matchesTitle && !matchesClass && !matchesSkill && !matchesInst) {
          return false;
        }
      }

      return true;
    });
  }, [
    classAssignments,
    activeTab,
    selectedType,
    selectedSkill,
    searchTerm,
  ]);

  const totalFiltered = filteredAssignments.length;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  const paginatedItems = useMemo(() => {
    const start = (pageNumber - 1) * pageSize;
    return filteredAssignments.slice(start, start + pageSize);
  }, [filteredAssignments, pageNumber, pageSize]);

  // Navigation handlers
  const handleSelectClass = (classIdStr: string) => {
    const nextParams = new URLSearchParams(searchParams);
    if (classIdStr === "overview") {
      nextParams.delete("classId");
    } else {
      nextParams.set("classId", classIdStr);
    }
    setSearchParams(nextParams);
    setActiveTab("all");
    setSelectedType("all");
    setSelectedSkill("all");
    setSearchTerm("");
    setPageNumber(1);
  };

  const handleResetSubFilters = () => {
    setActiveTab("all");
    setSelectedType("all");
    setSelectedSkill("all");
    setSearchTerm("");
    setPageNumber(1);
  };

  const isSubFiltered =
    activeTab !== "all" ||
    selectedType !== "all" ||
    selectedSkill !== "all" ||
    Boolean(searchTerm.trim());

  // Columns for assignments table
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: "Assignment & Type",
      render: (row) => {
        const isInteractive = Boolean(row.hasInteractiveExercise);
        return (
          <div className="grid gap-1.5 py-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong
                className="text-sm font-bold text-ink hover:text-brand-700 cursor-pointer"
                onClick={() =>
                  navigate(
                    `/student/assignments/${row.id}${isInteractive ? "/exercise" : ""}`,
                  )
                }
              >
                {row.title}
              </strong>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isInteractive ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                  <Sparkles size={11} className="text-sky-600" /> Daily Quiz & Practice
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  <FileText size={11} className="text-amber-600" /> Written Homework / Essay
                </span>
              )}

              {/* Show class name if viewing all classes */}
              {(!selectedClassId || selectedClassId === "all") && (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <GraduationCap size={12} className="text-brand-700" /> {row.className}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "skillAreaName",
      label: "Skill",
      render: (row) => (
        <span
          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${getSkillBadgeStyle(
            row.skillAreaName,
          )}`}
        >
          {row.skillAreaName || "General English"}
        </span>
      ),
    },
    {
      key: "deadline",
      label: "Deadline & Timing",
      render: (row) => {
        const d = new Date(row.deadline);
        const sub = row.currentSubmission;
        const hasSub = Boolean(sub && sub.status !== "NotSubmitted");
        const isPastDue = row.isPastDue;
        const diffMs = d.getTime() - Date.now();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        return (
          <div className="grid gap-1 py-1">
            <span className="text-xs font-bold text-ink flex items-center gap-1">
              <Calendar size={12} className="text-ink-subtle" />
              {d.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>

            {hasSub ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 size={12} /> Submitted on-time
              </span>
            ) : isPastDue ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600">
                <AlertTriangle size={12} /> Overdue
              </span>
            ) : diffDays <= 1 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                <Clock size={12} /> Due today / Urgent
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <Clock size={12} /> Due in {diffDays} days
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      label: "Status & Score",
      render: (row) => {
        const sub = row.currentSubmission;
        const grade = sub?.currentGrade;
        const isPastDue = row.isPastDue;

        if (sub && sub.status === "Returned" && grade) {
          return (
            <div className="grid gap-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold text-emerald-700">
                  {grade.score}{" "}
                  <span className="text-xs font-normal text-ink-subtle">
                    / {row.maxScore} pts
                  </span>
                </span>
              </div>
              <StatusBadge status="Returned" />
            </div>
          );
        }

        if (sub && sub.status !== "NotSubmitted") {
          return (
            <div className="grid gap-0.5">
              <StatusBadge status={sub.status} />
              <span className="text-[11px] text-ink-muted">Awaiting grading</span>
            </div>
          );
        }

        if (isPastDue) {
          return (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
              <AlertTriangle size={12} /> Past due
            </span>
          );
        }

        return (
          <div className="grid gap-0.5">
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
              Not submitted
            </span>
            <span className="text-[11px] text-ink-subtle">{row.maxScore} pts max</span>
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "",
      render: (row) => {
        const sub = row.currentSubmission;
        const isInteractive = Boolean(row.hasInteractiveExercise);
        const isGraded = sub?.status === "Returned";
        const hasSubmitted = Boolean(sub && sub.status !== "NotSubmitted");

        if (isGraded) {
          return (
            <Button
              size="sm"
              variant="secondary"
              icon={Award}
              onClick={() =>
                navigate(
                  `/student/assignments/${row.id}${isInteractive ? "/exercise" : ""}`,
                )
              }
            >
              Review feedback
            </Button>
          );
        }

        if (hasSubmitted) {
          return (
            <Button
              size="sm"
              variant="secondary"
              icon={FileCheck}
              onClick={() =>
                navigate(
                  `/student/assignments/${row.id}${isInteractive ? "/exercise" : ""}`,
                )
              }
            >
              View submission
            </Button>
          );
        }

        return (
          <Button
            size="sm"
            variant="primary"
            icon={ArrowRight}
            onClick={() =>
              navigate(
                `/student/assignments/${row.id}${isInteractive ? "/exercise" : ""}`,
              )
            }
          >
            {isInteractive ? "Start quiz" : "Submit work"}
          </Button>
        );
      },
    },
  ];

  if (resource.loading) {
    return <SkeletonState />;
  }

  if (resource.error) {
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  }

  return (
    <main className="grid min-w-0 grid-cols-1 gap-6">
      {/* Modern Hero Header */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_16px_rgb(6,43,74,0.05)]">
        {/* Decorative left accent stripe */}
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-500 via-sky-500 to-brand-700 rounded-l-2xl" />

        {/* Subtle radial texture background */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(239_246_255_/_0.7)_0%,_transparent_65%)] pointer-events-none" />

        <div className="relative flex flex-col gap-4 px-6 py-5 sm:px-7 sm:py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-brand-600/90">
              STUDENT · COURSEWORK & ASSIGNMENTS
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[1.75rem]">
              Assignments & Interactive Exercises
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-2xl">
              Select your class to track coursework, submit homework essays, take daily interactive quizzes, and receive mentor grading feedback.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="light"
              size="sm"
              icon={GraduationCap}
              onClick={() => navigate("/student/courses")}
            >
              My courses
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Award}
              onClick={() => navigate("/student/grades")}
            >
              Grades & Feedback
            </Button>
          </div>
        </div>
      </div>

      {/* VIEW 1: CLASS SELECTION OVERVIEW (Shown when no specific class is picked) */}
      {!currentClass ? (
        <div className="space-y-6">
          {/* Top Bento KPI Statistics Strip */}
          <div
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
            aria-label="Assignment summary"
          >
            {/* Total Assigned */}
            <div className="group relative flex min-h-[130px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-600/10 transition-colors group-hover:bg-brand-100">
                  <ListChecks size={16} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  Total Assigned
                </span>
              </div>
              <strong className="mt-3.5 block text-[2rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {overallAll}
              </strong>
              <div className="mt-1.5 text-xs text-slate-500">
                <p className="font-medium text-slate-600 truncate">Across all classes</p>
              </div>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
            </div>

            {/* To Do */}
            <div className="group relative flex min-h-[130px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-600/10 transition-colors group-hover:bg-amber-100">
                  <Clock size={16} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  To Do
                </span>
              </div>
              <strong className="mt-3.5 block text-[2rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {overallPending}
              </strong>
              <div className="mt-1.5 text-xs text-slate-500">
                <p className="font-medium text-amber-700 truncate">Pending submission</p>
              </div>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-amber-100 transition-colors group-hover:bg-amber-500" />
            </div>

            {/* Submitted */}
            <div className="group relative flex min-h-[130px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-600/10 transition-colors group-hover:bg-indigo-100">
                  <FileCheck size={16} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  Submitted
                </span>
              </div>
              <strong className="mt-3.5 block text-[2rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {overallSubmitted}
              </strong>
              <div className="mt-1.5 text-xs text-slate-500">
                <p className="font-medium text-indigo-700 truncate">Awaiting grading</p>
              </div>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-indigo-100 transition-colors group-hover:bg-indigo-500" />
            </div>

            {/* Graded */}
            <div className="group relative flex min-h-[130px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10 transition-colors group-hover:bg-emerald-100">
                  <Award size={16} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  Graded
                </span>
              </div>
              <strong className="mt-3.5 block text-[2rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {overallGraded}
              </strong>
              <div className="mt-1.5 text-xs text-slate-500">
                <p className="font-medium text-emerald-700 truncate">With feedback</p>
              </div>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-emerald-100 transition-colors group-hover:bg-emerald-500" />
            </div>

            {/* Overdue */}
            <div className="group relative flex min-h-[130px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4.5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md col-span-2 sm:col-span-1">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-600/10 transition-colors group-hover:bg-rose-100">
                  <AlertTriangle size={16} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  Overdue
                </span>
              </div>
              <strong className="mt-3.5 block text-[2rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {overallOverdue}
              </strong>
              <div className="mt-1.5 text-xs text-slate-500">
                <p className="font-medium text-rose-600 truncate">Passed deadline</p>
              </div>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-rose-100 transition-colors group-hover:bg-rose-500" />
            </div>
          </div>

          {/* Section Header: Enrolled Classes */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <GraduationCap className="text-brand-700" size={20} />
                <span>Các lớp học hiện tại ({classSummaries.length} lớp)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chọn một lớp học bên dưới để vào xem chi tiết danh sách bài tập, tiến độ nộp bài và nhận xét của Mentor.
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              icon={Layers}
              onClick={() => handleSelectClass("all")}
            >
              Xem tất cả bài tập ({overallAll})
            </Button>
          </div>

          {/* Grid of Class Cards */}
          {classSummaries.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {classSummaries.map((item) => (
                <div
                  key={item.id}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_12px_rgb(6,43,74,0.04)] transition-all duration-200 hover:-translate-y-1 hover:border-brand-300 hover:shadow-lg"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700 block">
                          ENROLLED CLASS
                        </span>
                        <h3 className="text-lg font-black text-slate-900 mt-0.5">
                          {item.name}
                        </h3>
                      </div>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                        Active
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <User size={15} className="text-brand-700" />
                      <span>
                        Mentor phụ trách: <strong className="text-slate-800">{item.mentorName}</strong>
                      </span>
                    </div>

                    {/* Assignment breakdown pills */}
                    <div className="grid grid-cols-4 gap-2.5 pt-1.5 text-center">
                      <div className="rounded-xl bg-amber-50/70 p-2.5 border border-amber-200/60">
                        <span className="text-[10px] font-bold uppercase text-amber-800 block">
                          To Do
                        </span>
                        <strong className="text-lg font-black text-amber-900 leading-tight tabular-nums">
                          {item.pendingCount}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-indigo-50/70 p-2.5 border border-indigo-200/60">
                        <span className="text-[10px] font-bold uppercase text-indigo-800 block">
                          Submitted
                        </span>
                        <strong className="text-lg font-black text-indigo-900 leading-tight tabular-nums">
                          {item.submittedCount}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-emerald-50/70 p-2.5 border border-emerald-200/60">
                        <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                          Graded
                        </span>
                        <strong className="text-lg font-black text-emerald-900 leading-tight tabular-nums">
                          {item.gradedCount}
                        </strong>
                      </div>
                      <div className="rounded-xl bg-rose-50/70 p-2.5 border border-rose-200/60">
                        <span className="text-[10px] font-bold uppercase text-rose-800 block">
                          Overdue
                        </span>
                        <strong className="text-lg font-black text-rose-900 leading-tight tabular-nums">
                          {item.overdueCount}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between pt-4 border-t border-slate-100">
                    <span className="text-xs font-semibold text-slate-500">
                      Tổng số: <strong className="text-slate-800">{item.totalCount}</strong> bài tập
                    </span>
                    <Button
                      variant="primary"
                      size="sm"
                      icon={ArrowRight}
                      onClick={() => handleSelectClass(item.id.toString())}
                    >
                      Vào xem bài tập
                    </Button>
                  </div>

                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Chưa tham gia lớp học nào"
              description="Bạn chưa được xếp vào lớp học. Vui lòng hoàn thành bài kiểm tra phân loại (Placement Test) để hệ thống xếp lớp."
              action={
                <Button variant="primary" onClick={() => navigate("/student/courses")}>
                  Khám phá khóa học
                </Button>
              }
            />
          )}
        </div>
      ) : (
        /* VIEW 2: CLASS COURSEWORK DETAIL (Shown after selecting a specific class or "all") */
        <div className="space-y-5">
          {/* Breadcrumb & Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleSelectClass("overview")}
                className="text-brand-700 hover:text-brand-900 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeft size={14} /> Danh sách lớp học
              </button>
              <span className="text-slate-300">/</span>
              <span className="text-slate-900 font-extrabold flex items-center gap-1.5">
                <GraduationCap size={15} className="text-brand-700" />
                {currentClass.name}
              </span>
            </div>

            {/* Quick Class Switcher Dropdown */}
            <div className="flex items-center gap-2">
              <label htmlFor="quick-class" className="text-xs text-slate-500 font-bold">
                Chuyển lớp:
              </label>
              <select
                id="quick-class"
                className="h-8.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-xs font-bold text-slate-800 outline-none focus:border-brand-500 focus:bg-white"
                value={selectedClassId || "all"}
                onChange={(e) => handleSelectClass(e.target.value)}
              >
                {classSummaries.map((c) => (
                  <option key={c.id} value={c.id.toString()}>
                    {c.name}
                  </option>
                ))}
                <option value="all">Tất cả bài tập ({overallAll})</option>
              </select>
            </div>
          </div>

          {/* Class Hero Header Banner */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm">
            <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-500 to-brand-700 rounded-l-2xl" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgb(239_246_255_/_0.7)_0%,_transparent_65%)] pointer-events-none" />

            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-brand-700 text-white px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                    CLASS COURSEWORK
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    Mentor: <strong className="text-slate-800">{currentClass.mentorName}</strong>
                  </span>
                </div>
                <h2 className="text-2xl font-black text-slate-900">{currentClass.name}</h2>
                <p className="text-xs sm:text-sm text-slate-500 max-w-2xl">
                  Theo dõi hạn chót, hoàn thành các bài tập trắc nghiệm hàng ngày và bài tự luận của lớp.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={RotateCcw}
                  onClick={() => handleSelectClass("overview")}
                >
                  Đổi lớp khác
                </Button>
              </div>
            </div>
          </div>

          {/* Status Tabs: Pill Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/80 rounded-xl border border-slate-200/60">
            <button
              type="button"
              onClick={() => {
                setActiveTab("all");
                setPageNumber(1);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "all"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>All Tasks</span>
              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-extrabold text-slate-800">
                {classAssignments.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("pending");
                setPageNumber(1);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "pending"
                  ? "bg-white text-amber-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>To Do (Cần nộp trước hạn)</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                {classAssignments.filter(isAssignmentPending).length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("submitted");
                setPageNumber(1);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "submitted"
                  ? "bg-white text-indigo-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Submitted (Đã nộp)</span>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-800">
                {classAssignments.filter(isSubmissionAwaiting).length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("graded");
                setPageNumber(1);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "graded"
                  ? "bg-white text-emerald-800 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Graded & Feedback</span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                {classAssignments.filter(isSubmissionGraded).length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("overdue");
                setPageNumber(1);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "overdue"
                  ? "bg-white text-rose-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Overdue (Quá hạn)</span>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                {classAssignments.filter(isAssignmentOverdue).length}
              </span>
            </button>
          </div>

          {/* Sub-Filters: Dạng bài tập + Kỹ năng + Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Dạng bài tập */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-700 mr-0.5">Dạng bài:</span>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType("all");
                      setPageNumber(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      selectedType === "all"
                        ? "bg-white text-brand-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType("interactive");
                      setPageNumber(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                      selectedType === "interactive"
                        ? "bg-white text-sky-800 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Sparkles size={11} className="text-sky-600" />
                    Trắc nghiệm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType("written");
                      setPageNumber(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                      selectedType === "written"
                        ? "bg-white text-amber-800 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <FileText size={11} className="text-amber-600" />
                    Tự luận / Tệp
                  </button>
                </div>
              </div>

              {/* Kỹ năng */}
              {availableSkills.length > 0 && (
                <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
                  <label htmlFor="skill-select-inner" className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <BookOpen size={14} className="text-brand-700" />
                    <span>Kỹ năng:</span>
                  </label>
                  <select
                    id="skill-select-inner"
                    className="h-8.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 focus:bg-white"
                    value={selectedSkill}
                    onChange={(e) => {
                      setSelectedSkill(e.target.value);
                      setPageNumber(1);
                    }}
                  >
                    <option value="all">Tất cả kỹ năng</option>
                    {availableSkills.map((skill) => (
                      <option key={skill} value={skill}>
                        {skill}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {isSubFiltered && (
                <Button
                  variant="light"
                  size="sm"
                  icon={RotateCcw}
                  onClick={handleResetSubFilters}
                  className="text-xs text-brand-700"
                >
                  Đặt lại lọc
                </Button>
              )}
            </div>

            {/* Search */}
            <div className="relative sm:w-64">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                className={`${filterControlClassName} rounded-xl border-slate-200 bg-slate-50/70 shadow-2xs focus:bg-white focus:ring-2 focus:ring-brand-100`}
                style={{ paddingLeft: "32px", paddingRight: searchTerm ? "28px" : "12px" }}
                placeholder="Tìm bài tập..."
                maxLength={200}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPageNumber(1);
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setPageNumber(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Assignments Data Table */}
          {paginatedItems.length > 0 ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                <DataTable
                  rows={paginatedItems}
                  columns={columns}
                  emptyTitle="No assignments found"
                />
              </div>
              <Pagination
                page={pageNumber}
                totalPages={totalPages}
                totalCount={totalFiltered}
                pageSize={pageSize}
                onChange={(newPage) => setPageNumber(newPage)}
              />
            </div>
          ) : (
            <EmptyState
              title={
                isSubFiltered
                  ? "Không có bài tập nào phù hợp với bộ lọc"
                  : "Chưa có bài tập nào trong lớp này"
              }
              description={
                isSubFiltered
                  ? "Vui lòng chọn tab trạng thái hoặc dạng bài khác để xem bài tập."
                  : "Giáo viên phụ trách chưa giao bài tập cho lớp này."
              }
              action={
                isSubFiltered ? (
                  <Button variant="secondary" icon={RotateCcw} onClick={handleResetSubFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon={ArrowLeft}
                    onClick={() => handleSelectClass("overview")}
                  >
                    Quay lại danh sách lớp
                  </Button>
                )
              }
            />
          )}
        </div>
      )}
    </main>
  );
}
