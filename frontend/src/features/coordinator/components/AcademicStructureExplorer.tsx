import { useId, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, EmptyState, StatusBadge } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { ProgramCourseSummary } from "@/features/coordinator/types";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";

const PREVIEW_CLASS_COUNT = 5;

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

  return (
    <li className="list-none border-b border-line last:border-b-0">
      <div className="flex min-h-[84px] items-center gap-3 px-1 py-4 max-sm:items-start">
        <button
          type="button"
          className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
          aria-expanded={expanded}
          aria-controls={contentId}
          aria-label={(expanded ? "Collapse " : "Expand ") + course.name}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-between gap-4 max-sm:grid">
          <span className="grid min-w-0 gap-1">
            <Link
              id={headingId}
              className="truncate text-[15px] font-extrabold text-ink hover:text-brand-700 hover:underline"
              to={coordinatorRoutes.course(course.id)}
            >
              {course.name}
            </Link>
            <span className="text-[13px] text-ink-subtle">
              {course.level} · {course.classesCount}{" "}
              {course.classesCount === 1 ? "class" : "classes"} ·{" "}
              {course.activeEnrollmentsCount}/{course.totalCapacity} enrolled
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-5 max-sm:w-full max-sm:justify-between">
            <span className="grid min-w-[150px] gap-0.5 text-right text-[12px] text-ink-muted max-sm:text-left">
              {course.classesCount === 0 ? (
                <strong className="text-ink-muted">No classes yet</strong>
              ) : course.classesMissingMentorCount > 0 ||
                course.classesMissingScheduleCount > 0 ? (
                <strong className="text-[var(--red-700)]">
                  {course.classesMissingMentorCount +
                    course.classesMissingScheduleCount}{" "}
                  setup{" "}
                  {course.classesMissingMentorCount +
                    course.classesMissingScheduleCount ===
                  1
                    ? "item"
                    : "items"}
                </strong>
              ) : (
                <strong className="text-[var(--green-700)]">
                  Ready to operate
                </strong>
              )}
              <span>
                {course.upcomingSessionsCount} upcoming · {course.sessionsCount}{" "}
                total
              </span>
              {course.nextSessionDate && course.nextSessionStartTime ? (
                <span>
                  Next {formatDate(course.nextSessionDate)} ·{" "}
                  {course.nextSessionStartTime}
                </span>
              ) : null}
            </span>
            <StatusBadge status={course.status} variant="dot" />
          </span>
        </div>
      </div>

      {expanded ? (
        <div
          id={contentId}
          className="border-t border-line bg-surface-muted/70 px-4 py-3 sm:ml-11 sm:px-5"
          role="region"
          aria-labelledby={headingId}
        >
          {classes.loading ? (
            <div
              className="grid gap-2"
              aria-label="Loading classes"
              role="status"
            >
              {[0, 1].map((item) => (
                <div
                  className="h-16 animate-pulse rounded bg-white/80"
                  key={item}
                />
              ))}
            </div>
          ) : classes.error ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded bg-white p-4 text-xs text-[var(--red-700)]"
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
                className="m-0 divide-y divide-line p-0"
                aria-label={`Classes in ${course.name}`}
              >
                {pageItems(classes.data).map((classItem) => (
                  <li
                    className="grid list-none gap-3 py-3 first:pt-0 last:pb-0 md:grid-cols-[minmax(180px,1fr)_minmax(220px,1.25fr)_minmax(160px,.8fr)_auto] md:items-center"
                    key={classItem.id}
                  >
                    <span className="grid min-w-0 gap-1">
                      <Link
                        className="truncate text-sm font-bold text-ink hover:text-brand-700 hover:underline"
                        to={coordinatorRoutes.class(classItem.id)}
                      >
                        {classItem.name}
                      </Link>
                      {classItem.mentorName ? (
                        <span className="text-xs text-ink-subtle">
                          {classItem.mentorName}
                        </span>
                      ) : classItem.status !== "Archived" ? (
                        <Link
                          className="w-fit text-xs font-semibold text-[var(--red-700)] hover:underline"
                          to={coordinatorRoutes.classMentor(classItem.id)}
                        >
                          Assign mentor
                        </Link>
                      ) : (
                        <span className="text-xs font-semibold text-[var(--red-700)]">
                          Mentor not assigned
                        </span>
                      )}
                    </span>
                    <span className="grid gap-1">
                      <ScheduleSummary
                        pattern={classItem.schedulePattern}
                        slots={classItem.scheduleSlots}
                      />
                      {!classItem.schedulePattern &&
                      !classItem.scheduleSlots?.length ? (
                        classItem.status !== "Archived" ? (
                          <Link
                            className="w-fit text-xs font-semibold text-[var(--red-700)] hover:underline"
                            to={coordinatorRoutes.classSchedule(classItem.id)}
                          >
                            Set schedule
                          </Link>
                        ) : (
                          <span className="text-xs font-semibold text-[var(--red-700)]">
                            Schedule not set
                          </span>
                        )
                      ) : null}
                    </span>
                    <span className="grid gap-0.5 text-xs text-ink-muted">
                      <strong className="font-semibold text-ink">
                        {classItem.activeEnrollmentsCount}/{classItem.capacity}{" "}
                        enrolled
                      </strong>
                      <span>
                        {classItem.upcomingSessionsCount} upcoming ·{" "}
                        {classItem.sessionsCount} total
                      </span>
                      {classItem.nextSessionDate &&
                      classItem.nextSessionStartTime ? (
                        <span>
                          Next {formatDate(classItem.nextSessionDate)} ·{" "}
                          {classItem.nextSessionStartTime}
                        </span>
                      ) : null}
                    </span>
                    <StatusBadge status={classItem.status} variant="dot" />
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
    <ul className="m-0 p-0" aria-label="Academic structure preview">
      {courses.map((course) => (
        <CourseStructureRow course={course} key={course.id} />
      ))}
    </ul>
  );
}
