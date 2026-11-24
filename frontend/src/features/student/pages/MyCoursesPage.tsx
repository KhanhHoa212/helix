import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Clock,
  FileText,
  Search,
  UserCheck,
} from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button, StatusBadge, Tabs } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import { StudentWorkspaceHeader } from "@/features/student/components/StudentWorkspaceHeader";
import { getLocale, useTranslation } from "@/shared/i18n";
import { sessionInstant } from "@/features/student/home/homeTime";
import { formatDate } from "@/shared/utils/date";
import type { Session } from "@/features/sessions/types";

interface EnrolledClassSummary {
  classId: number;
  className: string;
  mentorName: string;
  totalSessions: number;
  completedSessions: number;
  upcomingSessions: number;
  nextSession: Session | null;
  sessions: Session[];
  assignmentsCount: number;
  pendingAssignmentsCount: number;
}

export default function MyCoursesPage() {
  const { t } = useTranslation("studentAssignments");
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState("");
  const tabParam = searchParams.get("tab");
  const classIdParam = Number(searchParams.get("classId")) || null;
  const activeTab: "enrolled" | "attendance" | "curriculum" =
    location.pathname === "/student/attendance" || tabParam === "attendance"
      ? "attendance"
      : tabParam === "curriculum"
        ? "curriculum"
        : "enrolled";
  const selectedAttendanceClassId = classIdParam;

  const switchTab = (
    nextTab: "enrolled" | "attendance" | "curriculum",
    classId?: number,
  ) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === "enrolled") {
      nextParams.delete("tab");
      nextParams.delete("classId");
    } else {
      nextParams.set("tab", nextTab);
      if (classId) nextParams.set("classId", String(classId));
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

  const resource = useApiResource(async (signal) => {
    const [sessions, courses, assignments] = await Promise.all([
      collectPagedItems((pageNumber) =>
        sessionsApi.list(
          { pageNumber, pageSize: 100, excludeCancelled: true },
          { signal },
        ),
      ),
      collectPagedItems((pageNumber) =>
        coursesApi.list({ pageNumber, pageSize: 100 }, { signal }),
      ),
      collectPagedItems((pageNumber) =>
        assignmentsApi.list({ pageNumber, pageSize: 100 }, { signal }),
      ),
    ]);

    // Group sessions by classId to build enrolled class summaries
    const classMap = new Map<number, EnrolledClassSummary>();

    for (const session of sessions) {
      const existing = classMap.get(session.classId);
      const isUpcoming =
        session.status === "Upcoming" &&
        sessionInstant(session, "end") > Date.now();
      const isCompleted = session.status === "Done";

      if (!existing) {
        classMap.set(session.classId, {
          classId: session.classId,
          className:
            session.className || `${t("workspaceCourse")} #${session.classId}`,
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
      curriculumCourses: courses,
      totalSessionsCount: sessions.length,
    };
  }, []);

  if (resource.loading) {
    return <SkeletonState />;
  }

  if (resource.error) {
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  }

  const { enrolledClasses, curriculumCourses, totalSessionsCount } =
    resource.data || {
      enrolledClasses: [],
      curriculumCourses: [],
      totalSessionsCount: 0,
    };

  const filteredEnrolled = enrolledClasses.filter(
    (item) =>
      item.className.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.mentorName.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const filteredCurriculum = curriculumCourses.filter(
    (course) =>
      course.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (course.description &&
        course.description.toLowerCase().includes(searchTerm.toLowerCase())),
  );

  const openClass = (item: EnrolledClassSummary) =>
    navigate(`/student/classes/${item.classId}`);
  const headerTitle =
    activeTab === "attendance"
      ? t("workspaceAttendance")
      : activeTab === "curriculum"
        ? t("workspaceCurriculum")
        : t("workspaceClasses");
  const headerHint =
    activeTab === "attendance"
      ? t("workspaceAttendanceHint")
      : activeTab === "curriculum"
        ? t("workspaceCurriculumHint")
        : t("workspaceClassesHint");
  const headerCount =
    activeTab === "curriculum"
      ? curriculumCourses.length
      : enrolledClasses.length;
  return (
    <main className="mx-auto min-w-0 max-w-6xl space-y-4">
      <StudentWorkspaceHeader
        title={headerTitle}
        count={headerCount}
        hint={headerHint}
        actions={
          <>
            <Button
              size="sm"
              variant="secondary"
              icon={Calendar}
              onClick={() => navigate("/student/timetable")}
            >
              {t("workspaceTimetable")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={BookOpen}
              onClick={() => navigate("/student/learning-profile")}
            >
              {t("workspaceProfile")}
            </Button>
          </>
        }
      />
      <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex min-w-0 flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <Tabs
            label={t("workspaceClasses")}
            active={activeTab}
            onChange={(key) => switchTab(key as typeof activeTab)}
            items={[
              {
                key: "enrolled",
                label: `${t("workspaceClasses")} (${enrolledClasses.length})`,
              },
              {
                key: "attendance",
                label: `${t("workspaceAttendance")} (${totalSessionsCount})`,
              },
              {
                key: "curriculum",
                label: `${t("workspaceCurriculum")} (${curriculumCourses.length})`,
              },
            ]}
          />
          {activeTab !== "attendance" && (
            <div className="relative mb-5 w-full lg:w-72 lg:shrink-0">
              <Search
                size={16}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                className="h-10 w-full min-w-0 rounded-xl border border-line bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-600/20"
                aria-label={
                  activeTab === "enrolled"
                    ? t("workspaceSearchClasses")
                    : t("workspaceSearchCourses")
                }
                placeholder={
                  activeTab === "enrolled"
                    ? t("workspaceSearchClasses")
                    : t("workspaceSearchCourses")
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          )}
        </div>
        {activeTab === "attendance" ? (
          <StudentAttendanceReport
            classes={enrolledClasses}
            initialClassId={selectedAttendanceClassId}
            showClassFilter
          />
        ) : activeTab === "enrolled" ? (
          filteredEnrolled.length ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredEnrolled.map((item) => (
                <article
                  key={item.classId}
                  className="group relative flex min-w-0 flex-col rounded-2xl border border-line bg-white p-5 transition-all hover:border-brand-400 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openClass(item)}
                      className="min-w-0 break-words text-left text-base font-bold text-ink transition-colors group-hover:text-brand-700 cursor-pointer"
                    >
                      {item.className}
                    </button>
                    <StatusBadge status="Active" />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
                    <p className="flex min-w-0 items-center gap-2">
                      <UserCheck size={15} className="shrink-0 text-brand-700" />
                      <span className="truncate" title={item.mentorName}>
                        {item.mentorName}
                      </span>
                    </p>
                    {item.pendingAssignmentsCount > 0 && (
                      <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        {t("workspacePending")}: {item.pendingAssignmentsCount}
                      </span>
                    )}
                  </div>
                  <div className="my-4 space-y-2 rounded-xl border border-line/80 bg-surface-muted p-3.5">
                    <div className="flex justify-between gap-2 text-xs text-ink-muted">
                      <span>{t("workspaceProgress")}</span>
                      <span className="font-semibold tabular-nums text-ink">
                        {item.completedSessions}/{item.totalSessions}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full bg-brand-600"
                        style={{
                          width: `${item.totalSessions ? (item.completedSessions / item.totalSessions) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="mb-3 rounded-xl border border-brand-200/80 bg-brand-50/70 px-3 py-2 text-xs">
                    <p className="flex items-center gap-2 font-medium text-brand-800">
                      <Clock size={14} />
                      {item.nextSession
                        ? t("workspaceNext")
                        : t("workspaceNoNext")}
                    </p>
                    {item.nextSession && (
                      <p className="mt-1 pl-5 text-ink">
                        {formatDate(item.nextSession.sessionDate)} ·{" "}
                        {item.nextSession.startTime.slice(0, 5)}–
                        {item.nextSession.endTime.slice(0, 5)}
                      </p>
                    )}
                  </div>
                  <div className="mb-4 flex flex-wrap gap-1.5">
                    {item.sessions.slice(0, 4).map((slot, idx) => (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() =>
                          navigate(
                            `/student/classes/${item.classId}/sessions/${slot.id}`,
                          )
                        }
                        title={`${formatDate(slot.sessionDate)} · ${slot.startTime.slice(0, 5)}–${slot.endTime.slice(0, 5)}`}
                        className={`min-h-8 rounded-lg border px-2 text-xs font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-brand-600 ${slot.status === "Done" ? "border-line bg-surface-muted text-ink-muted hover:bg-brand-50" : "border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100"}`}
                      >
                        {t("workspaceSession", {
                          number: slot.classSessionNumber ?? idx + 1,
                        })}
                      </button>
                    ))}
                    {item.sessions.length > 4 && (
                      <button
                        type="button"
                        onClick={() => openClass(item)}
                        className="min-h-8 rounded-lg px-2 text-xs font-medium text-brand-800 hover:bg-brand-50 cursor-pointer"
                      >
                        +{item.sessions.length - 4}
                      </button>
                    )}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={ClipboardCheck}
                        onClick={() => switchTab("attendance", item.classId)}
                      >
                        {t("workspaceAttendance")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={FileText}
                        onClick={() =>
                          navigate(`/student/classes/${item.classId}?view=tasks`)
                        }
                      >
                        {t("workspaceAssignments")} ({item.assignmentsCount})
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      icon={ArrowRight}
                      onClick={() => openClass(item)}
                    >
                      {t("workspaceOpenClass")}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t("workspaceNoClasses")}
              description={t("workspaceNoClassesHint")}
              action={
                searchTerm ? (
                  <Button variant="secondary" onClick={() => setSearchTerm("")}>
                    {t("workspaceClear")}
                  </Button>
                ) : (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      onClick={() => navigate("/student/learning-profile")}
                    >
                      {t("workspaceProfile")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => switchTab("curriculum")}
                    >
                      {t("workspaceCurriculum")}
                    </Button>
                  </div>
                )
              }
            />
          )
        ) : filteredCurriculum.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filteredCurriculum.map((course) => (
              <article
                key={course.id}
                className="min-w-0 rounded-xl border border-line p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 break-words text-base font-semibold">
                    {course.name}
                  </h2>
                  <StatusBadge status={course.level || "Elementary"} />
                </div>
                <p className="mt-2 text-xs text-brand-800">
                  {course.programName}
                </p>
                <p className="mt-2 text-sm text-ink-muted">
                  {course.description || course.goal}
                </p>
                <p className="mt-3 border-t border-line pt-3 text-xs text-ink-muted">
                  {t("workspaceClasses")}:{" "}
                  {course.classesCount.toLocaleString(getLocale())}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title={t("workspaceNoCourses")}
            action={
              searchTerm ? (
                <Button variant="secondary" onClick={() => setSearchTerm("")}>
                  {t("workspaceClear")}
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
    </main>
  );
}
