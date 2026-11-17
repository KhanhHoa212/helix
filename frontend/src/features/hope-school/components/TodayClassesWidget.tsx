import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import "dayjs/locale/vi";
import { ArrowRight, CalendarDays, ChevronRight, Video } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { normalizeApiError } from "@/shared/api/apiError";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { formatTimeRange } from "../reportFormat";
import { sessionStatusStyle } from "./report/statusStyles";

/** Rows shown, so the widget lines up with the attention widget beside it. */
const VISIBLE = 5;

/** Calendar-style date chip: weekday on top, day of month below. */
function DateChip({ date, today }: { date: string; today: boolean }) {
  const d = dayjs(date).locale(getLanguage());
  return (
    <span
      className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg text-center leading-none ${
        today ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-800"
      }`}
    >
      <span className="text-[10px] font-semibold uppercase">
        {d.format("ddd")}
      </span>
      <span className="mt-0.5 text-base font-extrabold tabular-nums">
        {d.format("DD")}
      </span>
    </span>
  );
}

/**
 * Today's lessons of classes holding Hope students (or the next ones when nothing is on
 * today). Each row opens the read-only lesson; a room link appears 15 minutes before start.
 */
export default function TodayClassesWidget() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["hope-school", user?.id, "today"],
    queryFn: ({ signal }) => hopeSchoolApi.getToday(signal),
    staleTime: 60 * 1000,
    // Room links open 15 minutes before a lesson; refresh while the dashboard stays open.
    refetchInterval: 5 * 60 * 1000,
  });
  const data = query.data;
  const rows = data?.sessions.slice(0, VISIBLE) ?? [];
  const upcoming = Boolean(data && !data.isToday && rows.length > 0);

  return (
    <section className="flex h-full flex-col rounded-xl border border-line bg-white shadow-sm">
      <div className="border-b border-line px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink">
          <CalendarDays size={18} className="text-brand-700" />
          {upcoming
            ? tr("hopeRep:upcomingHeading")
            : tr("hopeRep:todayHeading")}
        </h2>
        <p className="mt-0.5 text-xs text-ink-muted">
          {upcoming ? tr("hopeRep:todayNoneNext") : tr("hopeRep:todayIntro")}
        </p>
      </div>

      <div className="flex-1 px-2 py-2">
        {query.isPending ? (
          <LoadingState label={tr("hopeRep:todayLoading")} />
        ) : null}
        {query.isError ? (
          <ErrorState
            error={normalizeApiError(query.error)}
            onRetry={() => void query.refetch()}
          />
        ) : null}
        {data && rows.length === 0 ? (
          <p className="m-3 rounded-lg border border-dashed border-line p-4 text-sm text-ink-muted">
            {tr("hopeRep:todayEmpty")}
          </p>
        ) : null}
        {rows.length > 0 ? (
          <ul className="divide-y divide-line-light">
            {rows.map((s) => {
              const style = sessionStatusStyle[s.status];
              return (
                <li key={s.sessionId} className="flex items-center gap-2">
                  <Link
                    to={`/hope-school-rep/classes/${s.classId}/sessions/${s.sessionId}`}
                    className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg h-16 px-3 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    <DateChip date={s.date} today={!upcoming} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="truncate text-sm font-semibold text-ink group-hover:text-brand-700"
                          title={s.className}
                        >
                          {s.className}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${style.tone}`}
                        >
                          {tr(style.key)}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                        <strong className="font-semibold text-ink tabular-nums">
                          {formatTimeRange(s.startTime, s.endTime)}
                        </strong>
                        {" · "}
                        {s.mentorName ?? tr("hopeRep:mentorUnassigned")}
                        {" · "}
                        {tr("hopeRep:classHopeStudents", {
                          count: s.hopeStudents,
                        })}
                      </span>
                    </span>
                    <ChevronRight
                      size={15}
                      className="shrink-0 text-ink-subtle group-hover:text-brand-700"
                    />
                  </Link>
                  {s.meetingLink ? (
                    <a
                      href={s.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={tr("hopeRep:joinRoom")}
                      className="mr-2 inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-800"
                    >
                      <Video size={13} />
                      {tr("hopeRep:joinShort")}
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <div className="border-t border-line px-5 py-3">
        <Link
          to="/hope-school-rep/classes"
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
        >
          {tr("hopeRep:viewAllClasses")}
          <ArrowRight size={13} />
        </Link>
      </div>
    </section>
  );
}
