import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Circle,
  ExternalLink,
  Users,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui";
import UpcomingSessions from "@/features/coordinator/components/UpcomingSessions";
import { getClassWorkspaceState } from "@/features/coordinator/utils/classWorkspaceState";
import type { ClassDetail } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

interface ClassOverviewTabProps {
  classDetail: ClassDetail;
  onAssignMentor: () => void;
  onConfigureSchedule: () => void;
  onGenerateSessions: () => void;
  onEditClass: () => void;
  onSwitchToSettings: (section?: string) => void;
  onSwitchToSessions: () => void;
  onSwitchToStudents?: () => void;
}

export default function ClassOverviewTab({
  classDetail,
  onAssignMentor,
  onConfigureSchedule,
  onGenerateSessions,
  onEditClass,
  onSwitchToSettings,
  onSwitchToSessions,
  onSwitchToStudents,
}: ClassOverviewTabProps) {
  const state = getClassWorkspaceState(classDetail);
  const upcoming = [...(classDetail.upcomingSessions ?? [])]
    .filter((s) => s.status === "Upcoming")
    .sort((a, b) =>
      `${a.sessionDate}T${a.startTime}`.localeCompare(
        `${b.sessionDate}T${b.startTime}`,
      ),
    );
  const next = upcoming[0];
  const showTimetable = state.context === "delivery" || state.hasSessions;
  const action =
    state.nextSection === "period"
      ? { label: "Set delivery period", run: onEditClass }
      : state.nextSection === "mentor" && state.canAssignMentor
        ? { label: "Assign mentor", run: onAssignMentor }
        : state.nextSection === "schedule" && state.canEditTemplate
          ? { label: "Configure weekly template", run: onConfigureSchedule }
          : state.nextSection === "sessions" && state.canGenerate
            ? { label: "Review & generate sessions", run: onGenerateSessions }
            : { label: "Review settings", run: () => onSwitchToSettings() };
  const checklist = [
    { label: "Delivery period", done: state.hasPeriod, run: onEditClass },
    {
      label: "Class mentor",
      done: state.hasMentor,
      run: state.canAssignMentor
        ? onAssignMentor
        : () => onSwitchToSettings("mentor"),
    },
    ...(!state.hasSessions
      ? [
          {
            label: "Weekly template",
            done: state.hasTemplate,
            run: state.canEditTemplate
              ? onConfigureSchedule
              : () => onSwitchToSettings("schedule"),
          },
        ]
      : []),
    {
      label: "Dated sessions",
      done: state.hasSessions,
      run: state.hasSessions
        ? onSwitchToSessions
        : () => onSwitchToSettings("sessions"),
    },
  ];
  const progress =
    classDetail.nonCancelledSessionsCount > 0
      ? Math.min(
          100,
          Math.round(
            (classDetail.completedSessionsCount /
              classDetail.nonCancelledSessionsCount) *
              100,
          ),
        )
      : null;

  if (state.closed)
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <section
          className="rounded-xl border border-line bg-white p-5 sm:p-6"
          aria-label="Class history overview"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <CalendarCheck size={15} /> Delivery history
              </p>
              <h2 className="text-lg font-bold text-brand-950">
                {state.closedReason}
              </h2>
              <p className="mt-2 text-sm text-ink-muted">
                Configuration is retained for reference. Review session history
                and student evidence in their workspaces.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={onSwitchToSessions}>
              View session history
            </Button>
          </div>
          <dl className="mt-6 grid gap-5 border-t border-line pt-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-muted">
                Sessions marked completed
              </dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.completedSessionsCount}
                <span className="ml-1 text-sm font-normal text-ink-muted">
                  / {classDetail.nonCancelledSessionsCount}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Cancelled sessions</dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.cancelledSessionsCount}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">
                Current active enrollments
              </dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.activeEnrollmentsCount}
              </dd>
            </div>
          </dl>
          {classDetail.endDate && (
            <p className="mt-5 text-xs text-ink-muted">
              Scheduled end date:{" "}
              {formatDate(classDetail.endDate, "DD MMM YYYY")}.
            </p>
          )}
          {onSwitchToStudents && (
            <button
              type="button"
              className="mt-4 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              onClick={onSwitchToStudents}
            >
              Review student evidence <ArrowRight size={14} />
            </button>
          )}
        </section>
      </div>
    );

  return (
    <div className="space-y-5 p-4 sm:p-6">
      {state.context === "preparation" && (
        <section
          className="overflow-hidden rounded-xl border border-brand-100 bg-white"
          aria-label="Class preparation"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 bg-brand-50/60 p-5">
            <div className="max-w-xl">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
                {state.draftProgram
                  ? "Program in draft · preparation"
                  : "Before teaching begins"}
              </p>
              <h2 className="text-lg font-bold text-brand-950">
                {state.hasSessions && !state.nextSection
                  ? "Timetable prepared"
                  : "Prepare this class"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                {state.hasSessions && !state.nextSection
                  ? "Dated sessions are in place. Review the timetable, session instructors and roster before teaching begins."
                  : state.nextSection === "period"
                    ? "Start with the delivery period. It defines the dates available for this class."
                    : state.nextSection === "mentor"
                      ? "Assign a class mentor before generating the timetable."
                      : state.nextSection === "schedule"
                        ? "Save weekly meeting times, then review the dated sessions they will create. Individual sessions can also be managed in Sessions."
                        : "Review the saved delivery period and weekly template before generating dated sessions."}
              </p>
              {state.draftProgram && (
                <p className="mt-2 text-xs text-ink-muted">
                  Missing setup is preparation work, not an operational
                  incident.
                </p>
              )}
            </div>
            <Button
              size="sm"
              icon={ArrowRight}
              onClick={
                state.hasSessions && !state.nextSection
                  ? onSwitchToSessions
                  : action.run
              }
            >
              {state.hasSessions && !state.nextSection
                ? "Review timetable"
                : action.label}
            </Button>
          </div>
          <ul
            className="flex flex-wrap gap-x-5 gap-y-2 px-5 py-3"
            aria-label="Preparation checklist"
          >
            {checklist.map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  onClick={item.run}
                  className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-brand-700"
                >
                  {item.done ? (
                    <CheckCircle2 size={14} className="text-emerald-600" />
                  ) : (
                    <Circle size={14} className="text-ink-subtle" />
                  )}
                  {item.label}
                  <span className="sr-only">
                    {item.done ? " configured" : " not configured"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!state.closed &&
        state.context === "delivery" &&
        (!state.hasSessions || !state.hasPeriod) && (
          <section
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4"
            aria-label="Delivery setup needs review"
          >
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {!state.hasPeriod
                  ? "Delivery period not configured for this active class"
                  : "No non-cancelled sessions in this class"}
              </h2>
              <p className="mt-1 text-xs text-amber-900">
                {!state.hasPeriod
                  ? "This class is marked In Progress, but delivery dates have not been configured. Set the delivery period in Settings first."
                  : "Teaching has started. Bulk generation is locked; review history or add individual sessions."}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={
                !state.hasPeriod
                  ? () => onSwitchToSettings("period")
                  : onSwitchToSessions
              }
            >
              {!state.hasPeriod ? "Configure delivery period" : "Open sessions"}
            </Button>
          </section>
        )}
      <div
        className={cn(
          "grid items-start gap-5",
          showTimetable &&
            "min-[1200px]:grid-cols-[minmax(0,1.5fr)_minmax(250px,1fr)]",
        )}
      >
        {showTimetable && (
          <section
            className="min-w-0 rounded-xl border border-line bg-white p-5"
            aria-label="Next session"
          >
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-950">
              <CalendarClock size={17} className="text-brand-600" /> Next
              session
            </h2>
            {next ? (
              <div className="mt-4">
                <p className="text-lg font-bold text-brand-950">
                  {formatDate(next.sessionDate, "dddd, DD MMMM YYYY")}
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  {next.startTime.slice(0, 5)}–{next.endTime.slice(0, 5)} ·
                  Vietnam Time
                </p>
                {next.title && (
                  <p className="mt-3 break-words text-sm font-semibold text-ink">
                    {next.title}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-x-2 text-sm">
                  <span className="text-ink-muted">Instructor:</span>
                  <span className="font-medium text-ink">
                    {next.mentorName || "Mentor information unavailable"}
                  </span>
                </div>
                {next.meetingLink && (
                  <a
                    href={next.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
                  >
                    <Video size={14} /> Open meeting room{" "}
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-lg bg-surface-muted px-4 py-5">
                <h3 className="text-sm font-semibold text-ink">
                  {state.hasSessions
                    ? "No future session in the preview"
                    : "No dated sessions yet"}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {state.hasSessions
                    ? "Open Sessions to review running sessions, history and sessions still awaiting a status update."
                    : "Complete the class configuration or add an individual session to establish the timetable."}
                </p>
              </div>
            )}
            <button
              type="button"
              className="mt-4 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              onClick={onSwitchToSessions}
            >
              Open timetable & teaching content <ArrowRight size={14} />
            </button>
            {upcoming.length > 1 && (
              <div className="mt-4 border-t border-line pt-4">
                <h3 className="mb-3 text-xs font-semibold text-ink-muted">
                  After that
                </h3>
                <UpcomingSessions sessions={upcoming.slice(1)} limit={2} />
              </div>
            )}
          </section>
        )}
        <div className="min-w-0 space-y-5">
          {state.context === "delivery" && (
            <section
              className="rounded-xl border border-line bg-white p-5"
              aria-label="Delivery progress"
            >
              <h2 className="text-sm font-bold text-brand-950">
                Delivery progress
              </h2>
              <p className="mt-4 text-2xl font-bold text-brand-950">
                {classDetail.completedSessionsCount}
                <span className="ml-1 text-sm font-normal text-ink-muted">
                  / {classDetail.nonCancelledSessionsCount} sessions completed
                </span>
              </p>
              {progress !== null && (
                <div
                  role="progressbar"
                  aria-label="Session completion"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
                >
                  <div
                    className="h-full rounded-full bg-brand-600"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                Based on sessions marked completed. Cancelled sessions are
                excluded.
              </p>
            </section>
          )}
          <section
            className="rounded-xl border border-line bg-white p-5"
            aria-label="Roster review"
          >
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-950">
              <Users size={16} className="text-brand-600" /> Roster review
            </h2>
            <p className="mt-3 text-sm text-ink">
              <strong className="text-xl text-brand-950">
                {classDetail.activeEnrollmentsCount}
              </strong>{" "}
              / {classDetail.capacity} seats
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {classDetail.activeEnrollmentsCount === 0
                ? "No active enrollments. Review the roster and intake status."
                : "Check enrollment, recorded attendance and returned grades in Students."}
            </p>
            {onSwitchToStudents && (
              <button
                type="button"
                onClick={onSwitchToStudents}
                className="mt-3 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              >
                Review students <ArrowRight size={14} />
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
