import { BookOpen, CalendarClock, CalendarDays } from "lucide-react";
import { Link } from "react-router-dom";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import type { ClassRecord } from "@/features/coordinator/types";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";
import { translate } from "@/shared/i18n/config";

interface ClassIdentityProps {
  name: string;
  courseName?: string | null;
  programName?: string | null;
  to?: string;
}

export function ClassIdentity({
  name,
  courseName,
  programName,
  to,
}: ClassIdentityProps) {
  return (
    <div className="flex min-w-52 items-center gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
        <BookOpen size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <strong className="block truncate text-sm font-extrabold text-ink">
          {to ? (
            <AcademicEntityLink
              className="hover:text-brand-700 hover:underline"
              to={to}
            >
              {name}
            </AcademicEntityLink>
          ) : (
            name
          )}
        </strong>
        <small className="mt-0.5 block truncate text-xs text-ink-muted">
          {courseName || "Course not available"}
        </small>
        {programName ? (
          <small className="mt-0.5 block truncate text-[11px] text-ink-subtle">
            {programName}
          </small>
        ) : null}
      </span>
    </div>
  );
}

export function MentorIdentity({ name }: { name?: string | null }) {
  const displayName = name?.trim() || "Not assigned";
  const initials = name
    ? name
        .trim()
        .split(/\s+/)
        .slice(-2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : "—";

  return (
    <div className="flex min-w-40 items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#eaf6f2] text-[11px] font-extrabold text-[#176b5b]">
        {initials}
      </span>
      <span className={name ? "font-semibold text-ink" : "text-ink-muted"}>
        {displayName}
      </span>
    </div>
  );
}

interface EnrollmentMeterProps {
  enrolled?: number | null;
  capacity?: number | null;
}

export function EnrollmentMeter({ enrolled, capacity }: EnrollmentMeterProps) {
  const current = Math.max(0, enrolled || 0);
  const limit = Math.max(0, capacity || 0);
  const percent =
    limit > 0 ? Math.min(100, Math.round((current / limit) * 100)) : 0;

  return (
    <div className="min-w-28" aria-label={`${current} of ${limit} enrolled`}>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
        <strong className="text-ink">{current}</strong>
        <span className="text-ink-subtle">of {limit}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
        <span
          className="block h-full rounded-full bg-brand-600"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

interface ScheduleSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

const dayKeys = {
  Sunday: "academic:days.Sunday",
  Monday: "academic:days.Monday",
  Tuesday: "academic:days.Tuesday",
  Wednesday: "academic:days.Wednesday",
  Thursday: "academic:days.Thursday",
  Friday: "academic:days.Friday",
  Saturday: "academic:days.Saturday",
} as const;

function shortDay(day: string) {
  const key = dayKeys[day as keyof typeof dayKeys];
  return key ? translate(key) : day;
}

function shortTime(value: string) {
  return value.slice(0, 5);
}

function translateLegacyPattern(pattern: string) {
  const days: Record<string, string> = {
    CN: "Sunday",
    T2: "Monday",
    T3: "Tuesday",
    T4: "Wednesday",
    T5: "Thursday",
    T6: "Friday",
    T7: "Saturday",
  };
  return pattern.replace(/\b(CN|T[2-7])\b/g, (day) => shortDay(days[day]));
}

function formatSlots(slots: ScheduleSlot[]) {
  const groups = new Map<string, string[]>();
  slots.forEach((slot) => {
    const time = `${shortTime(slot.startTime)} - ${shortTime(slot.endTime)}`;
    groups.set(time, [...(groups.get(time) || []), shortDay(slot.dayOfWeek)]);
  });
  return [...groups.entries()]
    .map(([time, days]) => `${days.join(", ")} (${time})`)
    .join("; ");
}

export function ScheduleSummary({
  pattern,
  slots,
}: {
  pattern?: string | null;
  slots?: ScheduleSlot[] | null;
}) {
  const { t } = useTranslation();
  const summary = slots?.length
    ? formatSlots(slots)
    : pattern
      ? translateLegacyPattern(pattern)
      : null;
  return (
    <div className="flex min-w-44 items-start gap-2 text-sm">
      <CalendarDays
        className="mt-0.5 shrink-0 text-brand-600"
        size={16}
        aria-hidden="true"
      />
      <span className={summary ? "text-ink" : "text-ink-muted"}>
        {summary || t("academic:fields.notScheduled")}
      </span>
    </div>
  );
}

export function ClassDeliverySummary({
  classItem,
  scheduleTo,
  sessionsTo,
}: {
  classItem: ClassRecord;
  scheduleTo: string;
  sessionsTo: string;
}) {
  const hasSchedule = Boolean(
    classItem.schedulePattern?.trim() || classItem.scheduleSlots?.length,
  );

  return (
    <div className="grid min-w-56 gap-2.5">
      {hasSchedule ? (
        <ScheduleSummary
          pattern={classItem.schedulePattern}
          slots={classItem.scheduleSlots}
        />
      ) : (
        <Link
          className="inline-flex items-center gap-2 text-sm font-semibold text-amber-800 hover:underline"
          to={scheduleTo}
        >
          <CalendarDays size={16} aria-hidden="true" />
          Schedule not set
        </Link>
      )}
      <Link
        className="inline-flex items-start gap-2 text-xs text-ink-muted hover:text-brand-700 hover:underline"
        to={sessionsTo}
      >
        <CalendarClock
          className="mt-px shrink-0 text-brand-600"
          size={14}
          aria-hidden="true"
        />
        <span>
          {classItem.nextSessionDate && classItem.nextSessionStartTime ? (
            <>
              Next {formatDate(classItem.nextSessionDate, "DD MMM YYYY")} ·{" "}
              {formatTimeOnly(classItem.nextSessionStartTime)}
            </>
          ) : classItem.sessionsCount ? (
            `${classItem.upcomingSessionsCount} upcoming · ${classItem.sessionsCount} total`
          ) : (
            "No sessions generated"
          )}
        </span>
      </Link>
    </div>
  );
}
