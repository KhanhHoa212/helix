import { CalendarClock, CircleAlert, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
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
            to: `${coordinatorRoutes.classMentor(issue.classId)}?courseId=${course.id}`,
          },
        ]
      : []),
    ...(issue.missingSchedule
      ? [
          {
            key: `${issue.classId}-schedule`,
            label: `${issue.className} has no weekly schedule`,
            to: `${coordinatorRoutes.classSchedule(issue.classId)}?courseId=${course.id}`,
          },
        ]
      : []),
  ]);
  return (
    <section className="mb-6 overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.75fr)]">
        <div className="p-5 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                Delivery readiness
              </p>
              <h2 className="mb-0 mt-1 text-[22px] font-black text-ink">
                {course.classesCount}{" "}
                {course.classesCount === 1 ? "class" : "classes"}
                <span className="font-semibold text-ink-muted">
                  {` · ${course.activeEnrollmentsCount}/${course.totalCapacity} enrolled`}
                </span>
              </h2>
              {course.classesCount ? (
                <p className="mb-0 mt-1.5 text-[13px] text-ink-subtle">
                  {course.operationalClassesCount} upcoming or in-progress{" "}
                  {course.operationalClassesCount === 1
                    ? "class is"
                    : "classes are"}{" "}
                  included in readiness.
                </p>
              ) : null}
            </div>
            <a
              className="text-[13px] font-bold text-brand-700 hover:underline"
              href="#classes"
            >
              Jump to classes
            </a>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-[16px] border border-line p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                Mentor coverage
              </span>
              <strong className="mt-1 block text-[15px] font-extrabold text-ink">
                {course.operationalClassesCount
                  ? `${course.assignedMentorsCount}/${course.operationalClassesCount} assigned`
                  : "No operational classes"}
              </strong>
            </div>
            <div className="rounded-[16px] border border-line p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                Schedule coverage
              </span>
              <strong className="mt-1 block text-[15px] font-extrabold text-ink">
                {course.operationalClassesCount
                  ? `${course.scheduledClassesCount}/${course.operationalClassesCount} configured`
                  : "No operational classes"}
              </strong>
            </div>
          </div>

          {setupIssueCount > 0 && (
            <div className="mt-5 rounded-[16px] border border-[#f4c8b3]/50 bg-[#fff1eb]/50 p-4">
              <div className="flex items-start gap-3">
                <CircleAlert
                  className="mt-0.5 shrink-0 text-[#d65518]"
                  size={18}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <strong className="text-[14px] font-extrabold text-[#a84414]">
                    {setupIssueCount} setup{" "}
                    {setupIssueCount === 1 ? "gap" : "gaps"}
                  </strong>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-[13px]">
                    {setupIssues.slice(0, 3).map((issue) => (
                      <AcademicEntityLink
                        className="font-bold text-[#d65518] hover:underline"
                        key={issue.key}
                        to={issue.to}
                      >
                        {issue.label}
                      </AcademicEntityLink>
                    ))}
                    {setupIssueCount > 3 ? (
                      <span className="font-semibold text-[#a84414]/70">
                        +{setupIssueCount - 3} more
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="border-t border-line bg-[#f9fbfc] p-5 lg:border-l lg:border-t-0 lg:p-6">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-brand-700">
            <CalendarClock size={16} aria-hidden="true" />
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
              <strong className="block text-[14px] font-bold text-ink">
                Upcoming activity unavailable
              </strong>
              <p className="mb-3 mt-1 text-[13px] leading-relaxed text-ink-muted">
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
            <ol className="m-0 mt-3 divide-y divide-black/[0.04] p-0">
              {upcomingSessions.map((session) => (
                <li className="list-none py-3.5 first:pt-1" key={session.id}>
                  <strong className="block text-[13px] font-bold text-ink">
                    {formatDate(session.sessionDate, "DD MMM YYYY")} ·{" "}
                    {formatTimeOnly(session.startTime)}–
                    {formatTimeOnly(session.endTime)}
                  </strong>
                  <span className="mt-1 block text-[12.5px] font-medium text-ink-subtle">
                    {session.className} ·{" "}
                    {session.mentorName || "Mentor not assigned"}
                  </span>
                  <AcademicEntityLink
                    className="mt-1.5 inline-flex text-[12px] font-bold text-brand-700 hover:underline"
                    to={`${coordinatorRoutes.classSessions(session.classId)}?courseId=${course.id}`}
                  >
                    Open class sessions
                  </AcademicEntityLink>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4">
              <strong className="block text-[14px] font-bold text-ink">
                No upcoming sessions
              </strong>
              <p className="mb-0 mt-1 text-[13px] leading-relaxed text-ink-subtle">
                Open a class to review its schedule and generated sessions.
              </p>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
