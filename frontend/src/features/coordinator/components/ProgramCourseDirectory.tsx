import { AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { EmptyState, StatusBadge } from "@/components/ui";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { Course } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

function CourseEnrollmentMeter({
  enrolled,
  capacity,
}: {
  enrolled: number;
  capacity: number;
}) {
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
  const isFull = pct >= 90;
  const isEmpty = enrolled === 0;

  return (
    <div className="grid gap-1">
      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "text-[14px] font-bold",
            isFull ? "text-[var(--orange-700)]" : "text-ink",
          )}
        >
          {enrolled}
          <span className="text-[13px] font-normal text-ink-subtle">
            /{capacity}
          </span>
        </span>
        {capacity > 0 && (
          <span
            className={cn(
              "text-[11px] font-semibold",
              isFull
                ? "text-[var(--orange-700)]"
                : isEmpty
                  ? "text-ink-subtle"
                  : "text-ink-muted",
            )}
          >
            {pct}%
          </span>
        )}
      </div>
      {capacity > 0 ? (
        <div
          className="h-[4px] w-full overflow-hidden rounded-full bg-[#e5eaed]"
          role="progressbar"
          aria-label={`${enrolled} of ${capacity} enrolled`}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className={cn(
              "block h-full rounded-full",
              isFull
                ? "bg-[var(--orange-600)]"
                : isEmpty
                  ? "bg-[#d0dce5]"
                  : "bg-brand-600",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : (
        <span className="text-xs text-ink-subtle">No capacity set</span>
      )}
    </div>
  );
}

function CourseReadiness({
  classesCount,
  missingMentor,
  missingSchedule,
}: {
  classesCount: number;
  missingMentor: number;
  missingSchedule: number;
}) {
  const issues = missingMentor + missingSchedule;

  if (classesCount === 0) {
    return (
      <div className="flex flex-col gap-1">
        <span className="inline-flex items-center gap-1.5">
          <CircleDashed size={13} className="shrink-0 text-ink-subtle" />
          <span className="text-[13px] font-semibold text-ink-muted">
            No classes yet
          </span>
        </span>
        <span className="text-xs text-ink-subtle">Readiness not evaluated</span>
      </div>
    );
  }

  if (issues > 0) {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle size={13} className="shrink-0 text-[var(--red-700)]" />
          <span className="text-[13px] font-semibold text-[var(--red-700)]">
            {issues} {issues === 1 ? "issue" : "issues"}
          </span>
        </span>
        <div className="flex flex-wrap gap-1">
          {missingMentor > 0 && (
            <span className="inline-flex items-center rounded-full bg-[var(--red-100)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--red-700)]">
              {missingMentor} mentor
            </span>
          )}
          {missingSchedule > 0 && (
            <span className="inline-flex items-center rounded-full bg-[var(--red-100)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--red-700)]">
              {missingSchedule} schedule
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <CheckCircle2 size={13} className="shrink-0 text-[var(--green-700)]" />
      <span className="text-[13px] font-semibold text-[var(--green-700)]">
        No mentor or schedule gaps
      </span>
    </span>
  );
}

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
    <ul className="m-0 divide-y divide-line p-0">
      {courses.map((course) => {
        const hasUpcoming = course.upcomingSessionsCount > 0;

        return (
          <li key={course.id} className="list-none">
            <AcademicEntityLink
              className="group grid gap-4 px-5 py-4 transition-colors hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,1fr)_16px]"
              to={coordinatorRoutes.course(course.id)}
              aria-label={`Open ${course.name}`}
            >
              {/* Course identity */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[15px] font-bold text-ink group-hover:text-brand-700">
                    {course.name}
                  </span>
                  <StatusBadge status={course.status} variant="dot" />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-subtle">
                  <span className="font-medium">{course.level}</span>
                  {course.goal ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="line-clamp-1 max-w-[200px]">
                        {course.goal}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Classes & Enrollment */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                  Enrollment
                </span>
                <div className="mb-1 text-[13px] font-semibold text-ink">
                  {course.classesCount}{" "}
                  {course.classesCount === 1 ? "class" : "classes"}
                </div>
                <CourseEnrollmentMeter
                  enrolled={course.activeEnrollmentsCount}
                  capacity={course.totalCapacity}
                />
              </div>

              {/* Readiness */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                  Readiness
                </span>
                <CourseReadiness
                  classesCount={course.classesCount}
                  missingMentor={course.classesMissingMentorCount}
                  missingSchedule={course.classesMissingScheduleCount}
                />
              </div>

              {/* Sessions */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle lg:sr-only">
                  Sessions
                </span>
                <div className="grid gap-1">
                  <span
                    className={cn(
                      "text-[13px] font-semibold",
                      hasUpcoming ? "text-ink" : "text-ink-muted",
                    )}
                  >
                    {hasUpcoming
                      ? `${course.upcomingSessionsCount} upcoming`
                      : "No upcoming"}
                  </span>
                  <span className="text-xs text-ink-subtle">
                    {course.sessionsCount} total
                  </span>
                  {course.nextSessionDate && course.nextSessionStartTime ? (
                    <span className="text-xs text-ink-subtle">
                      Next {formatDate(course.nextSessionDate)}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Chevron */}
              <div className="flex items-center justify-end text-ink-subtle group-hover:text-brand-700">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 3l5 5-5 5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </AcademicEntityLink>
          </li>
        );
      })}
    </ul>
  );
}
