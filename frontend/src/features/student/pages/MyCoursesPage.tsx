import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Search,
  UserCheck,
} from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button, StatusBadge } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { useAuth } from "@/features/auth/AuthContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import type { ClassStatus } from "@/features/coordinator/types";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { Session } from "@/features/sessions/types";
import {
  seedClassCaches,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import { sessionInstant } from "@/features/student/home/homeTime";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";

interface EnrolledClassSummary {
  classId: number;
  className: string;
  courseName: string;
  mentorName: string;
  status?: ClassStatus | string;
  totalSessions: number;
  completedSessions: number;
  upcomingSessions: number;
  nextSession: Session | null;
  sessions: Session[];
  assignmentsCount: number;
  pendingAssignmentsCount: number;
}

function resolveDisplayStatus(item: EnrolledClassSummary): string {
  if (item.status === "Cancelled") return "Cancelled";
  if (item.totalSessions > 0 && item.completedSessions >= item.totalSessions) {
    return "Completed";
  }
  if (item.completedSessions > 0) {
    return "InProgress";
  }
  if (item.upcomingSessions > 0) {
    return "Upcoming";
  }
  return item.status || "Active";
}

export default function MyCoursesPage() {
  const { t } = useTranslation("studentAssignments");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState("");
  const tabParam = searchParams.get("tab");
  const classIdParam = Number(searchParams.get("classId")) || null;
  const activeTab: "enrolled" | "attendance" =
    location.pathname === "/student/attendance" || tabParam === "attendance"
      ? "attendance"
      : "enrolled";
  const selectedAttendanceClassId = classIdParam;

  const switchTab = (nextTab: "enrolled" | "attendance", classId?: number) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === "enrolled") {
      nextParams.delete("tab");
      nextParams.delete("classId");
    } else {
      nextParams.set("tab", nextTab);
      if (classId) nextParams.set("classId", String(classId));
      else nextParams.delete("classId");
    }
    if (
      location.pathname === "/student/attendance" &&
      nextTab !== "attendance"
    ) {
      navigate(`/student/courses?${nextParams.toString()}`, { replace: true });
      return;
    }
    setSearchParams(nextParams, { replace: true });
  };

  const resource = useApiResource(
    async (signal) => {
      const [sessions, classes, assignments] = await Promise.all([
        collectPagedItems((pageNumber) =>
          sessionsApi.list(
            { pageNumber, pageSize: 100, excludeCancelled: true },
            { signal },
          ),
        ),
        collectPagedItems((pageNumber) =>
          classesApi.list({ pageNumber, pageSize: 100 }, { signal }),
        ),
        collectPagedItems((pageNumber) =>
          assignmentsApi.list({ pageNumber, pageSize: 100 }, { signal }),
        ),
      ]);

      seedClassCaches(queryClient, sessions, assignments, Date.now());

      const classDetails = new Map(classes.map((item) => [item.id, item]));
      const classMap = new Map<number, EnrolledClassSummary>();
      const nowMs = Date.now();

      for (const cls of classes) {
        classMap.set(cls.id, {
          classId: cls.id,
          className: cls.name || `${t("workspaceCourse")} #${cls.id}`,
          courseName: cls.courseName ?? "",
          mentorName: cls.mentorName || t("workspaceAssignedMentor"),
          status: cls.status,
          totalSessions: 0,
          completedSessions: 0,
          upcomingSessions: 0,
          nextSession: null,
          sessions: [],
          assignmentsCount: 0,
          pendingAssignmentsCount: 0,
        });
      }

      for (const session of sessions) {
        const existing = classMap.get(session.classId);
        const endMs = sessionInstant(session, "end");
        const isCompleted = session.status === "Done" || endMs <= nowMs;
        const isUpcoming = !isCompleted && endMs > nowMs;

        if (!existing) {
          classMap.set(session.classId, {
            classId: session.classId,
            className:
              session.className ||
              `${t("workspaceCourse")} #${session.classId}`,
            courseName: classDetails.get(session.classId)?.courseName ?? "",
            mentorName: session.mentorName || t("workspaceAssignedMentor"),
            totalSessions: 1,
            completedSessions: isCompleted ? 1 : 0,
            upcomingSessions: isUpcoming ? 1 : 0,
            nextSession: isUpcoming ? session : null,
            sessions: [session],
            assignmentsCount: 0,
            pendingAssignmentsCount: 0,
          });
        } else {
          existing.totalSessions += 1;
          existing.sessions.push(session);
          if (isCompleted) existing.completedSessions += 1;
          if (isUpcoming) {
            existing.upcomingSessions += 1;
            if (
              !existing.nextSession ||
              sessionInstant(session, "start") <
                sessionInstant(existing.nextSession, "start")
            ) {
              existing.nextSession = session;
            }
          }
        }
      }

      for (const summary of classMap.values()) {
        summary.sessions.sort(
          (a, b) =>
            a.sessionDate.localeCompare(b.sessionDate) ||
            a.startTime.localeCompare(b.startTime) ||
            a.id - b.id,
        );
      }

      for (const a of assignments) {
        if (!classMap.has(a.classId)) {
          classMap.set(a.classId, {
            classId: a.classId,
            className: a.className || `${t("workspaceCourse")} #${a.classId}`,
            courseName: classDetails.get(a.classId)?.courseName ?? "",
            mentorName: t("workspaceAssignedMentor"),
            totalSessions: 0,
            completedSessions: 0,
            upcomingSessions: 0,
            nextSession: null,
            sessions: [],
            assignmentsCount: 0,
            pendingAssignmentsCount: 0,
          });
        }
        const summary = classMap.get(a.classId);
        if (summary) {
          summary.assignmentsCount += 1;
          if (
            !a.currentSubmission ||
            a.currentSubmission.status === "NotSubmitted"
          ) {
            summary.pendingAssignmentsCount += 1;
          }
        }
      }

      return {
        enrolledClasses: Array.from(classMap.values()),
      };
    },
    [user?.id],
    {
      queryKey: studentClassKeys.myCourses(user?.id),
      staleTime: 60_000,
    },
  );

  if (resource.loading) {
    return (
      <main className="mx-auto min-w-0 max-w-[1760px]">
        <SkeletonState rows={4} />
      </main>
    );
  }

  if (resource.error) {
    return (
      <main className="mx-auto min-w-0 max-w-[1760px]">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </main>
    );
  }

  const { enrolledClasses } = resource.data || {
    enrolledClasses: [],
  };

  const filteredEnrolled = enrolledClasses.filter(
    (item) =>
      item.className.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.courseName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.mentorName.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const openClass = (item: EnrolledClassSummary) =>
    navigate(`/student/classes/${item.classId}`);

  return (
    <main className="mx-auto min-w-0 max-w-[1760px] space-y-4">
      {/* 1 · Clean Unified Header (matches SessionWorkspacePage) */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              {activeTab === "attendance"
                ? t("workspaceAttendance")
                : t("workspaceClasses")}
            </h1>
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
              {enrolledClasses.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={Calendar}
              className="h-9"
              onClick={() => navigate("/student/timetable")}
            >
              {t("workspaceTimetable")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={BookOpen}
              className="h-9"
              onClick={() => navigate("/student/proficiency")}
            >
              {t("workspaceProfile")}
            </Button>
          </div>
        </div>

        {/* 2 · Big Vibrant Squircle Icon Section Bar + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label={t("workspaceClasses")}
            className="scrollbar-none flex items-center gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              aria-pressed={activeTab === "enrolled"}
              onClick={() => switchTab("enrolled")}
              className={cn(
                "inline-flex h-12 shrink-0 items-center gap-2.5 rounded-2xl border px-3 text-sm font-semibold transition-all",
                activeTab === "enrolled"
                  ? "border-brand-300 bg-brand-50 text-brand-800 shadow-xs"
                  : "border-line bg-surface text-ink hover:bg-surface-hover",
              )}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{t("workspaceClasses")}</span>
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold tabular-nums text-ink-muted">
                {enrolledClasses.length}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={activeTab === "attendance"}
              onClick={() => switchTab("attendance")}
              className={cn(
                "inline-flex h-12 shrink-0 items-center gap-2.5 rounded-2xl border px-3 text-sm font-semibold transition-all",
                activeTab === "attendance"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 shadow-xs"
                  : "border-line bg-surface text-ink hover:bg-surface-hover",
              )}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>{t("workspaceAttendance")}</span>
            </button>
          </nav>

          {activeTab !== "attendance" && (
            <label className="relative w-full sm:w-72">
              <Search
                size={16}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                className="h-10 w-full min-w-0 rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                aria-label={t("workspaceSearchClasses")}
                placeholder={t("workspaceSearchClasses")}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </label>
          )}
        </div>
      </header>

      {/* 3 · Main Surface */}
      {activeTab === "attendance" ? (
        <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <StudentAttendanceReport
            classes={enrolledClasses}
            initialClassId={selectedAttendanceClassId}
            showClassFilter
          />
        </section>
      ) : filteredEnrolled.length ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredEnrolled.map((item) => {
            const displayStatus = resolveDisplayStatus(item);
            const isCompleted = displayStatus === "Completed";
            const progressPct = item.totalSessions
              ? Math.round((item.completedSessions / item.totalSessions) * 100)
              : 0;

            return (
              <article
                key={item.classId}
                className="group relative flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-300"
              >
                {/* Header: Squircle Emblem + Class Title + Truthful Status */}
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-xs",
                      isCompleted ? "bg-emerald-600" : "bg-brand-600",
                    )}
                    aria-hidden="true"
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <BookOpen className="h-5 w-5" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openClass(item)}
                        className="min-w-0 cursor-pointer truncate text-left text-base font-bold text-ink transition-colors group-hover:text-brand-700"
                      >
                        {item.className}
                      </button>
                      <span className="shrink-0">
                        <StatusBadge status={displayStatus} />
                      </span>
                    </div>
                    {item.courseName && (
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {item.courseName}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mentor & Optional Pending Work Count */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <p className="flex min-w-0 items-center gap-1.5">
                    <UserCheck
                      size={14}
                      className="shrink-0 text-ink-subtle"
                      aria-hidden="true"
                    />
                    <span className="truncate" title={item.mentorName}>
                      {item.mentorName}
                    </span>
                  </p>
                  {item.pendingAssignmentsCount > 0 && (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-amber-800">
                      {t("workspacePending")}: {item.pendingAssignmentsCount}
                    </span>
                  )}
                </div>

                {/* Progress Bar (clean, zero nested gray card) */}
                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      {t("workspaceProgress")}
                    </span>
                    <span className="font-semibold tabular-nums text-ink">
                      {item.completedSessions}/{item.totalSessions}
                      <span className="ml-1 font-normal text-ink-subtle">
                        ({progressPct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        isCompleted ? "bg-emerald-600" : "bg-brand-600",
                      )}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Concise Single-Line Next Session Info */}
                <div className="mt-3.5 flex items-center gap-2 text-xs text-ink-muted">
                  <Clock
                    size={14}
                    className={cn(
                      "shrink-0",
                      item.nextSession ? "text-brand-600" : "text-ink-subtle",
                    )}
                    aria-hidden="true"
                  />
                  {item.nextSession ? (
                    <span className="truncate tabular-nums">
                      <span className="font-medium text-ink">
                        {t("workspaceNext")}:
                      </span>{" "}
                      {formatDate(item.nextSession.sessionDate, "DD/MM/YYYY")} ·{" "}
                      {item.nextSession.startTime.slice(0, 5)}–
                      {item.nextSession.endTime.slice(0, 5)}
                    </span>
                  ) : (
                    <span className="truncate text-ink-subtle">
                      {t("workspaceNoNext")}
                    </span>
                  )}
                </div>

                {/* Uniform Clean Footer Actions */}
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={ClipboardCheck}
                    className="h-9"
                    onClick={() => switchTab("attendance", item.classId)}
                  >
                    {t("workspaceAttendance")}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={ArrowRight}
                    className="h-9 min-w-[116px] justify-center"
                    onClick={() => openClass(item)}
                  >
                    {t("workspaceOpenClass")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <EmptyState
            title={t("workspaceNoClasses")}
            description={t("workspaceNoClassesHint")}
            action={
              searchTerm ? (
                <Button variant="secondary" onClick={() => setSearchTerm("")}>
                  {t("workspaceClear")}
                </Button>
              ) : (
                <Button onClick={() => navigate("/student/proficiency")}>
                  {t("workspaceProfile")}
                </Button>
              )
            }
          />
        </section>
      )}
    </main>
  );
}
