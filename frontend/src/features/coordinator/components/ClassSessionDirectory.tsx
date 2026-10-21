import {
  CalendarClock,
  ExternalLink,
  Pencil,
  Video,
  XCircle,
} from "lucide-react";
import { EmptyState, StatusBadge } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import type { Session } from "@/features/sessions/types";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

interface ClassSessionDirectoryProps {
  sessions: Session[];
  onEdit: (session: Session) => void;
  onCancel: (session: Session) => void;
}

export default function ClassSessionDirectory({
  sessions,
  onEdit,
  onCancel,
}: ClassSessionDirectoryProps) {
  if (!sessions.length) {
    return (
      <EmptyState
        title="No sessions found"
        description="No sessions match the selected status for this class."
      />
    );
  }

  return (
    <div
      className="divide-y divide-line"
      role="list"
      aria-label="Class sessions"
    >
      {sessions.map((session) => {
        const upcoming = session.status === "Upcoming";
        return (
          <article
            className={`grid gap-4 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(180px,1fr)_minmax(150px,0.75fr)_minmax(170px,0.8fr)_auto] md:items-center ${
              session.status === "Cancelled" ? "opacity-70" : ""
            }`}
            key={session.id}
            role="listitem"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
                <CalendarClock size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <strong className="block text-sm text-ink">
                  {formatDate(session.sessionDate, "ddd, DD MMM YYYY")}
                </strong>
                <span className="mt-1 block text-xs text-ink-muted">
                  {formatTimeOnly(session.startTime)}–
                  {formatTimeOnly(session.endTime)}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-3 md:block">
              <span className="text-xs font-semibold text-ink-subtle md:mb-1 md:block">
                Status
              </span>
              <StatusBadge status={session.status} />
            </div>

            <div className="min-w-0">
              <span className="text-xs font-semibold text-ink-subtle">
                Meeting
              </span>
              {session.meetingLink ? (
                <a
                  className="mt-1 flex min-w-0 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
                  href={session.meetingLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Video size={15} aria-hidden="true" />
                  <span>Online room</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ) : (
                <span className="mt-1 block text-sm text-ink-muted">
                  Not attached
                </span>
              )}
            </div>

            <div className="justify-self-end max-md:justify-self-start">
              {upcoming ? (
                <ActionMenu
                  label={`Actions for session on ${session.sessionDate}`}
                  items={[
                    {
                      label: "Reschedule session",
                      icon: Pencil,
                      onSelect: () => onEdit(session),
                    },
                    {
                      label: "Cancel session",
                      icon: XCircle,
                      tone: "danger",
                      onSelect: () => onCancel(session),
                    },
                  ]}
                />
              ) : (
                <span className="text-xs text-ink-subtle">History only</span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
