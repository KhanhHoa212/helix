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
  Clock3,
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
import { cn } from "@/shared/utils/cn";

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

  // Current view: selected class or "all"
  const selectedClassId = searchParams.get("classId") || "all";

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

  // Helper classification functions matching StudentGradesPage & backend
  const isSubmissionGraded = (a: Assignment) =>
    a.currentSubmission?.status === "Returned";

  const isSubmissionAwaiting = (a: Assignment) => {
    const st = a.currentSubmission?.status;
    return Boolean(st && st !== "NotSubmitted" && st !== "Returned");
  };

  const isSubmissionUnsubmitted = (a: Assignment) => {
    const st = a.currentSubmission?.status;
    return !st || st === "NotSubmitted";
  };

  const isAssignmentOverdue = (a: Assignment) => {
    return isSubmissionUnsubmitted(a) && a.isPastDue;
  };

  const isAssignmentPending = (a: Assignment) => {
    return isSubmissionUnsubmitted(a) && !a.isPastDue;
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
      if (isSubmissionUnsubmitted(a)) item.pendingCount += 1;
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

  // Filter assignments for the selected class (or all if selectedClassId === "all")
  const classAssignments = useMemo(() => {
    if (!selectedClassId || selectedClassId === "all") return rawAssignments;
    return rawAssignments.filter((a) => a.classId.toString() === selectedClassId);
  }, [rawAssignments, selectedClassId]);

  // Counts computed directly on the active classAssignments matching StudentGradesPage
  const counts = useMemo(() => {
    const all = classAssignments.length;
    const graded = classAssignments.filter(isSubmissionGraded).length;
    const submitted = classAssignments.filter(isSubmissionAwaiting).length;
    const pending = classAssignments.filter(isSubmissionUnsubmitted).length;
    const overdue = classAssignments.filter(isAssignmentOverdue).length;
    return { all, graded, submitted, pending, overdue };
  }, [classAssignments]);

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
      // 1. Status Filter
      if (activeTab === "graded" && !isSubmissionGraded(a)) return false;
      if (activeTab === "submitted" && !isSubmissionAwaiting(a)) return false;
      if (activeTab === "pending" && !isSubmissionUnsubmitted(a)) return false;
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
    if (!classIdStr || classIdStr === "all") {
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

      {/* Class Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5 px-1">
            <GraduationCap size={16} className="text-brand-700" />
            Class:
          </span>

          <button
            type="button"
            onClick={() => handleSelectClass("all")}
            className={cn(
              "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
              selectedClassId === "all" || !selectedClassId
                ? "bg-brand-700 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200/80",
            )}
          >
            <Layers size={13} />
            <span>All Classes</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.2 text-[10px] font-extrabold",
                selectedClassId === "all" || !selectedClassId
                  ? "bg-white/20 text-white"
                  : "bg-slate-200 text-slate-800",
              )}
            >
              {rawAssignments.length}
            </span>
          </button>

          {classSummaries.map((c) => {
            const isSelected = selectedClassId === c.id.toString();
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => handleSelectClass(c.id.toString())}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5",
                  isSelected
                    ? "bg-brand-700 text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/80",
                )}
              >
                <span>{c.name}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-extrabold",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-slate-200 text-slate-800",
                  )}
                >
                  {c.totalCount}
                </span>
                {c.mentorName && (
                  <span
                    className={cn(
                      "text-[10px] font-normal hidden lg:inline",
                      isSelected ? "text-brand-100" : "text-slate-500",
                    )}
                  >
                    ({c.mentorName})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {currentClass && (
          <div className="text-xs text-slate-500 flex items-center gap-1.5 px-1 self-end sm:self-auto">
            <span>Class:</span>
            <strong className="text-slate-900">{currentClass.name}</strong>
            <span className="text-slate-400">· Mentor {currentClass.mentorName}</span>
          </div>
        )}
      </div>

      {/* 4 Bento Filter Cards matching StudentGradesPage */}
      <div
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        aria-label="Assignment summary"
        aria-live="polite"
      >
        {[
          {
            label: "All assignments",
            value: counts.all,
            icon: GraduationCap,
            key: "all" as StatusTab,
            badge: "All items",
            badgeColor: "bg-slate-100 text-slate-700 border-slate-200",
            iconColor: "bg-slate-100 text-slate-700",
          },
          {
            label: "Grade returned",
            value: counts.graded,
            icon: Award,
            key: "graded" as StatusTab,
            badge: "Graded",
            badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
            iconColor: "bg-emerald-50 text-emerald-700",
          },
          {
            label: "Awaiting grade",
            value: counts.submitted,
            icon: Clock3,
            key: "submitted" as StatusTab,
            badge: "In review",
            badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
            iconColor: "bg-amber-50 text-amber-700",
          },
          {
            label: "Not submitted",
            value: counts.pending,
            icon: FileCheck,
            key: "pending" as StatusTab,
            badge: "To do",
            badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
            iconColor: "bg-rose-50 text-rose-700",
          },
        ].map(({ label, value, icon: Icon, key, badge, badgeColor, iconColor }) => {
          const isActive = activeTab === key;
          return (
            <button
              type="button"
              key={label}
              onClick={() => {
                setActiveTab(key);
                setPageNumber(1);
              }}
              className={`group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border p-5 shadow-[0_2px_12px_rgb(6,43,74,0.04)] text-left transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${
                isActive
                  ? "border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/20 shadow-md"
                  : "border-slate-200/80 bg-white hover:border-brand-300 hover:shadow-md"
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-slate-900/5 transition-colors ${
                      isActive ? "bg-brand-600 text-white" : iconColor
                    }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {label}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badgeColor}`}
                >
                  {badge}
                </span>
              </div>

              <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
                {value ?? "—"}
              </strong>

              <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                <p className="font-medium text-slate-600">
                  {key === "pending" && counts.overdue > 0
                    ? `${counts.pending - counts.overdue} due soon · ${counts.overdue} overdue`
                    : isActive
                      ? "Filtered view active"
                      : "Click to filter"}
                </p>
              </div>

              <span
                className={`absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl transition-colors ${
                  isActive
                    ? "bg-brand-600"
                    : "bg-slate-100 group-hover:bg-brand-400"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Main Assignments Content Area */}
      <div className="space-y-5">

        {/* Sub-Filters: Type + Skill + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Assignment Type */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700 mr-0.5">Type:</span>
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
                  All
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
                  Quiz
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
                  Written / Essay
                </button>
              </div>
            </div>

            {/* Skill */}
            {availableSkills.length > 0 && (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
                <label htmlFor="skill-select-inner" className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <BookOpen size={14} className="text-brand-700" />
                  <span>Skill:</span>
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
                  <option value="all">All Skills</option>
                  {availableSkills.map((skill) => (
                    <option key={skill} value={skill}>
                      {skill}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quick Overdue Filter */}
            {counts.overdue > 0 && (
              <div className="flex items-center pl-2 border-l border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab((curr) => (curr === "overdue" ? "all" : "overdue"));
                    setPageNumber(1);
                  }}
                  className={cn(
                    "px-2.5 py-1 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center gap-1.5",
                    activeTab === "overdue"
                      ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-300 shadow-2xs"
                      : "bg-white text-slate-600 border-slate-200 hover:border-rose-200 hover:text-rose-600",
                  )}
                >
                  <AlertTriangle size={12} className={activeTab === "overdue" ? "text-rose-600" : "text-slate-400"} />
                  <span>Overdue only ({counts.overdue})</span>
                </button>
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
                Reset filters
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
              placeholder="Search assignments..."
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
                ? "No matching assignments"
                : "No assignments in this class yet"
            }
            description={
              isSubFiltered
                ? "Try selecting a different status tab or clearing your search filters."
                : "The instructor has not assigned any homework for this class yet."
            }
            action={
              isSubFiltered ? (
                <Button variant="secondary" icon={RotateCcw} onClick={handleResetSubFilters}>
                  Clear filters
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={ArrowLeft}
                  onClick={() => handleSelectClass("all")}
                >
                  View all assignments
                </Button>
              )
            }
          />
        )}
      </div>
    </main>
  );
}
