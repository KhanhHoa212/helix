import { useState } from "react";
import {
  BookOpen,
  Calendar,
  Clock,
  FileText,
  GraduationCap,
  Layers,
  Search,
  UserCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  PageHeader,
  StatusBadge,
  filterControlClassName,
} from "@/components/ui";
import { EmptyState, ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import type { Session } from "@/features/sessions/types";
import type { Course } from "@/features/coordinator/types";

interface EnrolledClassSummary {
  classId: number;
  className: string;
  mentorName: string;
  totalSessions: number;
  completedSessions: number;
  upcomingSessions: number;
  nextSession: Session | null;
}

export default function MyCoursesPage() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"enrolled" | "curriculum">("enrolled");

  const resource = useApiResource(async (signal) => {
    const [sessionsPage, coursesPage] = await Promise.all([
      sessionsApi.list({ pageSize: 100 }, { signal }).catch(() => null),
      coursesApi.list({ pageSize: 50 }, { signal }).catch(() => null),
    ]);

    const sessions = pageItems<Session>(sessionsPage);
    const courses = pageItems<Course>(coursesPage);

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
        });
      } else {
        existing.totalSessions += 1;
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
      <PageHeader
        eyebrow="STUDENT · ACADEMIC OVERVIEW"
        title="My courses & classes"
        description="Review your active enrolled classes, schedules, assigned mentors, and the Hope School English curriculum."
      />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <GraduationCap size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Enrolled classes
            </span>
            <p className="text-xl font-extrabold text-ink leading-tight">
              {enrolledClasses.length} {enrolledClasses.length === 1 ? "Class" : "Classes"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[var(--yellow-100)] text-[var(--yellow-800)]">
            <Calendar size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Total sessions
            </span>
            <p className="text-xl font-extrabold text-ink leading-tight">
              {totalSessionsCount} Scheduled
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
            <UserCheck size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Curriculum catalog
            </span>
            <p className="text-xl font-extrabold text-ink leading-tight">
              {curriculumCourses.length} Available courses
            </p>
          </div>
        </div>
      </div>

      {/* Search and Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div className="flex items-center gap-1.5 p-1 bg-[#f1f5f7] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab("enrolled")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "enrolled"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            My active classes ({enrolledClasses.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("curriculum")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              activeTab === "curriculum"
                ? "bg-white text-brand-900 shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Curriculum overview ({curriculumCourses.length})
          </button>
        </div>

        <div className="relative sm:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            className={filterControlClassName}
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
      </div>

      {/* Content Rendering by Tab */}
      {activeTab === "enrolled" ? (
        filteredEnrolled.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredEnrolled.map((item) => (
              <div
                key={item.classId}
                className="flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-xs transition hover:border-brand-300"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700 block">
                        ENROLLED CLASS
                      </span>
                      <h3 className="text-base font-extrabold text-ink mt-0.5">
                        {item.className}
                      </h3>
                    </div>
                    <StatusBadge status="Active" />
                  </div>

                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <UserCheck size={15} className="text-brand-700" />
                    <span>Mentor: <strong className="text-ink">{item.mentorName}</strong></span>
                  </div>

                  {item.nextSession ? (
                    <div className="rounded-lg bg-brand-50/70 border border-brand-100 p-3 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-brand-900">
                        <Clock size={14} className="text-brand-700" />
                        <span>Next upcoming session:</span>
                      </div>
                      <p className="text-xs text-brand-800 pl-5">
                        {new Date(item.nextSession.sessionDate).toLocaleDateString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}{" "}
                        · {item.nextSession.startTime} – {item.nextSession.endTime}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-[#edf1f3] p-2.5 text-xs text-ink-muted flex items-center gap-2">
                      <Clock size={14} />
                      <span>No upcoming sessions scheduled</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
                    <span>
                      Completed: <strong>{item.completedSessions}</strong> / {item.totalSessions} sessions
                    </span>
                    <span>
                      Upcoming: <strong>{item.upcomingSessions}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-4 mt-4 border-t border-line">
                  <Button
                    size="sm"
                    variant="primary"
                    icon={FileText}
                    onClick={() => navigate(`/student/assignments?classId=${item.classId}`)}
                  >
                    Assignments
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Calendar}
                    onClick={() => navigate("/student/timetable")}
                  >
                    View timetable
                  </Button>
                </div>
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
                      onClick={() => setActiveTab("curriculum")}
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
              className="flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-accent-700">
                    {course.programName || "Hope School Program"}
                  </span>
                  <StatusBadge status={course.level || "Elementary"} />
                </div>
                <h3 className="text-base font-extrabold text-ink">{course.name}</h3>
                <p className="text-xs text-ink-muted leading-relaxed line-clamp-3">
                  {course.description || course.goal || "Comprehensive English learning curriculum designed for Hope School students."}
                </p>
              </div>

              <div className="pt-4 mt-3 border-t border-line flex items-center justify-between text-xs text-ink-subtle">
                <span className="inline-flex items-center gap-1.5">
                  <Layers size={14} />
                  {course.classesCount} active {course.classesCount === 1 ? "class" : "classes"}
                </span>
                <span className="text-brand-700 font-bold">Standard Track</span>
              </div>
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
