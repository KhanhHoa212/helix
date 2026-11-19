import dayjs from "dayjs";
import "dayjs/locale/vi";
import { getLanguage } from "@/shared/i18n/config";
import type { ReportScheduleSlot } from "./types";

const DAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

/** "18:00:00" → "18:00". */
export function formatTime(value: string): string {
  return value.slice(0, 5);
}

export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)}–${formatTime(end)}`;
}

/** Weekly slots as "T2 18:00–19:30 · T4 18:00–19:30"; null when the class has none. */
export function formatSchedule(slots: ReportScheduleSlot[]): string | null {
  if (slots.length === 0) return null;
  const language = getLanguage();
  return slots
    .map((slot) => {
      const index = DAY_INDEX[slot.dayOfWeek];
      const day =
        index === undefined
          ? slot.dayOfWeek
          : dayjs().locale(language).day(index).format("ddd");
      return `${day} ${formatTimeRange(slot.startTime, slot.endTime)}`;
    })
    .join(" · ");
}
