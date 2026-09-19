import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, EmptyState, StatusBadge } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { ProgramCourseSummary } from "@/features/coordinator/types";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";

const PREVIEW_CLASS_COUNT = 5;

function CourseStructureRow({ course }: { course: ProgramCourseSummary }) {
  const [expanded, setExpanded] = useState(false);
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

  return (
    <li className="list-none overflow-hidden rounded-lg border border-line bg-white shadow-xs transition-shadow hover:shadow-sm">
      <div className="flex min-h-[76px] items-center gap-3 px-3 py-3 max-sm:items-start">
        <button
          type="button"
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${course.name}`}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-between gap-4 max-sm:grid">
          <span className="grid min-w-0 gap-1">
            <Link
              className="truncate text-[15px] font-extrabold text-ink hover:text-brand-700 hover:underline"
              to={coordinatorRoutes.course(course.id)}
            >
              {course.name}
            </Link>
            <span className="text-[13px] font-medium text-ink-subtle">
              {course.level} · {course.classesCount}{" "}
              {course.classesCount === 1 ? "class" : "classes"} · {course.activeEnrollmentsCount}{" "}
              active enrollments
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-4 max-sm:justify-between">
            <span className="text-right text-[13px] text-ink-muted">
              {course.classesMissingMentorCount > 0 || course.classesMissingScheduleCount > 0 ? (
                <strong className="block text-[var(--red-700)]">⚠️ {course.classesMissingMentorCount + course.classesMissingScheduleCount} Action(s) required</strong>
              ) : (
                <strong className="block text-ink">{course.upcomingSessionsCount} upcoming</strong>
              )}
              {course.sessionsCount} sessions total
            </span>
            <StatusBadge status={course.status} />
          </span>
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-line bg-brand-50/30 p-4">
          {classes.loading ? (
            <div className="grid gap-2" aria-label="Loading classes">
              {[0, 1].map((item) => (
                <div className="h-16 animate-pulse rounded bg-white" key={item} />
              ))}
            </div>
          ) : classes.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-white p-4 text-xs text-[var(--red-700)]">
              <span>{classes.error.message}</span>
              <Button size="sm" variant="secondary" onClick={classes.reload}>
                Retry
              </Button>
            </div>
          ) : pageItems(classes.data).length ? (
            <>
              <ul className="m-0 grid gap-2 p-0" aria-label={`Classes in ${course.name}`}>
                {pageItems(classes.data).map((classItem) => (
                  <li
                    className="grid list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded border border-line bg-white px-4 py-3 max-sm:grid-cols-1"
                    key={classItem.id}
                  >
                    <span className="grid min-w-0 gap-1.5">
                      <Link
                        className="truncate text-sm font-bold text-ink hover:text-brand-700 hover:underline"
                        to={coordinatorRoutes.class(classItem.id)}
                      >
                        {classItem.name}
                      </Link>
                      <span className="text-xs text-ink-subtle">
                        {classItem.mentorName || "Mentor not assigned"} · {classItem.activeEnrollmentsCount}/
                        {classItem.capacity} students
                      </span>
                      <ScheduleSummary
                        pattern={classItem.schedulePattern}
                        slots={classItem.scheduleSlots}
                      />
                    </span>
                    <StatusBadge status={classItem.status} />
                  </li>
                ))}
              </ul>
              {classes.data && classes.data.totalCount > PREVIEW_CLASS_COUNT ? (
                <Link
                  className="mt-3 inline-flex text-xs font-bold text-brand-700 hover:underline"
                  to={coordinatorRoutes.courseClasses(course.id)}
                >
                  View all {classes.data.totalCount} classes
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
    <ul className="m-0 flex flex-col gap-3 p-0" aria-label="Academic structure preview">
      {courses.map((course) => (
        <CourseStructureRow course={course} key={course.id} />
      ))}
    </ul>
  );
}
