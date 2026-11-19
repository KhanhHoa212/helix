import { useTranslation } from "@/shared/i18n";
import { translate } from "@/shared/i18n/config";
import { CalendarDays } from "lucide-react";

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
