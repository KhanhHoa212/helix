import type { TFunction } from "i18next";
import { formatRelative } from "./noticeState";
import { vietnamWindowParts, type VietnamWindowParts } from "./vietnamTime";

const WEEKDAY_KEYS = [
  "maintenanceWindow.weekdays.0",
  "maintenanceWindow.weekdays.1",
  "maintenanceWindow.weekdays.2",
  "maintenanceWindow.weekdays.3",
  "maintenanceWindow.weekdays.4",
  "maintenanceWindow.weekdays.5",
  "maintenanceWindow.weekdays.6",
] as const;

/** One moment with its date, e.g. "21:01 on Tuesday 15/12"; `t` must resolve `common`. */
export function formatMaintenanceMoment(
  t: TFunction<"common">,
  iso: string,
): string {
  const parts = vietnamWindowParts(iso, iso);
  return t("maintenanceWindow.moment", {
    time: parts.startTime,
    date: parts.startDate,
    weekday: t(WEEKDAY_KEYS[parts.startWeekday]),
  });
}

/** The window as a compact range, e.g. "22:00 - 23:00, Sunday 20/12"; `t` resolves `common`. */
export function formatMaintenanceRange(
  t: TFunction<"common">,
  parts: VietnamWindowParts,
): string {
  const values = {
    startTime: parts.startTime,
    endTime: parts.endTime,
    startDate: parts.startDate,
    endDate: parts.endDate,
    startWeekday: t(WEEKDAY_KEYS[parts.startWeekday]),
    endWeekday: t(WEEKDAY_KEYS[parts.endWeekday]),
  };
  return t(
    parts.sameDay
      ? "maintenanceNotice.rangeSameDay"
      : "maintenanceNotice.rangeMultiDay",
    values,
  );
}

/** Weekday and date of one moment, e.g. "Sunday, 13/12"; `t` resolves `common`. */
export function formatMaintenanceDay(
  t: TFunction<"common">,
  iso: string,
): string {
  const parts = vietnamWindowParts(iso, iso);
  const weekday = t(WEEKDAY_KEYS[parts.startWeekday]);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${parts.startDate}`;
}

/** Time left as text ("1 h 21 min"); `t` resolves `common`. */
export function formatRelativeText(
  t: TFunction<"common">,
  ms: number,
): string {
  const { hours, minutes } = formatRelative(ms);
  if (hours > 0 && minutes === 0) {
    return t("maintenanceNotice.relHoursOnly", { h: hours });
  }
  if (hours > 0) return t("maintenanceNotice.relHours", { h: hours, m: minutes });
  if (minutes > 0) return t("maintenanceNotice.relMinutes", { m: minutes });
  return t("maintenanceNotice.relUnderMinute");
}
