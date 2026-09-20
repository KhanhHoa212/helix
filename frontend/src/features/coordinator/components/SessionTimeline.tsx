import { Check, Clock3, ExternalLink, X } from "lucide-react";
import { EmptyState, StatusBadge } from "@/components/ui";
import type { Session } from "@/features/sessions/types";
import { formatDate } from "@/shared/utils/date";

const markerClasses = {
  Done: "border-emerald-600 bg-emerald-600 text-white",
  Upcoming: "border-amber-500 bg-amber-50 text-amber-700",
  Cancelled: "border-slate-400 bg-slate-100 text-slate-500",
} as const;

function Marker({ status }: { status: Session["status"] }) {
  const Icon = status === "Done" ? Check : status === "Cancelled" ? X : Clock3;
  return (
    <span
      className={`relative z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 ${markerClasses[status]}`}
    >
      <Icon size={14} aria-hidden="true" />
    </span>
  );
}

export default function SessionTimeline({ sessions }: { sessions: Session[] }) {
  if (!sessions.length) {
    return (
      <EmptyState
        title="No sessions generated"
        description="Configure the recurring schedule before generating sessions."
      />
    );
  }

  const ordered = [...sessions].sort((left, right) =>
    `${left.sessionDate}T${left.startTime}`.localeCompare(
      `${right.sessionDate}T${right.startTime}`,
    ),
  );

  return (
    <ol className="relative m-0 grid gap-0 p-0" aria-label="Session timeline">
      {ordered.map((session, index) => (
        <li
          className="relative grid list-none grid-cols-[32px_minmax(0,1fr)] gap-4 pb-5 last:pb-0"
          key={session.id}
        >
          {index < ordered.length - 1 ? (
            <span
              className="absolute bottom-0 left-[15px] top-8 w-px bg-line"
              aria-hidden="true"
            />
          ) : null}
          <Marker status={session.status} />
          <article className="min-w-0 rounded-md border border-line bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="m-0 text-sm font-extrabold text-ink">
                  {formatDate(session.sessionDate, "DD MMM YYYY")}
                </h3>
                <p className="mb-0 mt-1 text-xs text-ink-muted">
                  {session.startTime.slice(0, 5)}–{session.endTime.slice(0, 5)} · {session.mentorName}
                </p>
              </div>
              <StatusBadge status={session.status} />
            </div>
            {session.notes ? (
              <p className="mb-0 mt-3 text-xs leading-relaxed text-ink-muted">
                {session.notes}
              </p>
            ) : null}
            {session.meetingLink ? (
              <a
                className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
                href={session.meetingLink}
                target="_blank"
                rel="noreferrer"
              >
                Open meeting link <ExternalLink size={13} aria-hidden="true" />
              </a>
            ) : null}
          </article>
        </li>
      ))}
    </ol>
  );
}
