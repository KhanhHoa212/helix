import { useId, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  UserCheck,
  UserX,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button, EmptyState, StatusBadge } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { ProgramCourseSummary } from "@/features/coordinator/types";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

const PREVIEW_CLASS_COUNT = 5;

// ─── Inline enrollment bar (compact) ─────────────────────────────────────────
function InlineEnrollmentBar({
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
    <div className="flex items-center gap-2">
      <span
        className={cn(
          "text-[13px] font-semibold tabular-nums",
          isFull ? "text-[var(--orange-700)]" : "text-ink",
        )}
      >
        {enrolled}
        <span className="font-normal text-ink-subtle">/{capacity}</span>
      </span>
      {capacity > 0 && (
        <div
          className="h-[4px] w-16 overflow-hidden rounded-full bg-[#e5eaed]"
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
      )}
      {capacity > 0 && (
        <span
          className={cn(
            "text-[11px] font-medium",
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
  );
}

// ─── Course readiness badge (compact) ────────────────────────────────────────
function CourseReadinessBadge({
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
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-subtle">
        <CircleDashed size={13} className="shrink-0" />
        No classes
      </span>
    );
  }

  if (issues > 0) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <AlertTriangle size={13} className="shrink-0 text-[var(--red-700)]" />
        <span className="text-[12px] font-semibold text-[var(--red-700)]">
          {issues} {issues === 1 ? "issue" : "issues"}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <CheckCircle2 size={13} className="shrink-0 text-[var(--green-700)]" />
      <span className="text-[12px] font-semibold text-[var(--green-700)]">
        Ready
      </span>
    </span>
  );
}

// ─── Course row ───────────────────────────────────────────────────────────────
function CourseStructureRow({ course }: { course: ProgramCourseSummary }) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const headingId = useId();
  const classes = useApiResource(
    (signal) =>
      classesApi.list(
        {
          courseId: course.id,
          pageNumber: 1,
          pageSize: PREVIEW_CLASS_COUNT,
        },
        { signal },
      ),
    [course.id],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        "academic-structure",
        course.id,
        PREVIEW_CLASS_COUNT,
      ]),
      enabled: expanded,
    },
  );

  const hasUpcoming = course.upcomingSessionsCount > 0;

  return (
    <li className="list-none border-b border-line last:border-b-0">
      {/* Course summary row */}
      <div className="flex items-start gap-3 px-1 py-3.5">
        {/* Expand toggle */}
        <button
          type="button"
          className={cn(
            "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors",
            "hover:bg-brand-50 hover:text-brand-800",
            "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600",
            expanded && "bg-brand-50 text-brand-700",
          )}
          aria-expanded={expanded}
          aria-controls={contentId}
          aria-label={(expanded ? "Collapse " : "Expand ") + course.name}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>

        {/* Course info */}
        <div className="flex min-w-0 flex-1 items-start justify-between gap-4 max-sm:grid">
          {/* Left: name + meta */}
          <span className="grid min-w-0 gap-1">
            <Link
              id={headingId}
              className="truncate text-[14px] font-bold text-ink hover:text-brand-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
              to={coordinatorRoutes.course(course.id)}
            >
              {course.name}
            </Link>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-subtle">
              <span>{course.level}</span>
              <span aria-hidden="true">·</span>
              <span>
                {course.classesCount}{" "}
                {course.classesCount === 1 ? "class" : "classes"}
              </span>
            </span>
          </span>

          {/* Right: metrics cluster */}
          <span className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 max-sm:w-full">
            <InlineEnrollmentBar
              enrolled={course.activeEnrollmentsCount}
              capacity={course.totalCapacity}
            />
            <span
              className={cn(
                "inline-flex items-center gap-1 text-[12px] font-medium",
                hasUpcoming ? "text-ink-muted" : "text-ink-subtle",
              )}
            >
              <CalendarClock
                size={12}
                className={cn(
                  "shrink-0",
                  hasUpcoming ? "text-brand-500" : "text-ink-subtle",
                )}
              />
              {hasUpcoming
                ? `${course.upcomingSessionsCount} upcoming`
                : "No sessions"}
            </span>
            <CourseReadinessBadge
              classesCount={course.classesCount}
              missingMentor={course.classesMissingMentorCount}
              missingSchedule={course.classesMissingScheduleCount}
            />
            <StatusBadge status={course.status} variant="dot" />
          </span>
        </div>
      </div>

      {/* Expanded panel */}
      {expanded ? (
        <div
          id={contentId}
          className="border-t border-line bg-[#f7fafc] px-4 py-3 sm:ml-10 sm:px-5"
          role="region"
          aria-labelledby={headingId}
        >
          {/* Column header */}
          <div
            className="mb-2 hidden grid-cols-[minmax(160px,1fr)_minmax(180px,1.1fr)_minmax(130px,.65fr)_auto] gap-x-4 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-subtle md:grid"
            aria-hidden="true"
          >
            <span>Class / Mentor</span>
            <span>Schedule</span>
            <span>Enrollment</span>
            <span />
          </div>

          {classes.loading ? (
            <div
              className="grid gap-2.5 py-1"
              aria-label="Loading classes"
              role="status"
            >
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-lg bg-white/80"
                />
              ))}
            </div>
          ) : classes.error ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-4 text-xs text-[var(--red-700)]"
              role="alert"
            >
              <span>{classes.error.message}</span>
              <Button size="sm" variant="secondary" onClick={classes.reload}>
                Retry
              </Button>
            </div>
          ) : pageItems(classes.data).length ? (
            <>
              <ul
                className="m-0 divide-y divide-line/60 p-0"
                aria-label={`Classes in ${course.name}`}
              >
                {pageItems(classes.data).map((classItem) => {
                  const hasMentor = Boolean(classItem.mentorName);
                  const hasSchedule =
                    Boolean(classItem.schedulePattern) ||
                    Boolean(classItem.scheduleSlots?.length);
                  const classPct =
                    classItem.capacity > 0
                      ? Math.round(
                          (classItem.activeEnrollmentsCount /
                            classItem.capacity) *
                            100,
                        )
                      : 0;

                  return (
                    <li
                      key={classItem.id}
                      className="grid list-none gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[minmax(160px,1fr)_minmax(180px,1.1fr)_minmax(130px,.65fr)_auto] md:items-start"
                    >
                      {/* Class name + mentor */}
                      <span className="grid min-w-0 gap-1">
                        <Link
                          className="truncate text-[13px] font-bold text-ink hover:text-brand-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
                          to={coordinatorRoutes.class(classItem.id)}
                        >
                          {classItem.name}
                        </Link>
                        {hasMentor ? (
                          <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
                            <UserCheck
                              size={11}
                              className="shrink-0 text-[var(--green-600)]"
                            />
                            <span className="truncate">
                              {classItem.mentorName}
                            </span>
                          </span>
                        ) : classItem.status !== "Archived" ? (
                          <Link
                            className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--red-200)] bg-[var(--red-50)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--red-700)] hover:bg-[var(--red-100)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--red-700)]"
                            to={coordinatorRoutes.classMentor(classItem.id)}
                          >
                            <UserX size={10} className="shrink-0" />
                            Assign mentor
                          </Link>
                        ) : (
                          <span className="inline-flex w-fit items-center gap-1 rounded-md bg-[var(--red-50)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--red-700)]">
                            <UserX size={10} className="shrink-0" />
                            No mentor
                          </span>
                        )}
                      </span>

                      {/* Schedule */}
                      <span className="grid min-w-0 gap-1">
                        <ScheduleSummary
                          pattern={classItem.schedulePattern}
                          slots={classItem.scheduleSlots}
                        />
                        {!hasSchedule ? (
                          classItem.status !== "Archived" ? (
                            <Link
                              className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--red-200)] bg-[var(--red-50)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--red-700)] hover:bg-[var(--red-100)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--red-700)]"
                              to={coordinatorRoutes.classSchedule(classItem.id)}
                            >
                              <CalendarClock size={10} className="shrink-0" />
                              Set schedule
                            </Link>
                          ) : (
                            <span className="inline-flex w-fit items-center gap-1 rounded-md bg-[var(--red-50)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--red-700)]">
                              No schedule
                            </span>
                          )
                        ) : null}
                      </span>

                      {/* Enrollment + sessions */}
                      <span className="grid gap-1">
                        <InlineEnrollmentBar
                          enrolled={classItem.activeEnrollmentsCount}
                          capacity={classItem.capacity}
                        />
                        <span
                          className={cn(
                            "text-[11px]",
                            classItem.upcomingSessionsCount > 0
                              ? "text-ink-muted"
                              : "text-ink-subtle",
                          )}
                        >
                          {classItem.upcomingSessionsCount > 0
                            ? `${classItem.upcomingSessionsCount} upcoming`
                            : "No upcoming"}{" "}
                          · {classItem.sessionsCount} total
                        </span>
                        {classItem.nextSessionDate &&
                        classItem.nextSessionStartTime ? (
                          <span className="text-[11px] text-ink-subtle">
                            Next {formatDate(classItem.nextSessionDate)}
                          </span>
                        ) : null}
                      </span>

                      {/* Status */}
                      <span className="flex items-start justify-start md:justify-end">
                        <StatusBadge
                          status={classItem.status}
                          variant="dot"
                        />
                      </span>
                    </li>
                  );
                })}
              </ul>
              {classes.data && classes.data.totalCount > PREVIEW_CLASS_COUNT ? (
                <Link
                  className="mt-3 inline-flex text-[12px] font-bold text-brand-700 hover:underline"
                  to={coordinatorRoutes.courseClasses(course.id)}
                >
                  View all {classes.data.totalCount} classes →
                </Link>
              ) : null}
            </>
          ) : (
            <EmptyState
              title="No classes in this course"
              description="Classes will appear here after they are created."
            />
          )}
        </div>
      ) : null}
    </li>
  );
}

export default function AcademicStructureExplorer({
  courses,
}: {
  courses: ProgramCourseSummary[];
}) {
  return (
    <ul className="m-0 p-0" aria-label="Academic structure preview">
      {courses.map((course) => (
        <CourseStructureRow course={course} key={course.id} />
      ))}
    </ul>
  );
}

