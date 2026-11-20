import { VIETNAM_TIME_ZONE } from "@/shared/utils/vietnamTime";
import { studentSkillName, type StudentCopyKey } from "@/features/student/i18n";
import { getLocale, useTranslation } from "@/shared/i18n";
import { useCallback, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Clock3,
  FileCheck,
  FileText,
  GraduationCap,
  Layers,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  Sparkles,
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
import { useApiResource } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import type { Assignment } from "@/features/assignments/types";
import { studentAssignmentEntry } from "@/features/student/assignmentNavigation";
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
const isAssignmentOverdue = (a: Assignment) =>
  isSubmissionUnsubmitted(a) && a.isPastDue;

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
  const { t } = useTranslation("studentAssignments");
  const studentText = useCallback(
    (key: StudentCopyKey, values?: Record<string, string | number>) =>
      t(key, values),
    [t],
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Current view: selected class or "all"
  const selectedClassId = searchParams.get("classId") || "all";

  // Filters within class assignments view
  const [activeTab, setActiveTab] = useState<StatusTab>("all");
  const [selectedType, setSelectedType] = useState<AssignmentTypeFilter>("all");
  const [selectedSkill, setSelectedSkill] = useState<string>("all");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"session" | "table">("session");
  const [expandedSessionKeys, setExpandedSessionKeys] = useState<
    Record<string, boolean>
  >({});
  const [searchTerm, setSearchTerm] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  // Load assignments and sessions (to capture all enrolled classes and mentors)
  const resource = useApiResource(async (signal) => {
    const [assignmentsData, sessionsData] = await Promise.all([
      collectPagedItems((pageNumber) =>
        assignmentsApi.list({ pageNumber, pageSize: 100 }, { signal }),
      ).catch(() => []),
      collectPagedItems((pageNumber) =>
        sessionsApi.list(
          { pageNumber, pageSize: 100, excludeCancelled: true },
          { signal },
        ),
      ).catch(() => []),
    ]);

    return {
      assignments: assignmentsData,
      sessions: sessionsData,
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

  // Compile list of classes with metrics
  const classSummaries = useMemo<ClassCardSummary[]>(() => {
    const map = new Map<number, ClassCardSummary>();

    // 1. Initialize from assignments
    for (const a of rawAssignments) {
      if (!a.classId) continue;
      if (!map.has(a.classId)) {
        map.set(a.classId, {
          id: a.classId,
          name: a.className || studentText("class", { classNumber: a.classId }),
          mentorName: "",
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
          name: s.className || studentText("class", { classNumber: s.classId }),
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

    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [rawAssignments, rawSessions, studentText]);

  // The currently active class if a class is selected
  const currentClass = useMemo(() => {
    if (!selectedClassId || selectedClassId === "all") return null;
    return (
      classSummaries.find((c) => c.id.toString() === selectedClassId) || {
        id: Number(selectedClassId),
        name: studentText("class", { classNumber: selectedClassId }),
        mentorName: "Teacher",
        totalCount: 0,
        pendingCount: 0,
        submittedCount: 0,
        gradedCount: 0,
        overdueCount: 0,
      }
    );
  }, [selectedClassId, classSummaries, studentText]);

  // Filter assignments for the selected class (or all if selectedClassId === "all")
  const classAssignments = useMemo(() => {
    if (!selectedClassId || selectedClassId === "all") return rawAssignments;
    return rawAssignments.filter(
      (a) => a.classId.toString() === selectedClassId,
    );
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

  // Unique available sessions for the selected class/course
  const availableSessions = useMemo(() => {
    const relevantSessions = rawSessions.filter((s) => {
      if (!selectedClassId || selectedClassId === "all") return true;
      return s.classId.toString() === selectedClassId;
    });

    const sessionMap = new Map<
      number,
      { id: number; title: string; date?: string; className: string }
    >();
    for (const s of relevantSessions) {
      sessionMap.set(s.id, {
        id: s.id,
        title: s.title || studentText("session", { sessionNumber: s.id }),
        date: s.sessionDate,
        className: s.className,
      });
    }
    for (const a of classAssignments) {
      if (a.sessionId && !sessionMap.has(a.sessionId)) {
        sessionMap.set(a.sessionId, {
          id: a.sessionId,
          title:
            a.sessionTitle ||
            studentText("session", { sessionNumber: a.sessionId }),
          className: a.className,
        });
      }
    }
    return Array.from(sessionMap.values()).sort((a, b) => {
      if (a.date && b.date) return a.date.localeCompare(b.date);
      return a.id - b.id;
    });
  }, [rawSessions, classAssignments, selectedClassId, studentText]);

  // Filtered assignments within the active view
  const filteredAssignments = useMemo(() => {
    return classAssignments.filter((a) => {
      // 1. Status Filter
      if (activeTab === "graded" && !isSubmissionGraded(a)) return false;
      if (activeTab === "submitted" && !isSubmissionAwaiting(a)) return false;
      if (activeTab === "pending" && !isSubmissionUnsubmitted(a)) return false;
      if (activeTab === "overdue" && !isAssignmentOverdue(a)) return false;

      // 2. Assignment Type filter
      if (selectedType === "interactive" && !a.hasInteractiveExercise)
        return false;
      if (selectedType === "written" && a.hasInteractiveExercise) return false;

      // 3. Skill filter
      if (selectedSkill !== "all" && a.skillAreaName !== selectedSkill)
        return false;

      // 4. Session / Slot filter
      if (selectedSessionId !== "all") {
        if (selectedSessionId === "none") {
          if (a.sessionId) return false;
        } else {
          if (a.sessionId?.toString() !== selectedSessionId) return false;
        }
      }

      // 5. Search query
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = a.title.toLowerCase().includes(query);
        const matchesClass = (a.className || "").toLowerCase().includes(query);
        const matchesSession = (a.sessionTitle || "")
          .toLowerCase()
          .includes(query);
        const matchesSkill = (a.skillAreaName || "")
          .toLowerCase()
          .includes(query);
        const matchesInst = (a.instructions || "")
          .toLowerCase()
          .includes(query);
        if (
          !matchesTitle &&
          !matchesClass &&
          !matchesSession &&
          !matchesSkill &&
          !matchesInst
        ) {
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
    selectedSessionId,
    searchTerm,
  ]);

  interface SessionGroup {
    sessionId: number | null;
    classId: number | null;
    title: string;
    sessionDate?: string;
    startTime?: string;
    endTime?: string;
    className?: string;
    mentorName?: string;
    items: Assignment[];
  }

  const totalFiltered = filteredAssignments.length;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  const currentPage = Math.min(pageNumber, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAssignments.slice(start, start + pageSize);
  }, [filteredAssignments, currentPage, pageSize]);

  // Group only the current page so session cards and the table share the same limit.
  const sessionGroups = useMemo<SessionGroup[]>(() => {
    const map = new Map<string, SessionGroup>();

    const sorted = [...paginatedItems].sort(
      (a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime(),
    );

    for (const a of sorted) {
      const key = a.sessionId
        ? `session-${a.sessionId}`
        : `general-${a.classId}`;
      if (!map.has(key)) {
        const foundSession = rawSessions.find((s) => s.id === a.sessionId);
        map.set(key, {
          sessionId: a.sessionId || null,
          classId: a.classId || foundSession?.classId || null,
          title: a.sessionId
            ? a.sessionTitle ||
              foundSession?.title ||
              studentText("session", { sessionNumber: a.sessionId })
            : a.className
              ? studentText("classCoursework", { name: a.className })
              : studentText("generalCourseworkExtraPractice"),
          sessionDate: foundSession?.sessionDate,
          startTime: foundSession?.startTime,
          endTime: foundSession?.endTime,
          className: a.className,
          mentorName: foundSession?.mentorName,
          items: [],
        });
      }
      map.get(key)!.items.push(a);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.sessionId === null && b.sessionId === null)
        return (
          (a.className ?? "").localeCompare(b.className ?? "") ||
          (a.classId ?? 0) - (b.classId ?? 0)
        );
      if (a.sessionId === null) return 1;
      if (b.sessionId === null) return -1;
      if (a.sessionDate && b.sessionDate)
        return a.sessionDate.localeCompare(b.sessionDate);
      return (a.sessionId || 0) - (b.sessionId || 0);
    });
  }, [paginatedItems, rawSessions, studentText]);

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
    setSelectedSessionId("all");
    setSearchTerm("");
    setPageNumber(1);
  };

  const handleResetSubFilters = () => {
    setActiveTab("all");
    setSelectedType("all");
    setSelectedSkill("all");
    setSelectedSessionId("all");
    setSearchTerm("");
    setPageNumber(1);
  };

  const isSubFiltered =
    activeTab !== "all" ||
    selectedType !== "all" ||
    selectedSkill !== "all" ||
    selectedSessionId !== "all" ||
    Boolean(searchTerm.trim());

  // Columns for assignments table
  const columns: DataTableColumn<Assignment>[] = [
    {
      key: "title",
      label: studentText("assignmentType"),
      render: (row) => {
        const isInteractive = Boolean(row.hasInteractiveExercise);
        return (
          <div className="grid gap-1.5 py-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong
                className="text-sm font-bold text-ink hover:text-brand-700 cursor-pointer"
                onClick={() => navigate(studentAssignmentEntry(row))}
              >
                {row.title}
              </strong>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isInteractive ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                  <Sparkles size={11} className="text-sky-600" />{" "}
                  {studentText("dailyQuizPractice")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  <FileText size={11} className="text-amber-600" />{" "}
                  {studentText("writtenHomeworkEssay")}
                </span>
              )}

              {/* Show class name if viewing all classes */}
              {/* Show class name if viewing all classes */}
              {(!selectedClassId || selectedClassId === "all") && (
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <GraduationCap size={12} className="text-brand-700" />{" "}
                  {row.className}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      key: "session",
      label: studentText("classSlot"),
      render: (row) => (
        <div className="grid gap-1 py-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <GraduationCap size={13} className="text-brand-700 shrink-0" />
            <span className="truncate max-w-[130px]">{row.className}</span>
          </span>
          {row.sessionTitle ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-800">
              <CalendarDays size={11} className="text-purple-600 shrink-0" />
              <span className="truncate max-w-[130px]">{row.sessionTitle}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
              {studentText("generalCoursework")}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "skillAreaName",
      label: studentText("skill"),
      render: (row) => (
        <span
          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${getSkillBadgeStyle(
            row.skillAreaName,
          )}`}
        >
          {studentSkillName(row.skillAreaName)}
        </span>
      ),
    },
    {
      key: "deadline",
      label: studentText("deadlineTiming"),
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
              {d.toLocaleDateString(getLocale(), {
                timeZone: VIETNAM_TIME_ZONE,
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>

            {hasSub ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 size={12} /> {studentText("submittedOnTime")}
              </span>
            ) : isPastDue ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600">
                <AlertTriangle size={12} /> {studentText("overdue")}
              </span>
            ) : diffDays <= 1 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                <Clock size={12} /> {studentText("dueTodayUrgent")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <Clock size={12} /> {studentText("dueIn")} {diffDays}{" "}
                {studentText("days")}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      label: studentText("statusScore"),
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
                    / {row.maxScore} {studentText("pts")}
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
              <span className="text-[11px] text-ink-muted">
                {studentText("awaitingGrading")}
              </span>
            </div>
          );
        }

        if (isPastDue) {
          return (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
              <AlertTriangle size={12} /> {studentText("pastDue")}
            </span>
          );
        }

        return (
          <div className="grid gap-0.5">
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">
              {studentText("notSubmitted")}
            </span>
            <span className="text-[11px] text-ink-subtle">
              {row.maxScore} {studentText("ptsMax")}
            </span>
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
              onClick={() => navigate(studentAssignmentEntry(row))}
            >
              {studentText("reviewFeedback")}
            </Button>
          );
        }

        if (hasSubmitted) {
          return (
            <Button
              size="sm"
              variant="secondary"
              icon={FileCheck}
              onClick={() => navigate(studentAssignmentEntry(row))}
            >
              {studentText("viewSubmission")}
            </Button>
          );
        }

        return (
          <Button
            size="sm"
            variant="primary"
            icon={ArrowRight}
            onClick={() => navigate(studentAssignmentEntry(row))}
          >
            {isInteractive
              ? studentText("startQuiz")
              : studentText("submitWork")}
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
      {/* Standardized Page Header */}
      <PageHeader
        eyebrow="STUDENT · COURSEWORK & ASSIGNMENTS"
        title={studentText("assignmentsInteractiveExercises")}
        description={studentText(
          "selectYourClassToTrackCourseworkSubmitHomework",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={GraduationCap}
              onClick={() => navigate("/student/courses")}
            >
              {studentText("myCourses")}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Award}
              onClick={() => navigate("/student/grades")}
            >
              {studentText("gradesFeedback")}
            </Button>
          </div>
        }
      />

      {/* Class Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5 px-1">
            <GraduationCap size={16} className="text-brand-700" />
            {studentText("class2")}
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
            <span>{studentText("allClasses")}</span>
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
            <span>{studentText("class2")}</span>
            <strong className="text-slate-900">{currentClass.name}</strong>
            <span className="text-slate-400">
              {studentText("mentor")} {currentClass.mentorName}
            </span>
          </div>
        )}
      </div>

      {/* 4 Bento Filter Cards matching StudentGradesPage */}
      <div
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        aria-label={studentText("assignmentSummary")}
        aria-live="polite"
      >
        {[
          {
            label: studentText("allAssignments"),
            value: counts.all,
            icon: GraduationCap,
            key: "all" as StatusTab,
            badge: studentText("allItems"),
            badgeColor: "bg-slate-100 text-slate-700 border-slate-200",
            iconColor: "bg-slate-100 text-slate-700",
          },
          {
            label: studentText("gradeReturned"),
            value: counts.graded,
            icon: Award,
            key: "graded" as StatusTab,
            badge: "Graded",
            badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
            iconColor: "bg-emerald-50 text-emerald-700",
          },
          {
            label: studentText("awaitingGrade"),
            value: counts.submitted,
            icon: Clock3,
            key: "submitted" as StatusTab,
            badge: studentText("inReview"),
            badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
            iconColor: "bg-amber-50 text-amber-700",
          },
          {
            label: studentText("notSubmitted"),
            value: counts.pending,
            icon: FileCheck,
            key: "pending" as StatusTab,
            badge: studentText("toDo"),
            badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
            iconColor: "bg-rose-50 text-rose-700",
          },
        ].map(
          ({ label, value, icon: Icon, key, badge, badgeColor, iconColor }) => {
            const isActive = activeTab === key;
            return (
              <button
                type="button"
                key={label}
                onClick={() => {
                  setActiveTab(key);
                  setPageNumber(1);
                }}
                className={`group relative flex min-w-0 min-h-[140px] flex-col overflow-hidden rounded-2xl border p-5 shadow-xs text-left transition-colors cursor-pointer ${
                  isActive
                    ? "border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/20"
                    : "border-line bg-white hover:border-brand-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-slate-900/5 transition-colors ${
                        isActive ? "bg-brand-600 text-white" : iconColor
                      }`}
                    >
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 break-words text-[11px] font-bold uppercase tracking-wider text-slate-500">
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
                      ? studentText("dueSoonOverdue", {
                          dueSoon: counts.pending - counts.overdue,
                          overdue: counts.overdue,
                        })
                      : isActive
                        ? studentText("filteredViewActive")
                        : studentText("clickToFilter")}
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
          },
        )}
      </div>

      {/* Main Assignments Content Area */}
      <div className="space-y-5">
        {/* Sub-Filters: Type + Skill + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Assignment Type */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700 mr-0.5">
                {studentText("type")}
              </span>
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
                  {studentText("all")}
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
                  {studentText("quiz")}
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
                  {studentText("writtenEssay")}
                </button>
              </div>
            </div>

            {/* Skill */}
            {availableSkills.length > 0 && (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
                <label
                  htmlFor="skill-select-inner"
                  className="text-xs font-bold text-slate-700 flex items-center gap-1"
                >
                  <BookOpen size={14} className="text-brand-700" />
                  <span>{studentText("skill2")}</span>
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
                  <option value="all">{studentText("allSkills")}</option>
                  {availableSkills.map((skill) => (
                    <option key={skill} value={skill}>
                      {studentSkillName(skill)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Session / Slot Filter */}
            {availableSessions.length > 0 && (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
                <label
                  htmlFor="session-select-inner"
                  className="text-xs font-bold text-slate-700 flex items-center gap-1"
                >
                  <CalendarDays size={14} className="text-purple-600" />
                  <span>{studentText("slot")}</span>
                </label>
                <select
                  id="session-select-inner"
                  className="h-8.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2 text-xs font-semibold text-slate-800 outline-none focus:border-brand-500 focus:bg-white max-w-[170px]"
                  value={selectedSessionId}
                  onChange={(e) => {
                    setSelectedSessionId(e.target.value);
                    setPageNumber(1);
                  }}
                >
                  <option value="all">{studentText("allSlotsSessions")}</option>
                  <option value="none">
                    {studentText("generalCourseworkNoSlot")}
                  </option>
                  {availableSessions.map((s) => (
                    <option key={s.id} value={s.id.toString()}>
                      {s.title}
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
                    setActiveTab((curr) =>
                      curr === "overdue" ? "all" : "overdue",
                    );
                    setPageNumber(1);
                  }}
                  className={cn(
                    "px-2.5 py-1 text-xs font-bold rounded-xl border transition-all cursor-pointer flex items-center gap-1.5",
                    activeTab === "overdue"
                      ? "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-300 shadow-2xs"
                      : "bg-white text-slate-600 border-slate-200 hover:border-rose-200 hover:text-rose-600",
                  )}
                >
                  <AlertTriangle
                    size={12}
                    className={
                      activeTab === "overdue"
                        ? "text-rose-600"
                        : "text-slate-400"
                    }
                  />
                  <span>
                    {studentText("overdueOnly")}
                    {counts.overdue})
                  </span>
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
                {studentText("resetFilters")}
              </Button>
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {/* View Mode Toggle: Edunext Slot view vs Table view */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50/70 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("session")}
                title={studentText("groupBySessionSlots")}
                className={cn(
                  "px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
                  viewMode === "session"
                    ? "bg-white text-brand-900 shadow-2xs font-extrabold"
                    : "text-slate-500 hover:text-slate-800",
                )}
              >
                <LayoutGrid
                  size={13}
                  className={
                    viewMode === "session" ? "text-brand-700" : "text-slate-400"
                  }
                />
                <span>{studentText("sessionSlots")}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                title={studentText("viewTabularList")}
                className={cn(
                  "px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5",
                  viewMode === "table"
                    ? "bg-white text-brand-900 shadow-2xs font-extrabold"
                    : "text-slate-500 hover:text-slate-800",
                )}
              >
                <List
                  size={13}
                  className={
                    viewMode === "table" ? "text-brand-700" : "text-slate-400"
                  }
                />
                <span>{studentText("tableView")}</span>
              </button>
            </div>

            {/* Search */}
            <div className="relative min-w-0 w-full sm:w-60">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                className={`${filterControlClassName} w-full min-w-0 rounded-xl border-slate-200 bg-slate-50/70 shadow-2xs focus:bg-white focus:ring-2 focus:ring-brand-100`}
                style={{
                  paddingLeft: "32px",
                  paddingRight: searchTerm ? "28px" : "12px",
                }}
                placeholder={studentText("searchAssignments")}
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
        </div>

        {/* Content Display: Edunext Slot Grouping or Table View */}
        {filteredAssignments.length > 0 ? (
          viewMode === "session" ? (
            /* Edunext Slot View Mode */
            <div className="space-y-4">
              {sessionGroups.map((group, groupIdx) => {
                const groupKey = group.sessionId
                  ? `s-${group.sessionId}`
                  : `general-${group.classId}`;
                const isExpanded = expandedSessionKeys[groupKey] ?? true;
                const toggleExpanded = () => {
                  setExpandedSessionKeys((prev) => ({
                    ...prev,
                    [groupKey]: !isExpanded,
                  }));
                };

                const groupCompleted = group.items.filter(
                  (item) =>
                    isSubmissionGraded(item) || isSubmissionAwaiting(item),
                ).length;
                const groupOverdue =
                  group.items.filter(isAssignmentOverdue).length;
                const groupTotal = group.items.length;
                const allDone = groupCompleted === groupTotal;

                return (
                  <div
                    key={groupKey}
                    className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs hover:border-brand-200 transition-all"
                  >
                    {/* Session / Slot Header */}
                    <div
                      onClick={toggleExpanded}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:px-5 bg-gradient-to-r from-slate-50/90 via-white to-slate-50/50 border-b border-slate-100 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "grid h-10 w-10 shrink-0 place-items-center rounded-xl font-extrabold text-xs shadow-2xs",
                            allDone
                              ? "bg-emerald-600 text-white"
                              : groupOverdue > 0
                                ? "bg-rose-600 text-white"
                                : "bg-brand-700 text-white",
                          )}
                        >
                          {group.sessionId
                            ? `S${groupIdx + 1}`
                            : studentText("generalShort")}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                              {group.title}
                            </h3>
                            {group.sessionId && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-extrabold text-purple-800 uppercase tracking-wider">
                                {studentText("slot2")}
                                {groupIdx + 1}
                              </span>
                            )}
                            {group.className &&
                              (!selectedClassId ||
                                selectedClassId === "all") && (
                                <span className="inline-flex items-center gap-1 text-xs text-brand-700 font-bold">
                                  <GraduationCap size={12} /> {group.className}
                                </span>
                              )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
                            {group.sessionDate && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar
                                  size={12}
                                  className="text-slate-400"
                                />
                                {new Date(group.sessionDate).toLocaleDateString(
                                  getLocale(),
                                  {
                                    weekday: "short",
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  },
                                )}
                                {group.startTime &&
                                  ` · ${group.startTime} - ${group.endTime}`}
                              </span>
                            )}
                            {group.mentorName && (
                              <span className="inline-flex items-center gap-1 text-slate-400">
                                {studentText("mentor2")}{" "}
                                <strong className="text-slate-700 font-semibold">
                                  {group.mentorName}
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-auto shrink-0">
                        {group.sessionId && group.classId && (
                          <Button
                            size="sm"
                            variant="light"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(
                                `/student/classes/${group.classId}/sessions/${group.sessionId}`,
                              );
                            }}
                            className="h-7 px-2.5 text-xs text-brand-700 font-bold"
                          >
                            {studentText("slotResources")}
                          </Button>
                        )}
                        <span
                          className={cn(
                            "px-2.5 py-1 rounded-full text-xs font-extrabold border",
                            allDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : groupOverdue > 0
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : "bg-amber-50 text-amber-700 border-amber-200",
                          )}
                        >
                          {groupCompleted}/{groupTotal}{" "}
                          {studentText("completed")}
                          {groupOverdue > 0
                            ? studentText("overdue2", { count: groupOverdue })
                            : ""}
                        </span>

                        <button
                          type="button"
                          className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          aria-label={
                            isExpanded
                              ? studentText("collapseSession")
                              : studentText("expandSession")
                          }
                        >
                          {isExpanded ? (
                            <ChevronUp size={16} />
                          ) : (
                            <ChevronDown size={16} />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Assignment items in this session slot */}
                    {isExpanded && (
                      <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 bg-slate-50/30">
                        {group.items.map((a) => {
                          const isInteractive = Boolean(
                            a.hasInteractiveExercise,
                          );
                          const sub = a.currentSubmission;
                          const isGraded = sub?.status === "Returned";
                          const hasSubmitted = Boolean(
                            sub && sub.status !== "NotSubmitted",
                          );
                          const grade = sub?.currentGrade;
                          const d = new Date(a.deadline);
                          const diffMs = d.getTime() - Date.now();
                          const diffDays = Math.ceil(
                            diffMs / (1000 * 60 * 60 * 24),
                          );

                          return (
                            <div
                              key={a.id}
                              className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs hover:shadow-xs hover:border-brand-300 transition-all duration-150"
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isInteractive ? (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                                        <Sparkles
                                          size={11}
                                          className="text-sky-600"
                                        />{" "}
                                        {studentText("dailyQuiz")}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                                        <FileText
                                          size={11}
                                          className="text-amber-600"
                                        />{" "}
                                        {studentText("writtenEssay2")}
                                      </span>
                                    )}
                                    <span
                                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getSkillBadgeStyle(
                                        a.skillAreaName,
                                      )}`}
                                    >
                                      {studentSkillName(a.skillAreaName)}
                                    </span>
                                  </div>

                                  {/* Status badge */}
                                  {isGraded && grade ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                      <Award size={12} /> {grade.score} /{" "}
                                      {a.maxScore} {studentText("pts")}
                                    </span>
                                  ) : hasSubmitted ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                      <Clock3 size={12} />{" "}
                                      {studentText("inReview")}
                                    </span>
                                  ) : a.isPastDue ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                                      <AlertTriangle size={12} />{" "}
                                      {studentText("overdue")}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                                      {studentText("toDo2")} {a.maxScore}{" "}
                                      {studentText("pts")}
                                    </span>
                                  )}
                                </div>

                                <h4
                                  onClick={() =>
                                    navigate(studentAssignmentEntry(a))
                                  }
                                  className="text-sm font-bold text-slate-900 hover:text-brand-700 cursor-pointer line-clamp-2 leading-snug"
                                  title={a.title}
                                >
                                  {a.title}
                                </h4>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                  {a.className && (
                                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                                      <GraduationCap
                                        size={11}
                                        className="text-brand-700"
                                      />
                                      {a.className}
                                    </span>
                                  )}
                                  {a.sessionTitle && (
                                    <span className="inline-flex items-center gap-1 rounded bg-purple-50 border border-purple-200/70 px-2 py-0.5 font-semibold text-purple-800">
                                      <CalendarDays
                                        size={11}
                                        className="text-purple-600"
                                      />
                                      {a.sessionTitle}
                                    </span>
                                  )}
                                </div>

                                {a.instructions && (
                                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                                    {a.instructions}
                                  </p>
                                )}
                              </div>

                              <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                <div className="text-xs text-slate-500 flex items-center gap-1">
                                  <Calendar
                                    size={12}
                                    className="text-slate-400"
                                  />
                                  <span>
                                    {studentText("due")}{" "}
                                    {d.toLocaleDateString(getLocale(), {
                                      timeZone: VIETNAM_TIME_ZONE,
                                      month: "short",
                                      day: "numeric",
                                    })}
                                  </span>
                                  {!hasSubmitted &&
                                    !a.isPastDue &&
                                    diffDays <= 1 && (
                                      <span className="text-[10px] font-extrabold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                        {studentText("dueSoon")}
                                      </span>
                                    )}
                                </div>

                                <div>
                                  {isGraded ? (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      icon={Award}
                                      onClick={() =>
                                        navigate(studentAssignmentEntry(a))
                                      }
                                      className="h-8 text-xs font-bold"
                                    >
                                      {studentText("reviewFeedback")}
                                    </Button>
                                  ) : hasSubmitted ? (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      icon={FileCheck}
                                      onClick={() =>
                                        navigate(studentAssignmentEntry(a))
                                      }
                                      className="h-8 text-xs font-bold"
                                    >
                                      {studentText("viewSubmission")}
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      icon={ArrowRight}
                                      onClick={() =>
                                        navigate(studentAssignmentEntry(a))
                                      }
                                      className="h-8 text-xs font-bold shadow-xs"
                                    >
                                      {isInteractive
                                        ? studentText("startQuiz")
                                        : studentText("submitWork")}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Flat Table View Mode */
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs">
                <DataTable
                  rows={paginatedItems}
                  columns={columns}
                  emptyTitle={studentText("noAssignmentsFound")}
                />
              </div>
            </div>
          )
        ) : (
          <EmptyState
            title={
              isSubFiltered
                ? studentText("noMatchingAssignments")
                : studentText("noAssignmentsInThisClassYet")
            }
            description={
              isSubFiltered
                ? studentText("trySelectingADifferentStatusTabOrClearing")
                : studentText("theInstructorHasNotAssignedAnyHomeworkFor")
            }
            action={
              isSubFiltered ? (
                <Button
                  variant="secondary"
                  icon={RotateCcw}
                  onClick={handleResetSubFilters}
                >
                  {studentText("clearFilters")}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={ArrowLeft}
                  onClick={() => handleSelectClass("all")}
                >
                  {studentText("viewAllAssignments")}
                </Button>
              )
            }
          />
        )}
        <Pagination
          page={currentPage}
          totalPages={totalPages}
          totalCount={totalFiltered}
          pageSize={pageSize}
          onChange={setPageNumber}
          hideOnSinglePage
        />
      </div>
    </main>
  );
}
