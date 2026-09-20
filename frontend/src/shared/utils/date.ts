import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import localizedFormat from "dayjs/plugin/localizedFormat";

dayjs.extend(relativeTime);
dayjs.extend(localizedFormat);

export function formatDate(
  date: string | Date | null | undefined,
  format = "DD/MM/YYYY",
): string {
  if (!date) return "";
  return dayjs(date).format(format);
}

export function formatDateTime(
  date: string | Date | null | undefined,
  format = "DD/MM/YYYY HH:mm",
): string {
  if (!date) return "";
  return dayjs(date).format(format);
}

export function formatTime(
  date: string | Date | null | undefined,
  format = "HH:mm",
): string {
  if (!date) return "";
  return dayjs(date).format(format);
}

export function formatTimeOnly(time: string | null | undefined): string {
  if (!time) return "";
  return time.slice(0, 5);
}

export function fromNow(date: string | Date | null | undefined): string {
  if (!date) return "";
  return dayjs(date).fromNow();
}

export function isPast(date: string | Date | null | undefined): boolean {
  if (!date) return false;
  return dayjs(date).isBefore(dayjs());
}

export { dayjs };
