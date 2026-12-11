import { useTranslation } from "@/shared/i18n";
import { Link, useLocation } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  Clock3,
  Video,
  UserCheck,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { cn } from "@/shared/utils/cn";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";
import type { Session } from "@/features/sessions/types";

const actionStyle =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-line-dark bg-surface px-2.5 text-xs font-semibold text-ink no-underline transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

function AgendaRow({ session, today }: { session: Session; today: string }) {
  const { t } = useTranslation();
  const location = useLocation();
  const backTo = `${location.pathname}${location.search}${location.hash}`;
  const title = session.title?.trim();

  return (
    <li className="group flex min-w-0 items-center gap-3 rounded-xl px-1.5 py-3 transition-colors hover:bg-surface-hover/50">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
        <CalendarDays size={16} aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <Link
            to={coordinatorRoutes.class(session.classId)}
            state={{ backTo }}
            className="truncate text-sm font-semibold text-ink no-underline transition-colors hover:text-brand-700 hover:underline focus-visible:outline-brand-600"
            title={session.className}
          >
            {session.className}
          </Link>
          {title ? (
            <span
              className="hidden truncate text-xs text-ink-muted sm:inline"
              title={title}
            >
              · {title}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted tabular-nums">
          <time dateTime={session.sessionDate} className="font-medium text-ink">
            {session.sessionDate === today
              ? t("overview:today")
              : formatDate(session.sessionDate, "ddd, D MMM")}
          </time>
          <span className="inline-flex items-center gap-1">
            <Clock3 size={11} aria-hidden="true" />
            {formatTimeOnly(session.startTime)}–
            {formatTimeOnly(session.endTime)}
          </span>
          {session.mentorName ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <UserCheck
                size={11}
                className="shrink-0 text-ink-subtle"
                aria-hidden="true"
              />
              <span className="truncate">{session.mentorName}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="shrink-0">
        {session.meetingLink ? (
          <a
            href={session.meetingLink}
            target="_blank"
            rel="noreferrer noopener"
            className={cn(
              actionStyle,
              "border-sky-300/80 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15",
            )}
            aria-label={t("overview:joinNamed", { name: session.className })}
          >
            <Video size={12} aria-hidden="true" />
            {t("overview:join")}
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        ) : (
          <Link
            to={coordinatorRoutes.classSessions(session.classId)}
            state={{ backTo }}
            className={actionStyle}
            aria-label={t("overview:viewSessionsNamed", {
              name: session.className,
            })}
          >
            {t("overview:viewSessions")}
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>
    </li>
  );
}

export function OverviewAgendaTimeline({
  sessions = [],
  totalCount: _totalCount,
  loading = false,
  refreshing = false,
  error = false,
  onRetry,
  nextSession,
  nextLoading = false,
  today,
  mode,
  onMode,
}: {
  sessions?: Session[];
  totalCount?: number;
  loading?: boolean;
  refreshing?: boolean;
  error?: boolean;
  onRetry?: () => void;
  nextSession?: Session;
  nextLoading?: boolean;
  today: string;
  mode: "today" | "next";
  onMode: (mode: "today" | "next") => void;
}) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t("overview:agendaAria")}
      className="min-w-0 rounded-2xl border border-line bg-surface p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-base font-semibold text-ink">
          {t("overview:agenda")}
        </h2>

        <div
          role="group"
          aria-label={t("overview:timeframe")}
          className="inline-flex shrink-0 rounded-xl border border-line bg-surface-muted/70 p-0.5"
        >
          {(["today", "next"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onMode(value)}
              className={cn(
                "rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                mode === value
                  ? "bg-surface text-ink shadow-2xs"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {value === "today"
                ? t("overview:remainingToday")
                : t("overview:nextDays")}
            </button>
          ))}
        </div>
      </header>

      <div
        aria-busy={loading || refreshing}
        className="mt-3.5 border-t border-line/60 pt-2"
      >
        {error && (
          <div
            role="alert"
            className="my-2 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800"
          >
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            <p className="flex-1 font-medium">
              {sessions.length
                ? t("overview:agendaStale")
                : t("overview:agendaLoadFailed")}
            </p>
            {onRetry && (
              <button type="button" onClick={onRetry} className={actionStyle}>
                {t("overview:retry")}
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div
            role="status"
            aria-label={t("overview:loadingSessions")}
            className="divide-y divide-line/60"
          >
            {[0, 1, 2].map((key) => (
              <div
                key={key}
                className="flex items-center gap-3 py-3 motion-safe:animate-pulse"
                aria-hidden="true"
              >
                <div className="h-9 w-9 shrink-0 rounded-xl bg-surface-muted" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-1/2 rounded bg-surface-muted" />
                  <div className="h-3 w-1/3 rounded bg-surface-muted/70" />
                </div>
              </div>
            ))}
          </div>
        ) : sessions.length ? (
          <ul
            aria-label={t("overview:upcomingSessions")}
            className="divide-y divide-line/60"
          >
            {sessions.slice(0, 5).map((session) => (
              <AgendaRow key={session.id} session={session} today={today} />
            ))}
          </ul>
        ) : !error ? (
          <div className="py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-ink-muted">
              <span>
                {mode === "today"
                  ? t("overview:noRemaining")
                  : t("overview:noNext")}
              </span>
              {mode === "today" ? (
                <button
                  type="button"
                  onClick={() => onMode("next")}
                  className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                >
                  {t("overview:viewNext")}
                  <ArrowRight size={12} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {mode === "today" && (nextLoading || nextSession) && (
              <div className="mt-1 border-t border-line/60 pt-2">
                <p className="text-xs font-medium text-ink-subtle">
                  {t("overview:nextPreview")}
                </p>
                {nextLoading ? (
                  <p role="status" className="py-2 text-xs text-ink-muted">
                    {t("overview:checkingSessions")}
                  </p>
                ) : (
                  nextSession && (
                    <ul aria-label={t("overview:nextScheduled")}>
                      <AgendaRow session={nextSession} today={today} />
                    </ul>
                  )
                )}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <footer className="mt-2 flex items-center justify-end border-t border-line/60 pt-3 text-xs">
        <Link
          to={`${coordinatorRoutes.sessions}?week=${today}`}
          className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
        >
          {t("overview:openTimetable")}
          <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </footer>
    </section>
  );
}
