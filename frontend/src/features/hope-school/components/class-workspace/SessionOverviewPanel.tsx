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
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface-muted p-3">
      <span className="shrink-0 text-brand-700" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-ink-muted">{label}</dt>
        <dd className="mt-1 break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
          {children}
        </dd>
      </div>
    </div>
  );
}

/**
 * Lesson overview, read-only, laid out like the mentor's "Lesson details": when, who teaches,
 * the online room (link shown only from 15 minutes before the start, BR-18), the recording
 * and the mentor's teaching notes.
 */
export default function SessionOverviewPanel({
  session,
}: {
  session: HopeSessionDetail;
}) {
  const ended =
    session.status === "Completed" || session.status === "Cancelled";

  return (
    <section className="min-w-0 space-y-5">
      <div className="border-b border-line pb-4">
        <h3 className="text-base font-semibold text-ink">
          {tr("hopeRep:sessionInfo")}
        </h3>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <Fact
          icon={<CalendarDays className="size-4" />}
          label={tr("hopeRep:sessionDate")}
        >
          {formatDate(session.date)}
        </Fact>
        <Fact
          icon={<Clock className="size-4" />}
          label={tr("hopeRep:sessionTime")}
        >
          {formatTimeRange(session.startTime, session.endTime)}
        </Fact>
        <Fact
          icon={<UserRound className="size-4" />}
          label={tr("hopeRep:classMentor")}
        >
          {session.mentorName ?? tr("hopeRep:mentorUnassigned")}
        </Fact>
      </dl>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
              <Video className="size-4 shrink-0 text-brand-700" aria-hidden />
              {tr("hopeRep:onlineRoom")}
            </h4>
            {session.meetingLink ? (
              <a
                href={session.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                {tr("hopeRep:joinRoom")}
              </a>
            ) : null}
          </div>
          {!session.meetingLink ? (
            <p className="mt-2 break-words text-sm leading-5 text-ink-muted">
              {!session.hasMeetingLink
                ? tr("hopeRep:noRoomLink")
                : ended
                  ? tr("hopeRep:roomClosed")
                  : tr("hopeRep:roomOpensSoon")}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
              <PlayCircle
                className="size-4 shrink-0 text-brand-700"
                aria-hidden
              />
              {tr("hopeRep:recording")}
            </h4>
            {session.recordingLink ? (
              <a
                href={session.recordingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-dark px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
              >
                <ExternalLink className="size-3.5" aria-hidden />
                {tr("hopeRep:watchRecording")}
              </a>
            ) : null}
          </div>
          {!session.recordingLink ? (
            <p className="mt-2 text-sm leading-5 text-ink-muted">
              {tr("hopeRep:noRecording")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-line p-4">
        <h4 className="flex items-center gap-2 text-sm font-medium text-ink">
          <NotebookText
            className="size-4 shrink-0 text-brand-700"
            aria-hidden
          />
          {tr("hopeRep:teachingNotes")}
        </h4>
        {session.notes ? (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
            {session.notes}
          </p>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">
            {tr("hopeRep:noTeachingNotes")}
          </p>
        )}
      </div>
    </section>
  );
}
