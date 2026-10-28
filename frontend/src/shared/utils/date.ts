import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import localizedFormat from "dayjs/plugin/localizedFormat";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { VIETNAM_TIME_ZONE } from "./vietnamTime";
import "dayjs/locale/vi";
import { getLanguage } from "@/shared/i18n/config";

dayjs.extend(relativeTime);
dayjs.extend(localizedFormat);
dayjs.extend(utc);
dayjs.extend(timezone);

function displayDate(value: string | Date) {
  const dateOnly =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = dateOnly ? dayjs.utc(value) : dayjs(value);
  if (!parsed.isValid()) return null;
  // Calendar dates have no timezone; only instants are converted to Vietnam time.
  return dateOnly ? parsed : parsed.tz(VIETNAM_TIME_ZONE);
}

export function formatDate(
  date: string | Date | null | undefined,
  format = "DD/MM/YYYY",
): string {
  if (!date) return "";
  return displayDate(date)?.locale(getLanguage()).format(format) ?? "";
}

export function formatDateTime(
  date: string | Date | null | undefined,
  format = "DD/MM/YYYY HH:mm",
): string {
  if (!date) return "";
  return displayDate(date)?.locale(getLanguage()).format(format) ?? "";
}

export function formatTime(
  date: string | Date | null | undefined,
  format = "HH:mm",
): string {
  if (!date) return "";
  return displayDate(date)?.locale(getLanguage()).format(format) ?? "";
}

export function formatTimeOnly(time: string | null | undefined): string {
  if (!time) return "";
  return time.slice(0, 5);
}

export function fromNow(date: string | Date | null | undefined): string {
  if (!date) return "";
  return dayjs(date).locale(getLanguage()).fromNow();
}

export function isPast(date: string | Date | null | undefined): boolean {
  if (!date) return false;
  return dayjs(
    typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? `${date}T00:00:00+07:00`
      : date,
  ).isBefore(dayjs());
}

export { dayjs };
