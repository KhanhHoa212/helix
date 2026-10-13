import { Link, useLocation } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  Clock,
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
  "inline-flex h-8 w-[156px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

function AgendaRow({ session, today }: { session: Session; today: string }) {
  const location = useLocation();
  const backTo = `${location.pathname}${location.search}${location.hash}`;
  const title = session.title?.trim();
  return (
    <li className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-4 py-4">
      <div className="text-xs tabular-nums">
        <time
          dateTime={session.sessionDate}
          className="font-semibold text-brand-950"
        >
          {session.sessionDate === today
            ? "Today"
            : formatDate(session.sessionDate, "ddd, D MMM")}
        </time>
        <p className="mt-1 text-slate-600">
          {formatTimeOnly(session.startTime)}–{formatTimeOnly(session.endTime)}
        </p>
      </div>
      <div className="min-w-0">
        <Link
          to={coordinatorRoutes.class(session.classId)}
          state={{ backTo }}
          className="block truncate text-sm font-semibold text-brand-950 hover:text-brand-700 hover:underline focus-visible:outline-brand-600"
          title={session.className}
        >
          {session.className}
        </Link>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          {session.mentorName && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <UserCheck
                size={13}
                className="shrink-0 text-slate-400"
                aria-hidden="true"
              />
              <span className="truncate">{session.mentorName}</span>
            </span>
          )}
          {title && (
            <span className="max-w-56 truncate" title={title}>
              {title}
            </span>
          )}
        </div>
      </div>
      {session.meetingLink ? (
        <a
          href={session.meetingLink}
          target="_blank"
          rel="noreferrer noopener"
          className={cn(
            actionStyle,
            "border-sky-200 bg-sky-50/60 text-sky-800",
          )}
          aria-label={`Join meeting for ${session.className}`}
        >
          <Video size={13} aria-hidden="true" />
          Join meeting
          <ExternalLink size={11} aria-hidden="true" />
        </a>
      ) : (
        <Link
          to={coordinatorRoutes.classSessions(session.classId)}
          state={{ backTo }}
          className={actionStyle}
          aria-label={`View sessions for ${session.className}`}
        >
          View sessions <ArrowRight size={13} aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

export function OverviewAgendaTimeline({
  sessions = [],
  totalCount,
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
  return (
    <section
      aria-label="Delivery agenda"
      className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-50 text-sky-700 ring-1 ring-sky-700/10">
              <CalendarDays size={16} aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold tracking-tight text-brand-950 sm:text-lg">
              Delivery Agenda
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Upcoming sessions · Vietnam time
          </p>
        </div>
        <div
          role="group"
          aria-label="Agenda timeframe"
          className="inline-flex shrink-0 rounded-xl bg-slate-100/90 p-1"
        >
          {(["today", "next"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onMode(value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                mode === value
                  ? "bg-white text-brand-950 shadow-sm"
                  : "text-slate-600 hover:text-slate-900",
              )}
            >
              {value === "today" ? "Remaining today" : "Next 7 days"}
            </button>
          ))}
        </div>
      </div>

      <div aria-busy={loading || refreshing} className="pt-3">
        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <AlertCircle size={18} className="shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold">Unable to update the agenda</p>
              <p className="mt-0.5">
                {sessions.length
                  ? "Showing the last retrieved sessions. Try again for the latest schedule."
                  : "Sessions could not be loaded. Please try again."}
              </p>
            </div>
            {onRetry && (
              <button type="button" onClick={onRetry} className={actionStyle}>
                Try again
              </button>
            )}
          </div>
        )}
        {loading ? (
          <div
            role="status"
            aria-label="Loading sessions"
            className="divide-y divide-slate-100"
          >
            {[0, 1, 2].map((key) => (
              <div
                key={key}
                className="flex items-center gap-4 py-4 motion-safe:animate-pulse"
                aria-hidden="true"
              >
                <div className="w-28 shrink-0 space-y-2">
                  <div className="h-3 w-20 rounded bg-slate-200" />
                  <div className="h-3 w-24 rounded bg-slate-100" />
                </div>
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-slate-200" />
                  <div className="h-3 w-1/3 rounded bg-slate-100" />
                </div>
                <div className="h-8 w-[156px] shrink-0 rounded-lg bg-slate-100" />
              </div>
            ))}
          </div>
        ) : sessions.length ? (
          <ul
            aria-label="Upcoming sessions"
            className="divide-y divide-slate-100"
          >
            {sessions.map((session) => (
              <AgendaRow key={session.id} session={session} today={today} />
            ))}
          </ul>
        ) : !error ? (
          <>
            <div className="my-1 flex items-center gap-3 rounded-xl bg-slate-50/80 px-4 py-3.5">
              <Clock
                size={20}
                className="shrink-0 text-sky-600"
                aria-hidden="true"
              />
              <div className="flex-1">
                <h3 className="text-sm font-semibold text-brand-950">
                  {mode === "today"
                    ? "No remaining sessions today"
                    : "No upcoming sessions in the next 7 days"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {mode === "today"
                    ? "Check the next 7 days to plan upcoming delivery."
                    : "Open the timetable to review another week."}
                </p>
              </div>
              {mode === "today" && (
                <button
                  type="button"
                  onClick={() => onMode("next")}
                  className={actionStyle}
                >
                  View next 7 days <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
            {mode === "today" && (nextLoading || nextSession) && (
              <div className="pt-3">
                <p className="text-xs font-medium text-slate-500">
                  Next scheduled session · Within 7 days
                </p>
                {nextLoading ? (
                  <p role="status" className="py-3 text-xs text-slate-500">
                    Checking upcoming sessions…
                  </p>
                ) : (
                  nextSession && (
                    <ul aria-label="Next scheduled session">
                      <AgendaRow session={nextSession} today={today} />
                    </ul>
                  )
                )}
              </div>
            )}
          </>
        ) : null}
      </div>

      <footer className="mt-3 flex items-center justify-between gap-4 border-t border-slate-100 pt-3 text-xs">
        <span className="text-slate-500" role="status">
          {loading
            ? "Loading sessions…"
            : error
              ? "Schedule could not be updated"
              : refreshing
                ? "Updating schedule…"
                : sessions.length === 0
                  ? mode === "today"
                    ? "0 remaining today"
                    : "0 sessions in this window"
                  : `Showing ${sessions.length}${totalCount !== undefined ? ` of ${totalCount}` : ""} sessions in this window`}
        </span>
        <Link
          to={`${coordinatorRoutes.sessions}?week=${today}`}
          className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
        >
          Open timetable <ArrowRight size={13} aria-hidden="true" />
        </Link>
      </footer>
    </section>
  );
}
