/** Business times use Vietnam time regardless of browser/OS timezone.
 * API timestamps remain ISO instants; date-only values must stay calendar dates.
 */
export const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";

export function toVietnamDateTimeInput(value: string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: VIETNAM_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  const ms = date.getUTCMilliseconds();
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${ms ? `.${String(ms).padStart(3, "0")}` : ""}`;
}

/** A datetime-local value is a Vietnam wall time, never the machine's local time. */
export function fromVietnamDateTimeInput(value: string): string | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(
      value,
    );
  if (!match) return null;
  const date = new Date(`${value}+07:00`);
  if (Number.isNaN(date.getTime())) return null;
  // Date can normalize impossible calendar dates. Do not silently accept those.
  const expected = `${value.slice(0, 16)}:${match[6] ?? "00"}`;
  if (toVietnamDateTimeInput(date).slice(0, 19) !== expected) return null;
  return date.toISOString();
}

export function vietnamDate(value: Date = new Date()): string {
  return toVietnamDateTimeInput(value).slice(0, 10);
}

export function vietnamHour(value: Date = new Date()): number {
  return Number(toVietnamDateTimeInput(value).slice(11, 13));
}
