import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  Layers,
  Search,
  UserCheck,
} from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  PageHeader,
  StatusBadge,
  filterControlClassName,
} from "@/components/ui";
import { EmptyState, ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import type { Session } from "@/features/sessions/types";
import type { Course } from "@/features/coordinator/types";
import type { Assignment } from "@/features/assignments/types";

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
    if (location.pathname === "/student/attendance" && nextTab !== "attendance") {
      navigate(`/student/courses?${nextParams.toString()}`, { replace: true });
      return;
    }
    setSearchParams(nextParams, { replace: true });
  };

  const resource = useApiResource(async (signal) => {
    const [sessionsPage, coursesPage, assignmentsPage] = await Promise.all([
      sessionsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
      coursesApi.list({ pageSize: 50 }, { signal }).catch(() => null),
      assignmentsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
    ]);

    const sessions = pageItems<Session>(sessionsPage).filter(
      (s) => s.status !== "Cancelled",
    );
    const courses = pageItems<Course>(coursesPage);
    const assignments = pageItems<Assignment>(assignmentsPage);

    // Group sessions by classId to build enrolled class summaries
    const classMap = new Map<number, EnrolledClassSummary>();

    for (const session of sessions) {
      const existing = classMap.get(session.classId);
      const isUpcoming = session.status === "Upcoming";
      const isCompleted = session.status === "Done";

      if (!existing) {
        classMap.set(session.classId, {
          classId: session.classId,
          className: session.className || `Class #${session.classId}`,
          mentorName: session.mentorName || "Assigned Mentor",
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
            new Date(session.sessionDate).getTime() <
              new Date(existing.nextSession.sessionDate).getTime()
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
      const summary = classMap.get(a.classId);
      if (summary) {
        summary.assignmentsCount += 1;
        if (!a.currentSubmission || a.currentSubmission.status === "NotSubmitted") {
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

  const { enrolledClasses, curriculumCourses, totalSessionsCount } = resource.data || {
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

  return (
    <main className="grid gap-6">
      {/* Standardized Page Header */}
      <PageHeader
        eyebrow="STUDENT · ACADEMIC OVERVIEW"
        title="My courses & live classes"
        description="Review your active enrolled classes, scheduled live sessions, assigned mentors, and the Hope School English curriculum."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={activeTab === "attendance" ? "primary" : "secondary"}
              size="sm"
              icon={ClipboardCheck}
              onClick={() => switchTab("attendance")}
            >
              Attendance report
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Calendar}
              onClick={() => navigate("/student/timetable")}
            >
              Timetable
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={BookOpen}
              onClick={() => navigate("/student/learning-profile")}
            >
              Learning profile
            </Button>
          </div>
        }
      />

      {/* 3 Bento KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* 1. Enrolled Classes */}
        <div className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-xs transition-colors hover:border-brand-300">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-600/10 transition-colors group-hover:bg-brand-100">
                <GraduationCap size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Enrolled classes
              </span>
            </div>
            <span className="text-[10px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200">
              Active
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {enrolledClasses.length}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">
              {enrolledClasses.length === 1 ? "1 active class" : `${enrolledClasses.length} active classes`}
            </p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
        </div>

        {/* 2. Total Sessions */}
        <div className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-xs transition-colors hover:border-amber-300">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-600/10 transition-colors group-hover:bg-amber-100">
                <Calendar size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total sessions
              </span>
            </div>
            <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
              Scheduled
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {totalSessionsCount}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">Across your enrolled classes</p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-amber-100 transition-colors group-hover:bg-amber-500" />
        </div>

        {/* 3. Curriculum Catalog */}
        <div className="group relative flex min-h-[140px] flex-col overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-xs transition-colors hover:border-emerald-300">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-600/10 transition-colors group-hover:bg-emerald-100">
                <UserCheck size={16} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Curriculum catalog
              </span>
            </div>
            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              Hope School
            </span>
          </div>

          <strong className="mt-4 block text-[2.25rem] font-extrabold leading-none tracking-tight tabular-nums text-slate-900">
            {curriculumCourses.length}
          </strong>

          <div className="mt-2 space-y-0.5 text-xs text-slate-500">
            <p className="font-medium text-slate-600">Available course modules</p>
          </div>

          <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-emerald-100 transition-colors group-hover:bg-emerald-500" />
        </div>
      </div>

      {/* Search and Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/80 rounded-xl border border-slate-200/60">
          <button
            type="button"
            onClick={() => switchTab("enrolled")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "enrolled"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            My active classes ({enrolledClasses.length})
          </button>
          <button
            type="button"
            onClick={() => switchTab("attendance")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "attendance"
                ? "bg-brand-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ClipboardCheck size={13} />
            Attendance report ({totalSessionsCount})
          </button>
          <button
            type="button"
            onClick={() => switchTab("curriculum")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "curriculum"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Curriculum overview ({curriculumCourses.length})
          </button>
        </div>

        {activeTab !== "attendance" && (
          <div className="relative sm:w-72">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              className={`${filterControlClassName} rounded-xl border-slate-200 bg-white/90 shadow-2xs focus:bg-white focus:ring-2 focus:ring-brand-100`}
              style={{ paddingLeft: "34px" }}
              placeholder={
                activeTab === "enrolled"
                  ? "Filter classes or mentors..."
                  : "Search course catalog..."
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Content Rendering by Tab */}
      {activeTab === "attendance" ? (
        <StudentAttendanceReport
          classes={enrolledClasses}
          initialClassId={selectedAttendanceClassId}
          showClassFilter
        />
      ) : activeTab === "enrolled" ? (
        filteredEnrolled.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredEnrolled.map((item) => (
              <div
                key={item.classId}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-white p-6 shadow-xs transition-colors hover:border-brand-300"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700 block">
                        ENROLLED CLASS
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                        {item.className}
                      </h3>
                    </div>
                    <StatusBadge status="Active" />
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <UserCheck size={15} className="text-brand-700" />
                    <span>Mentor: <strong className="text-slate-800">{item.mentorName}</strong></span>
                  </div>

                  {item.nextSession ? (
                    <div className="rounded-xl bg-brand-50/70 border border-brand-100 p-3.5 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-brand-900">
                        <Clock size={14} className="text-brand-700" />
                        <span>Next upcoming session:</span>
                      </div>
                      <p className="text-xs text-brand-800 pl-5 font-medium">
                        {new Date(item.nextSession.sessionDate).toLocaleDateString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}{" "}
                        · {item.nextSession.startTime} – {item.nextSession.endTime}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-100/70 p-3 text-xs text-slate-500 flex items-center gap-2 border border-slate-200/60">
                      <Clock size={14} />
                      <span>No upcoming sessions scheduled</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                    <span>
                      Slots completed:{" "}
                      <strong className="text-slate-800">
                        {item.completedSessions}
                      </strong>{" "}
                      / {item.totalSessions}
                    </span>
                    <span>
                      Coursework:{" "}
                      <strong className="text-slate-800">
                        {item.assignmentsCount}
                      </strong>{" "}
                      {item.assignmentsCount === 1 ? "task" : "tasks"}
                      {item.pendingAssignmentsCount > 0 && (
                        <span className="ml-1.5 inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {item.pendingAssignmentsCount} to do
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Edunext-style Class Slots Strip */}
                  {item.sessions.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Class Slots · Materials, Attendance & Tasks
                        </span>
                        <span className="text-[11px] text-brand-700 font-semibold">
                          Click a slot to open
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {item.sessions.slice(0, 6).map((slot, idx) => {
                          const slotNum = slot.classSessionNumber ?? idx + 1;
                          const isDone = slot.status === "Done";
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/student/classes/${item.classId}/sessions/${slot.id}`,
                                )
                              }
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                isDone
                                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100"
                                  : "border-brand-200 bg-brand-50/60 text-brand-900 hover:bg-brand-100"
                              }`}
                              title={`${slot.title || `Slot ${slotNum}`} (${slot.sessionDate})`}
                            >
                              {isDone ? (
                                <CheckCircle2
                                  size={12}
                                  className="text-emerald-600 shrink-0"
                                />
                              ) : (
                                <Clock
                                  size={12}
                                  className="text-brand-600 shrink-0"
                                />
                              )}
                              <span>Slot {slotNum}</span>
                              <span className="text-[10px] opacity-75">
                                ·{" "}
                                {new Date(slot.sessionDate).toLocaleDateString(
                                  undefined,
                                  { month: "short", day: "numeric" },
                                )}
                              </span>
                            </button>
                          );
                        })}
                        {item.sessions.length > 6 && (
                          <button
                            type="button"
                            onClick={() => {
                              const target =
                                item.nextSession || item.sessions[0];
                              if (target) {
                                navigate(
                                  `/student/classes/${item.classId}/sessions/${target.id}`,
                                );
                              }
                            }}
                            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            +{item.sessions.length - 6} more slots
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-4 mt-4 border-t border-slate-100">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={ClipboardCheck}
                    onClick={() => switchTab("attendance", item.classId)}
                  >
                    Attendance report
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={FileText}
                    onClick={() =>
                      navigate(`/student/assignments?classId=${item.classId}`)
                    }
                  >
                    Assignments ({item.assignmentsCount})
                  </Button>
                  {(item.nextSession || item.sessions[0]) && (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={ArrowRight}
                      onClick={() => {
                        const target = item.nextSession || item.sessions[0];
                        navigate(
                          `/student/classes/${item.classId}/sessions/${target.id}`,
                        );
                      }}
                    >
                      Open class & slots
                    </Button>
                  )}
                </div>

                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title={
              searchTerm
                ? "No enrolled classes found"
                : "You have not been assigned to a class yet"
            }
            description={
              searchTerm
                ? "No enrolled classes matched your search term."
                : "Your class schedule and assigned mentor will appear here once academic coordinators confirm your placement matching. Make sure your learning profile is completed so we can match your schedule accurately."
            }
            action={
              searchTerm ? (
                <Button variant="secondary" onClick={() => setSearchTerm("")}>
                  Clear search
                </Button>
              ) : (
                <div className="flex flex-wrap justify-center gap-3 mt-2">
                  <Button
                    variant="primary"
                    icon={BookOpen}
                    onClick={() => navigate("/student/learning-profile")}
                  >
                    Complete learning profile
                  </Button>
                  {curriculumCourses.length > 0 && (
                    <Button
                      variant="light"
                      onClick={() => switchTab("curriculum")}
                    >
                      Explore curriculum ({curriculumCourses.length} courses)
                    </Button>
                  )}
                </div>
              )
            }
          />
        )
      ) : filteredCurriculum.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCurriculum.map((course) => (
            <div
              key={course.id}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-white p-6 shadow-xs transition-colors hover:border-brand-300"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-accent-700">
                    {course.programName || "Hope School Program"}
                  </span>
                  <StatusBadge status={course.level || "Elementary"} />
                </div>
                <h3 className="text-base font-extrabold text-slate-900">{course.name}</h3>
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-3">
                  {course.description || course.goal || "Comprehensive English learning curriculum designed for Hope School students."}
                </p>
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Layers size={14} />
                  {course.classesCount} active {course.classesCount === 1 ? "class" : "classes"}
                </span>
                <span className="text-brand-700 font-bold">Standard Track</span>
              </div>

              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b-2xl bg-brand-100 transition-colors group-hover:bg-brand-500" />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No curriculum courses found"
          description={
            searchTerm
              ? "No curriculum courses matched your search query."
              : "No courses matched your current filter criteria."
          }
          action={
            searchTerm ? (
              <Button
                variant="secondary"
                onClick={() => setSearchTerm("")}
              >
                Clear search
              </Button>
            ) : undefined
          }
        />
      )}
    </main>
  );
}
