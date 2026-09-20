import {
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CourseDetail } from "@/features/coordinator/types";
import type { Session } from "@/features/sessions/types";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

interface CourseDeliverySummaryProps {
  course: CourseDetail;
  upcomingSessions: Session[];
  upcomingSessionsLoading?: boolean;
  upcomingSessionsError?: boolean;
  onUpcomingSessionsRetry?: () => void;
}

export default function CourseDeliverySummary({
  course,
  upcomingSessions,
  upcomingSessionsLoading = false,
  upcomingSessionsError = false,
  onUpcomingSessionsRetry,
}: CourseDeliverySummaryProps) {
  const setupIssueCount =
    course.classesMissingMentorCount + course.classesMissingScheduleCount;
  const setupIssues = course.readinessIssues.flatMap((issue) => [
    ...(issue.missingMentor
      ? [
          {
            key: `${issue.classId}-mentor`,
            label: `${issue.className} has no mentor`,
            to: coordinatorRoutes.classMentor(issue.classId),
          },
        ]
      : []),
    ...(issue.missingSchedule
      ? [
          {
            key: `${issue.classId}-schedule`,
            label: `${issue.className} has no weekly schedule`,
            to: coordinatorRoutes.classSchedule(issue.classId),
          },
        ]
      : []),
  ]);
  return (
    <section className="mb-6 overflow-hidden rounded-md border border-line bg-white shadow-sm">
      <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.75fr)]">
        <div className="p-5 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="m-0 text-xs font-bold text-brand-700">
                Delivery readiness
              </p>
              <h2 className="mb-0 mt-1 text-xl font-extrabold text-ink">
                {course.classesCount}{" "}
                {course.classesCount === 1 ? "class" : "classes"}
                <span className="font-semibold text-ink-muted">
                  {` · ${course.activeEnrollmentsCount}/${course.totalCapacity} enrolled`}
                </span>
              </h2>
              {course.classesCount ? (
                <p className="mb-0 mt-1.5 text-xs text-ink-subtle">
                  {course.operationalClassesCount} upcoming or in-progress{" "}
                  {course.operationalClassesCount === 1
                    ? "class is"
                    : "classes are"}{" "}
                  included in readiness.
                </p>
              ) : null}
            </div>
            <Link
              className="text-sm font-bold text-brand-700 hover:underline"
              to={coordinatorRoutes.courseClasses(course.id)}
            >
              View all classes
            </Link>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md bg-canvas px-4 py-3">
              <span className="text-xs text-ink-subtle">Mentor coverage</span>
              <strong className="mt-1 block text-base text-ink">
                {course.operationalClassesCount
                  ? `${course.assignedMentorsCount}/${course.operationalClassesCount} assigned`
                  : "No operational classes"}
              </strong>
            </div>
            <div className="rounded-md bg-canvas px-4 py-3">
              <span className="text-xs text-ink-subtle">Schedule coverage</span>
              <strong className="mt-1 block text-base text-ink">
                {course.operationalClassesCount
                  ? `${course.scheduledClassesCount}/${course.operationalClassesCount} configured`
                  : "No operational classes"}
              </strong>
            </div>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            {!course.classesCount ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
                <CircleAlert size={18} aria-hidden="true" />
                Create the first class to begin delivery setup.
              </div>
            ) : !course.operationalClassesCount ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted">
                <CheckCircle2 size={18} aria-hidden="true" />
                No upcoming or in-progress classes require setup.
              </div>
            ) : setupIssueCount ? (
              <div className="flex items-start gap-3">
                <CircleAlert
                  className="mt-0.5 shrink-0 text-amber-600"
                  size={18}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <strong className="text-sm text-ink">
                    {setupIssueCount} setup{" "}
                    {setupIssueCount === 1 ? "gap" : "gaps"}
                  </strong>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {setupIssues.slice(0, 3).map((issue) => (
                      <Link
                        className="font-semibold text-amber-800 hover:underline"
                        key={issue.key}
                        to={issue.to}
                      >
                        {issue.label}
                      </Link>
                    ))}
                    {setupIssueCount > 3 ? (
                      <span className="text-ink-subtle">
                        +{setupIssueCount - 3} more
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <CheckCircle2 size={18} aria-hidden="true" />
                No mentor or schedule setup gaps reported.
              </div>
            )}
          </div>
        </div>

        <aside className="border-t border-line bg-brand-50/60 p-5 lg:border-l lg:border-t-0 lg:p-6">
          <div className="flex items-center gap-2 text-xs font-bold text-brand-700">
            <CalendarClock size={17} aria-hidden="true" />
            Upcoming activity
          </div>
          {upcomingSessionsLoading ? (
            <div
              className="mt-4 grid gap-4"
              aria-label="Loading upcoming sessions"
            >
              {[0, 1, 2].map((item) => (
                <div className="animate-pulse" key={item}>
                  <div className="h-4 w-32 rounded bg-brand-100" />
                  <div className="mt-2 h-3 w-44 rounded bg-brand-100" />
                </div>
              ))}
            </div>
          ) : upcomingSessionsError ? (
            <div className="mt-4">
              <strong className="block text-sm text-ink">
                Upcoming activity unavailable
              </strong>
              <p className="mb-3 mt-1 text-sm leading-relaxed text-ink-muted">
                The course remains available while this activity is reloaded.
              </p>
              {onUpcomingSessionsRetry ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={RefreshCw}
                  onClick={onUpcomingSessionsRetry}
                >
                  Retry
                </Button>
              ) : null}
            </div>
          ) : upcomingSessions.length ? (
            <ol className="m-0 mt-3 divide-y divide-brand-100 p-0">
              {upcomingSessions.map((session) => (
                <li className="list-none py-3 first:pt-1" key={session.id}>
                  <strong className="block text-sm text-ink">
                    {formatDate(session.sessionDate, "DD MMM YYYY")} ·{" "}
                    {formatTimeOnly(session.startTime)}–
                    {formatTimeOnly(session.endTime)}
                  </strong>
                  <span className="mt-1 block text-xs text-ink-muted">
                    {session.className} ·{" "}
                    {session.mentorName || "Mentor not assigned"}
                  </span>
                  <Link
                    className="mt-1.5 inline-flex text-xs font-bold text-brand-700 hover:underline"
                    to={coordinatorRoutes.classSessions(session.classId)}
                  >
                    Open class sessions
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4">
              <strong className="block text-base text-ink">
                No upcoming sessions
              </strong>
              <p className="mb-0 mt-1 text-sm leading-relaxed text-ink-muted">
                Open a class to review its schedule and generated sessions.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
