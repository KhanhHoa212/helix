import { ArrowRight, CalendarClock } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/ui";
import {
  EnrollmentMeter,
  MentorIdentity,
  ScheduleSummary,
} from "@/features/coordinator/components/ClassDirectoryCells";
import type {
  ClassRecord,
  CourseClassSummary,
} from "@/features/coordinator/types";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

interface ClassOperationalCardProps {
  classItem: CourseClassSummary | ClassRecord;
  to: string;
  mentorTo?: string;
  scheduleTo?: string;
}

export default function ClassOperationalCard({
  classItem,
  to,
  mentorTo,
  scheduleTo,
}: ClassOperationalCardProps) {
  const scheduleSlots =
    "scheduleSlots" in classItem ? classItem.scheduleSlots : undefined;
  const hasSchedule = Boolean(
    classItem.schedulePattern?.trim() || scheduleSlots?.length,
  );

  return (
    <article className="grid gap-5 py-5 first:pt-0 last:pb-0 lg:grid-cols-[minmax(180px,1.15fr)_minmax(150px,0.9fr)_minmax(130px,0.8fr)_minmax(220px,1.35fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="group inline-flex min-w-0 items-center gap-2 text-base font-extrabold text-ink hover:text-brand-700 hover:underline"
            to={to}
          >
            <span className="truncate">{classItem.name}</span>
            <ArrowRight
              className="shrink-0 transition-transform group-hover:translate-x-0.5"
              size={16}
              aria-hidden="true"
            />
          </Link>
          <StatusBadge status={classItem.status} />
        </div>
        <div className="mt-2 text-xs text-ink-subtle">
          {"courseName" in classItem ? (
            <span className="mb-1 block font-semibold text-ink-muted">
              {classItem.courseName} · {classItem.programName}
            </span>
          ) : null}
          {classItem.startDate
            ? formatDate(classItem.startDate, "DD MMM YYYY")
            : "Start date not set"}
          {classItem.endDate
            ? ` – ${formatDate(classItem.endDate, "DD MMM YYYY")}`
            : ""}
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold text-ink-subtle">Mentor</div>
        <MentorIdentity name={classItem.mentorName} />
        {!classItem.mentorId && mentorTo ? (
          <Link
            className="mt-2 inline-flex text-xs font-bold text-amber-800 hover:underline"
            to={mentorTo}
          >
            Assign mentor
          </Link>
        ) : null}
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold text-ink-subtle">
          Active enrollment
        </div>
        <EnrollmentMeter
          enrolled={classItem.activeEnrollmentsCount}
          capacity={classItem.capacity}
        />
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold text-ink-subtle">
          Schedule & sessions
        </div>
        <ScheduleSummary
          pattern={classItem.schedulePattern}
          slots={scheduleSlots}
        />
        {!hasSchedule && scheduleTo ? (
          <Link
            className="mt-2 inline-flex text-xs font-bold text-amber-800 hover:underline"
            to={scheduleTo}
          >
            Configure schedule
          </Link>
        ) : null}
        <div className="mt-3 flex items-start gap-2 text-sm">
          <CalendarClock
            className="mt-0.5 shrink-0 text-brand-600"
            size={16}
            aria-hidden="true"
          />
          <span className="grid gap-0.5">
            <strong className="text-ink">
              {classItem.nextSessionDate && classItem.nextSessionStartTime
                ? `${formatDate(classItem.nextSessionDate, "DD MMM YYYY")} · ${formatTimeOnly(classItem.nextSessionStartTime)}`
                : "No upcoming session"}
            </strong>
            <small className="text-ink-subtle">
              {classItem.upcomingSessionsCount} upcoming ·{" "}
              {classItem.sessionsCount} total
            </small>
          </span>
        </div>
      </div>
    </article>
  );
}
