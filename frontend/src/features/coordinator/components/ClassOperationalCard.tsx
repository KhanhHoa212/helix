import { ArrowRight, CalendarClock } from "lucide-react";
import { Link } from "react-router-dom";
import { Section, StatusBadge } from "@/components/ui";
import {
  EnrollmentMeter,
  MentorIdentity,
  ScheduleSummary,
} from "@/features/coordinator/components/ClassDirectoryCells";
import type { CourseClassSummary } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";

interface ClassOperationalCardProps {
  classItem: CourseClassSummary;
  to: string;
}

export default function ClassOperationalCard({
  classItem,
  to,
}: ClassOperationalCardProps) {
  return (
    <Section className="mb-0 h-full">
      <div className="grid h-full gap-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <Link
              className="group inline-flex max-w-full items-center gap-2 text-base font-extrabold text-ink hover:text-brand-700 hover:underline"
              to={to}
            >
              <span className="truncate">{classItem.name}</span>
              <ArrowRight
                className="shrink-0 transition-transform group-hover:translate-x-0.5"
                size={17}
                aria-hidden="true"
              />
            </Link>
            <div className="mt-1 text-xs text-ink-subtle">
              {classItem.startDate || "Start date not set"}
              {classItem.endDate ? ` → ${classItem.endDate}` : ""}
            </div>
          </div>
          <StatusBadge status={classItem.status} />
        </div>

        <div className="grid grid-cols-2 gap-5 max-sm:grid-cols-1">
          <div>
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Mentor
            </div>
            <MentorIdentity name={classItem.mentorName} />
          </div>
          <div>
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Active enrollment
            </div>
            <EnrollmentMeter
              enrolled={classItem.activeEnrollmentsCount}
              capacity={classItem.capacity}
            />
          </div>
          <div className="col-span-2 max-sm:col-span-1">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Weekly schedule
            </div>
            <ScheduleSummary pattern={classItem.schedulePattern} />
          </div>
          <div className="col-span-2 max-sm:col-span-1">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-ink-subtle">
              Sessions
            </div>
            <div className="flex items-start gap-2 text-sm">
              <CalendarClock
                className="mt-0.5 shrink-0 text-brand-600"
                size={16}
                aria-hidden="true"
              />
              <span className="grid gap-1">
                <strong className="text-ink">
                  {classItem.nextSessionDate && classItem.nextSessionStartTime
                    ? `${formatDate(classItem.nextSessionDate, "DD MMM YYYY")} at ${classItem.nextSessionStartTime.slice(0, 5)}`
                    : "No upcoming session"}
                </strong>
                <small className="text-ink-subtle">
                  {classItem.upcomingSessionsCount} upcoming · {classItem.sessionsCount} total
                </small>
              </span>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
