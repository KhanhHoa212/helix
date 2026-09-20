import dayjs from "dayjs";

export function formatDate(
  date: string | Date | null | undefined,
  format = "DD/MM/YYYY",
): string {
  return date ? dayjs(date).format(format) : "";
}
