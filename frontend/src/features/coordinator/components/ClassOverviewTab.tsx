import { classClosureMessage } from "@/features/coordinator/utils/classMessages";
import { useTranslation } from "@/shared/i18n";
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
  const { t } = useTranslation();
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
      ? { label: t("academic:classOverview.setPeriod"), run: onEditClass }
      : state.nextSection === "mentor" && state.canAssignMentor
        ? {
            label: t("academic:classOverview.assignMentor"),
            run: onAssignMentor,
          }
        : state.nextSection === "schedule" && state.canEditTemplate
          ? {
              label: t("academic:classOverview.weeklyTemplate"),
              run: onConfigureSchedule,
            }
          : state.nextSection === "sessions" && state.canGenerate
            ? {
                label: t("academic:classOverview.reviewGenerate"),
                run: onGenerateSessions,
              }
            : {
                label: t("academic:classOverview.reviewSettings"),
                run: () => onSwitchToSettings(),
              };
  const checklist = [
    {
      label: t("academic:classNav.period"),
      done: state.hasPeriod,
      run: onEditClass,
    },
    {
      label: t("academic:classOverview.classMentor"),
      done: state.hasMentor,
      run: state.canAssignMentor
        ? onAssignMentor
        : () => onSwitchToSettings("mentor"),
    },
    ...(!state.hasSessions
      ? [
          {
            label: t("academic:classOverview.weekly"),
            done: state.hasTemplate,
            run: state.canEditTemplate
              ? onConfigureSchedule
              : () => onSwitchToSettings("schedule"),
          },
        ]
      : []),
    {
      label: t("academic:classOverview.dated"),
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
          aria-label={t("academic:classOverview.historyAria")}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink-muted">
                <CalendarCheck size={15} />
                {t("academic:classOverview.history")}
              </p>
              <h2 className="text-lg font-bold text-brand-950">
                {classClosureMessage(state.closedReasonCode)}
              </h2>
              <p className="mt-2 text-sm text-ink-muted">
                {t("academic:classOverview.historyHelp")}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={onSwitchToSessions}>
              {t("academic:classOverview.viewHistory")}
            </Button>
          </div>
          <dl className="mt-6 grid gap-5 border-t border-line pt-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-muted">
                {t("academic:classOverview.completedMarked")}
              </dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.completedSessionsCount}
                <span className="ml-1 text-sm font-normal text-ink-muted">
                  / {classDetail.nonCancelledSessionsCount}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">
                {t("academic:classOverview.cancelled")}
              </dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.cancelledSessionsCount}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">
                {t("academic:classOverview.activeEnrollments")}
              </dt>
              <dd className="mt-1 text-2xl font-bold text-brand-950">
                {classDetail.activeEnrollmentsCount}
              </dd>
            </div>
          </dl>
          {classDetail.endDate && (
            <p className="mt-5 text-xs text-ink-muted">
              {t("academic:classOverview.endPrefix")}{" "}
              {formatDate(classDetail.endDate, "DD MMM YYYY")}.
            </p>
          )}
          {onSwitchToStudents && (
            <button
              type="button"
              className="mt-4 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              onClick={onSwitchToStudents}
            >
              {t("academic:classOverview.reviewEvidence")}
              <ArrowRight size={14} />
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
          aria-label={t("academic:classOverview.preparationAria")}
        >
          <div className="flex flex-wrap items-start justify-between gap-4 bg-brand-50/60 p-5">
            <div className="max-w-xl">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-700">
                {state.draftProgram
                  ? t("academic:classOverview.draftPreparation")
                  : t("academic:classOverview.beforeTeaching")}
              </p>
              <h2 className="text-lg font-bold text-brand-950">
                {state.hasSessions && !state.nextSection
                  ? t("academic:classOverview.prepared")
                  : t("academic:classOverview.prepare")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                {state.hasSessions && !state.nextSection
                  ? t("academic:classOverview.preparedHelp")
                  : state.nextSection === "period"
                    ? t("academic:classOverview.periodFirst")
                    : state.nextSection === "mentor"
                      ? t("academic:classOverview.mentorFirst")
                      : state.nextSection === "schedule"
                        ? t("academic:classOverview.weeklyFirst")
                        : t("academic:classOverview.reviewBeforeGenerate")}
              </p>
              {state.draftProgram && (
                <p className="mt-2 text-xs text-ink-muted">
                  {t("academic:classOverview.draftHint")}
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
                ? t("academic:classOverview.reviewTimetable")
                : action.label}
            </Button>
          </div>
          <ul
            className="flex flex-wrap gap-x-5 gap-y-2 px-5 py-3"
            aria-label={t("academic:classOverview.checklist")}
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
                    {item.done
                      ? t("academic:classOverview.configured")
                      : t("academic:classOverview.notConfigured")}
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
            aria-label={t("academic:classOverview.needsReview")}
          >
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                {!state.hasPeriod
                  ? t("academic:classOverview.missingPeriodTitle")
                  : t("academic:classOverview.noSessionsTitle")}
              </h2>
              <p className="mt-1 text-xs text-amber-900">
                {!state.hasPeriod
                  ? t("academic:classOverview.missingPeriodHelp")
                  : t("academic:classOverview.startedNoSessions")}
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
              {!state.hasPeriod
                ? t("academic:classOverview.configurePeriod")
                : t("academic:classOverview.openSessions")}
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
            aria-label={t("academic:classOverview.next")}
          >
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-950">
              <CalendarClock size={17} className="text-brand-600" />
              {t("academic:classOverview.next")}
            </h2>
            {next ? (
              <div className="mt-4">
                <p className="text-lg font-bold text-brand-950">
                  {formatDate(next.sessionDate, "dddd, DD MMMM YYYY")}
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  {next.startTime.slice(0, 5)}–{next.endTime.slice(0, 5)}
                  {t("academic:classOverview.vietnamTime")}
                </p>
                {next.title && (
                  <p className="mt-3 break-words text-sm font-semibold text-ink">
                    {next.title}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-x-2 text-sm">
                  <span className="text-ink-muted">
                    {t("academic:classOverview.instructor")}
                  </span>
                  <span className="font-medium text-ink">
                    {next.mentorName ||
                      t("academic:classOverview.mentorUnavailable")}
                  </span>
                </div>
                {next.meetingLink && (
                  <a
                    href={next.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
                  >
                    <Video size={14} />
                    {t("academic:classOverview.openRoom")}{" "}
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-lg bg-surface-muted px-4 py-5">
                <h3 className="text-sm font-semibold text-ink">
                  {state.hasSessions
                    ? t("academic:classOverview.noFuture")
                    : t("academic:classOverview.noDated")}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {state.hasSessions
                    ? t("academic:classOverview.noFutureHelp")
                    : t("academic:classOverview.noDatedHelp")}
                </p>
              </div>
            )}
            <button
              type="button"
              className="mt-4 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              onClick={onSwitchToSessions}
            >
              {t("academic:classOverview.openContent")}
              <ArrowRight size={14} />
            </button>
            {upcoming.length > 1 && (
              <div className="mt-4 border-t border-line pt-4">
                <h3 className="mb-3 text-xs font-semibold text-ink-muted">
                  {t("academic:classOverview.after")}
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
              aria-label={t("academic:classOverview.progress")}
            >
              <h2 className="text-sm font-bold text-brand-950">
                {t("academic:classOverview.progress")}
              </h2>
              <p className="mt-4 text-2xl font-bold text-brand-950">
                {t("academic:classOverview.progressRatio", {
                  done: classDetail.completedSessionsCount,
                  total: classDetail.nonCancelledSessionsCount,
                })}
              </p>
              {progress !== null && (
                <div
                  role="progressbar"
                  aria-label={t("academic:classOverview.completionAria")}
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
                {t("academic:classOverview.progressHint")}
              </p>
            </section>
          )}
          <section
            className="rounded-xl border border-line bg-white p-5"
            aria-label={t("academic:classOverview.roster")}
          >
            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-950">
              <Users size={16} className="text-brand-600" />
              {t("academic:classOverview.roster")}
            </h2>
            <p className="mt-3 text-sm text-ink">
              <strong className="text-xl text-brand-950">
                {classDetail.activeEnrollmentsCount}
              </strong>{" "}
              / {classDetail.capacity} {t("academic:fields.seats")}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {classDetail.activeEnrollmentsCount === 0
                ? t("academic:classOverview.noEnrollments")
                : t("academic:classOverview.rosterHelp")}
            </p>
            {onSwitchToStudents && (
              <button
                type="button"
                onClick={onSwitchToStudents}
                className="mt-3 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              >
                {t("academic:classOverview.reviewStudents")}
                <ArrowRight size={14} />
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
