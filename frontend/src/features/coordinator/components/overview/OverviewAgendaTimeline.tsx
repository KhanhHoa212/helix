import { Link } from "react-router-dom";
import {
  CalendarDays,
  Clock,
  Video,
  UserCheck,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { formatDate } from "@/shared/utils/date";
import type { Session } from "@/features/sessions/types";

export function OverviewAgendaTimeline({
  sessions = [],
  totalCount,
  loading = false,
  today,
  mode,
  onMode,
}: {
  sessions?: Session[];
  totalCount?: number;
  loading?: boolean;
  today: string;
  mode: "today" | "next";
  onMode: (mode: "today" | "next") => void;
}) {
  return (
    <section
      aria-label="Delivery agenda"
      className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
    >
      {/* Header with Segmented Filter */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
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
            Live teaching slots, meeting rooms, and assigned mentors (Vietnam
            Time).
          </p>
        </div>

        {/* Toggle Mode */}
        <div
          role="group"
          aria-label="Agenda timeframe"
          className="inline-flex self-start sm:self-auto rounded-xl bg-slate-100/90 p-1"
        >
          <button
            type="button"
            onClick={() => onMode("today")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              mode === "today"
                ? "bg-white text-brand-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Remaining today
          </button>
          <button
            type="button"
            onClick={() => onMode("next")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              mode === "next"
                ? "bg-white text-brand-950 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Next 7 days
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="pt-3.5">
        {loading ? (
          <div className="space-y-3 py-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl bg-slate-50 motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-9 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-600/15">
              <Clock size={24} />
            </span>
            <h3 className="mt-3.5 text-sm font-bold text-slate-800">
              {mode === "today"
                ? "No remaining sessions today"
                : "No upcoming sessions in the next 7 days"}
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              {mode === "today"
                ? "All classes scheduled for today have concluded or no sessions were booked."
                : "Check your academic timetable to inspect or schedule future slots."}
            </p>

            {mode === "today" && (
              <button
                type="button"
                onClick={() => onMode("next")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100"
              >
                <span>Check next 7 days schedule</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessions.map((session) => {
              const isToday = session.sessionDate === today;
              const dateText = isToday
                ? "Today"
                : formatDate(session.sessionDate, "D MMM");

              return (
                <div
                  key={session.id}
                  className="group flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between transition-colors hover:bg-slate-50/70 rounded-xl px-2.5 -mx-2.5"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Time Badge Card */}
                    <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5 text-center text-slate-800 min-w-[72px]">
                      <strong className="text-xs font-bold tabular-nums text-brand-950">
                        {session.startTime.slice(0, 5)}
                      </strong>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {session.endTime.slice(0, 5)}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={coordinatorRoutes.class(session.classId)}
                          className="font-bold text-sm text-brand-950 hover:text-brand-700 hover:underline"
                        >
                          {session.className}
                        </Link>
                        {!isToday && (
                          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {dateText}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="truncate max-w-[220px]">
                          {session.title || "Standard session"}
                        </span>
                        {session.mentorName && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <UserCheck
                                size={12}
                                className="text-emerald-600"
                              />
                              <span className="truncate">
                                {session.mentorName}
                              </span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions & Room Link */}
                  <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                    {session.meetingLink ? (
                      <a
                        href={session.meetingLink}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 shadow-2xs transition hover:bg-sky-100 hover:border-sky-300"
                      >
                        <Video size={13} className="text-sky-600" />
                        <span>Join meeting</span>
                        <ExternalLink size={11} className="text-sky-500" />
                      </a>
                    ) : (
                      <Link
                        to={`${coordinatorRoutes.class(session.classId)}#sessions`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-brand-300 hover:text-brand-900"
                      >
                        <span>Details</span>
                        <ArrowRight size={13} />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="pt-3 flex items-center justify-between text-xs">
              <span className="text-slate-400 text-[11px]">
                Showing {sessions.length}
                {totalCount !== undefined ? ` of ${totalCount}` : ""} sessions
                in this window
              </span>
              <Link
                to={`${coordinatorRoutes.sessions}?week=${today}`}
                className="font-semibold text-brand-700 hover:underline flex items-center gap-1"
              >
                <span>Open full weekly timetable</span>
                <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
