import { useTranslation } from "@/shared/i18n";
import { CalendarDays, Clock3 } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import type { ClassSessionSummary } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";

interface UpcomingSessionsProps {
  sessions?: ClassSessionSummary[] | null;
  limit?: number;
}

export default function UpcomingSessions({
  sessions = [],
  limit = 3,
}: UpcomingSessionsProps) {
  const { t } = useTranslation();
  const upcoming = (sessions ?? [])
    .filter((session) => session.status === "Upcoming")
    .sort((left, right) =>
      `${left.sessionDate}T${left.startTime}`.localeCompare(
        `${right.sessionDate}T${right.startTime}`,
      ),
    )
    .slice(0, limit);

  if (!upcoming.length) {
    return (
      <div className="grid min-h-[180px] place-items-center rounded-sm border border-dashed border-line bg-surface-muted p-6 text-center">
        <div>
          <CalendarDays
            className="mx-auto text-brand-600"
            size={25}
            aria-hidden="true"
          />
          <h3 className="mb-1 mt-3 text-sm">
            {t("academic:classUpcoming.none")}
          </h3>
          <p className="m-0 max-w-sm text-xs leading-relaxed text-ink-muted">
            {t("academic:classUpcoming.hint")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ol
      className="m-0 divide-y divide-line p-0"
      aria-label={t("academic:classUpcoming.title")}
    >
      {upcoming.map((session) => (
        <li
          className="flex list-none items-center justify-between gap-4 py-3 first:pt-0 last:pb-0 max-sm:items-start"
          key={session.id}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-50 font-extrabold text-brand-800">
              {session.sessionDate.slice(-2)}
            </span>
            <span className="grid min-w-0 gap-1">
              <strong className="text-sm text-ink">
                {formatDate(session.sessionDate, "DD MMM YYYY")}
              </strong>
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <Clock3 size={13} aria-hidden="true" />
                {session.startTime.slice(0, 5)}–{session.endTime.slice(0, 5)}
              </span>
            </span>
          </div>
          <StatusBadge status={session.status} />
        </li>
      ))}
    </ol>
  );
}
