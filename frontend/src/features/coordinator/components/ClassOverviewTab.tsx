import type { ReactNode } from "react";
import { classClosureMessage } from "@/features/coordinator/utils/classMessages";
import { useTranslation } from "@/shared/i18n";
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import { getLanguage, getLocale } from "@/shared/i18n";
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
      <div className="space-y-4 p-4 sm:p-6">
        <section
          className="rounded-2xl border border-line/70 bg-white p-5 sm:p-6"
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
    <div className="space-y-4 p-4 sm:p-6">
      {state.context === "preparation" && (
        <section
          className="overflow-hidden rounded-2xl border border-line/70 bg-white"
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
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"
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
          "grid items-start gap-4",
          showTimetable && "lg:grid-cols-[280px_minmax(0,1fr)]",
        )}
      >
        {showTimetable && (
          <aside
            className="min-w-0 rounded-2xl border border-line/70 bg-white p-4"
            aria-label={t("academic:classOverview.progress")}
          >
            <h2 className="text-sm font-semibold text-ink">
              {t("academic:classOverview.progress")}
            </h2>
            <div className="mt-2 flex items-baseline justify-between gap-2 text-xs text-ink-muted">
              <span>
                {t("academic:classOverview.progressRatio", {
                  done: classDetail.completedSessionsCount,
                  total: classDetail.nonCancelledSessionsCount,
                })}
              </span>
              {progress !== null && (
                <span className="tabular-nums">{progress}%</span>
              )}
            </div>
            <div
              role="progressbar"
              aria-label={t("academic:classOverview.completionAria")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress ?? 0}
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className="h-full rounded-full bg-brand-600"
                style={{ width: `${progress ?? 0}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-subtle">
              {t("academic:classOverview.progressHint")}
            </p>
            {upcoming.length > 1 && (
              <div className="mt-4 border-t border-line pt-3">
                <h3 className="mb-1 text-xs font-semibold text-ink-muted">
                  {t("academic:classOverview.after")}
                </h3>
                <ol className="m-0 list-none p-0">
                  {upcoming.slice(1, 5).map((session) => (
                    <li
                      key={session.id}
                      className="flex items-center gap-3 rounded-lg py-2"
                    >
                      <Circle
                        size={18}
                        className="shrink-0 text-ink-subtle"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-ink">
                          {sessionDay(session.sessionDate, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                          })}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {session.startTime.slice(0, 5)}–
                          {session.endTime.slice(0, 5)}
                          {session.mentorName ? ` · ${session.mentorName}` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <button
              type="button"
              className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-xs font-medium text-ink transition-colors hover:border-brand-600 hover:bg-brand-600 hover:text-white"
              onClick={onSwitchToSessions}
            >
              {t("academic:classOverview.allSessions")}
              <ArrowRight size={14} />
            </button>
          </aside>
        )}

        <div className="min-w-0 space-y-4">
          {showTimetable && (
            <section
              className="min-w-0 overflow-hidden rounded-2xl border border-line/70 bg-white"
              aria-label={t("academic:classOverview.next")}
            >
              {next ? (
                <div className="flex flex-wrap items-start justify-between gap-4 px-4 pt-4">
                  <div className="flex min-w-[15rem] flex-1 items-start gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
                    >
                      <strong className="text-2xl font-semibold leading-7">
                        {Number(next.sessionDate.slice(8, 10))}
                      </strong>
                      <span className="text-xs font-medium">
                        {badgeMonth(next.sessionDate)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          {t("academic:classOverview.next")}
                        </span>
                        <StatusBadge status={next.status} />
                      </div>
                      <h2 className="break-words text-lg font-semibold text-ink">
                        {next.title ||
                          sessionDay(next.sessionDate, {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                          })}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <Clock className="size-4" />
                          {next.startTime.slice(0, 5)}–
                          {next.endTime.slice(0, 5)}
                          {t("academic:classOverview.vietnamTime")}
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <Users className="size-3.5 shrink-0" />
                          {next.mentorName ||
                            t("academic:classOverview.mentorUnavailable")}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Video className="size-3.5 shrink-0" />
                          {next.meetingLink
                            ? t("academic:classOverview.roomReady")
                            : t("academic:classOverview.roomMissing")}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    icon={ArrowRight}
                    onClick={onSwitchToSessions}
                  >
                    {t("academic:classOverview.openSessions")}
                  </Button>
                </div>
              ) : (
                <div className="px-4 pt-4">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <CalendarClock size={16} className="text-brand-600" />
                    {t("academic:classOverview.next")}
                  </h2>
                  <div className="mt-3 rounded-xl bg-slate-50 px-4 py-4">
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
                </div>
              )}
              <div className="mt-4 border-t border-line px-4 py-4">
                <h3 className="mb-3 text-sm font-semibold text-ink">
                  {t("academic:classOverview.classFacts")}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 min-[1600px]:grid-cols-4">
                  <FactTile
                    icon={CalendarDays}
                    label={t("academic:classOverview.periodLabel")}
                    value={
                      classDetail.startDate && classDetail.endDate
                        ? `${formatDate(classDetail.startDate, "DD/MM/YYYY")} – ${formatDate(classDetail.endDate, "DD/MM/YYYY")}`
                        : t("academic:classWorkspace.periodMissing")
                    }
                  />
                  <FactTile
                    icon={Users}
                    label={t("academic:classOverview.mentorLabel")}
                    value={
                      classDetail.mentor?.fullName ||
                      t("academic:classOverview.mentorUnavailable")
                    }
                  />
                  <FactTile
                    icon={CalendarCheck}
                    label={t("academic:classOverview.sessionsLabel")}
                    value={t("academic:classOverview.sessionsValue", {
                      done: classDetail.completedSessionsCount,
                      total: classDetail.nonCancelledSessionsCount,
                    })}
                  />
                  <FactTile
                    icon={Video}
                    label={t("academic:classOverview.onlineRoom")}
                    value={
                      next?.meetingLink
                        ? t("academic:classOverview.roomLinkReady")
                        : t("academic:classOverview.roomLinkMissing")
                    }
                    action={
                      next?.meetingLink ? (
                        <a
                          href={next.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                        >
                          {t("academic:classOverview.openRoom")}
                          <ExternalLink size={12} />
                        </a>
                      ) : null
                    }
                  />
                </div>
                <div className="mt-3">
                  <div className="rounded-xl border border-line p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <Users size={16} className="text-ink-muted" />
                        {t("academic:classOverview.roster")}
                      </h4>
                      {onSwitchToStudents && (
                        <button
                          type="button"
                          onClick={onSwitchToStudents}
                          className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-ink hover:bg-slate-50"
                        >
                          {t("academic:classOverview.reviewStudents")}
                          <ArrowRight size={12} />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <p className="m-0 text-sm text-ink">
                        <strong className="text-lg font-semibold">
                          {classDetail.activeEnrollmentsCount}
                        </strong>{" "}
                        / {classDetail.capacity} {t("academic:fields.seats")}
                      </p>
                      <p className="m-0 text-xs leading-relaxed text-ink-muted">
                        {classDetail.activeEnrollmentsCount === 0
                          ? t("academic:classOverview.noEnrollments")
                          : t("academic:classOverview.rosterHelp")}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}
          {!showTimetable && (
            <section
              className="rounded-2xl border border-line/70 bg-white p-4"
              aria-label={t("academic:classOverview.roster")}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Users size={16} className="text-ink-muted" />
                  {t("academic:classOverview.roster")}
                </h2>
                {onSwitchToStudents && (
                  <button
                    type="button"
                    onClick={onSwitchToStudents}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-ink hover:bg-slate-50"
                  >
                    {t("academic:classOverview.reviewStudents")}
                    <ArrowRight size={12} />
                  </button>
                )}
              </div>
              <p className="mt-2 text-sm text-ink">
                <strong className="text-lg font-semibold">
                  {classDetail.activeEnrollmentsCount}
                </strong>{" "}
                / {classDetail.capacity} {t("academic:fields.seats")}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {classDetail.activeEnrollmentsCount === 0
                  ? t("academic:classOverview.noEnrollments")
                  : t("academic:classOverview.rosterHelp")}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** A labelled fact in a light tile, as on the session overview of the class workspaces. */
function FactTile({
  icon: Icon,
  label,
  value,
  action,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-line bg-slate-50/60 px-4 py-3">
      <Icon
        size={16}
        className="mt-0.5 shrink-0 text-ink-muted"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className="m-0 text-xs text-ink-muted">{label}</p>
        <p className="m-0 mt-0.5 break-words text-sm font-semibold text-ink">
          {value}
        </p>
        {action}
      </div>
    </div>
  );
}

/** A session date in the words of the class workspaces, e.g. "Tuesday, December 8" (session dates carry no time zone). */
function sessionDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(getLocale(), {
    ...options,
    timeZone: "UTC",
  });
}

/** Month under the day in the date badge: "T12" in Vietnamese, "DEC" in English, as in the class workspaces. */
function badgeMonth(date: string) {
  return getLanguage() === "vi"
    ? `T${Number(date.slice(5, 7))}`
    : sessionDay(date, { month: "short" }).toUpperCase();
}
