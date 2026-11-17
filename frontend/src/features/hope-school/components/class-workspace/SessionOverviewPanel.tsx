import type { ReactNode } from "react";
import {
  CalendarDays,
  Clock,
  ExternalLink,
  NotebookText,
  PlayCircle,
  UserRound,
  Video,
} from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate } from "@/shared/utils/date";
import { formatTimeRange } from "../../reportFormat";
import type { HopeSessionDetail } from "../../types";

function Fact({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-line-light p-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-ink-subtle">{label}</p>
        <div className="text-sm font-semibold text-ink">{children}</div>
      </div>
    </div>
  );
}

/**
 * Lesson overview, read-only: when, who teaches, the online room (link shown only from
 * 15 minutes before the start, BR-18), the recording and the mentor's teaching notes.
 */
export default function SessionOverviewPanel({
  session,
}: {
  session: HopeSessionDetail;
}) {
  const ended =
    session.status === "Completed" || session.status === "Cancelled";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Fact
          icon={<CalendarDays size={16} />}
          label={tr("hopeRep:sessionDate")}
        >
          {formatDate(session.date)}
        </Fact>
        <Fact icon={<Clock size={16} />} label={tr("hopeRep:sessionTime")}>
          {formatTimeRange(session.startTime, session.endTime)}
        </Fact>
        <Fact icon={<UserRound size={16} />} label={tr("hopeRep:classMentor")}>
          <span className="block truncate">
            {session.mentorName ?? tr("hopeRep:mentorUnassigned")}
          </span>
        </Fact>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-line p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Video size={16} className="text-brand-700" />
            {tr("hopeRep:onlineRoom")}
          </h3>
          {session.meetingLink ? (
            <a
              href={session.meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-800"
            >
              <ExternalLink size={14} />
              {tr("hopeRep:joinRoom")}
            </a>
          ) : (
            <p className="mt-2 text-xs text-ink-muted">
              {!session.hasMeetingLink
                ? tr("hopeRep:noRoomLink")
                : ended
                  ? tr("hopeRep:roomClosed")
                  : tr("hopeRep:roomOpensSoon")}
            </p>
          )}
        </section>
        <section className="rounded-xl border border-line p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <PlayCircle size={16} className="text-brand-700" />
            {tr("hopeRep:recording")}
          </h3>
          {session.recordingLink ? (
            <a
              href={session.recordingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700"
            >
              <ExternalLink size={14} />
              {tr("hopeRep:watchRecording")}
            </a>
          ) : (
            <p className="mt-2 text-xs text-ink-muted">
              {tr("hopeRep:noRecording")}
            </p>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-line p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <NotebookText size={16} className="text-brand-700" />
          {tr("hopeRep:teachingNotes")}
        </h3>
        {session.notes ? (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
            {session.notes}
          </p>
        ) : (
          <p className="mt-2 text-xs text-ink-muted">
            {tr("hopeRep:noTeachingNotes")}
          </p>
        )}
      </section>
    </div>
  );
}
