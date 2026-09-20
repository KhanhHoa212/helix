import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, StatusBadge } from "@/components/ui";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { Course } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";

export default function ProgramCourseDirectory({
  courses,
}: {
  courses: Course[];
}) {
  if (!courses.length) {
    return (
      <EmptyState
        title="No courses in this program"
        description="Create a course to continue building the academic structure."
      />
    );
  }

  return (
    <div className="divide-y divide-line">
      <div
        className="hidden grid-cols-[minmax(220px,1.3fr)_minmax(170px,.75fr)_minmax(190px,.85fr)_minmax(160px,.7fr)_auto] items-center gap-4 bg-surface-muted/70 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:grid"
        aria-hidden="true"
      >
        <span>Course</span>
        <span>Classes & enrollment</span>
        <span>Readiness</span>
        <span>Sessions</span>
        <span />
      </div>
      {courses.map((course) => {
        const readinessIssues =
          course.classesMissingMentorCount + course.classesMissingScheduleCount;

        return (
          <article
            className="grid gap-4 px-5 py-3.5 transition-colors hover:bg-surface-muted/70 lg:grid-cols-[minmax(220px,1.3fr)_minmax(170px,.75fr)_minmax(190px,.85fr)_minmax(160px,.7fr)_auto] lg:items-center"
            key={course.id}
          >
            <div className="grid min-w-0 gap-1">
              <Link
                className="truncate text-[15px] font-bold text-ink hover:text-brand-700 hover:underline"
                to={coordinatorRoutes.course(course.id)}
              >
                {course.name}
              </Link>
              <span className="truncate text-xs text-ink-subtle">
                {course.level}
                {course.goal ? ` · ${course.goal}` : ""}
              </span>
            </div>

            <div className="grid gap-1 text-[13px]">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                Classes & enrollment
              </span>
              <strong className="font-semibold text-ink">
                {course.classesCount}{" "}
                {course.classesCount === 1 ? "class" : "classes"}
              </strong>
              <span className="text-xs text-ink-subtle">
                {course.activeEnrollmentsCount}/{course.totalCapacity} enrolled
              </span>
            </div>

            <div className="grid gap-1 text-[13px]">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                Readiness
              </span>
              {course.classesCount === 0 ? (
                <>
                  <strong className="font-semibold text-ink-muted">
                    No classes yet
                  </strong>
                  <span className="text-xs text-ink-subtle">
                    Readiness not evaluated
                  </span>
                </>
              ) : readinessIssues > 0 ? (
                <>
                  <strong className="font-semibold text-[var(--red-700)]">
                    {readinessIssues} setup{" "}
                    {readinessIssues === 1 ? "item" : "items"}
                  </strong>
                  <span className="text-xs text-ink-subtle">
                    {course.classesMissingMentorCount} mentor ·{" "}
                    {course.classesMissingScheduleCount} schedule
                  </span>
                </>
              ) : (
                <strong className="font-semibold text-[var(--green-700)]">
                  Ready to operate
                </strong>
              )}
            </div>

            <div className="grid gap-1 text-[13px]">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                Sessions
              </span>
              <strong className="font-semibold text-ink">
                {course.upcomingSessionsCount} upcoming · {course.sessionsCount}{" "}
                total
              </strong>
              <span className="text-xs text-ink-subtle">
                {course.nextSessionDate && course.nextSessionStartTime
                  ? `Next ${formatDate(course.nextSessionDate)} · ${course.nextSessionStartTime}`
                  : "No upcoming session"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 lg:justify-end">
              <StatusBadge status={course.status} variant="dot" />
              <Link
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                to={coordinatorRoutes.course(course.id)}
                aria-label={`Open ${course.name}`}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
