// Pure helpers for the Admin schedule form. Vietnam time is UTC+07:00 fixed,
// applied as an explicit offset, never through the browser's time zone.
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const VIETNAM_OFFSET_MS = 7 * HOUR_MS;

export type ScheduleStatus = "none" | "upcoming" | "running" | "ended";

export type QuickStartKey = "in30" | "tonight22" | "tomorrow06";

const iso = (ms: number): string => new Date(ms).toISOString();

// UTC instant of 00:00 Vietnam time on the day containing `nowMs`.
const vietnamDayStart = (nowMs: number): number =>
  Math.floor((nowMs + VIETNAM_OFFSET_MS) / DAY_MS) * DAY_MS - VIETNAM_OFFSET_MS;

export function scheduleStatus(
  s: { startsAt: string | null; endsAt: string | null },
  nowMs: number,
): ScheduleStatus {
  if (!s.startsAt || !s.endsAt) return "none";
  const start = Date.parse(s.startsAt);
  const end = Date.parse(s.endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return "none";
  if (nowMs < start) return "upcoming";
  if (nowMs < end) return "running";
  return "ended";
}

export function defaultWindow(nowMs: number): {
  startIso: string;
  endIso: string;
} {
  let start = vietnamDayStart(nowMs) + 22 * HOUR_MS;
  if (start - nowMs < 30 * MINUTE_MS) start += DAY_MS;
  return { startIso: iso(start), endIso: iso(start + HOUR_MS) };
}

export function quickStarts(
  nowMs: number,
): Array<{ key: QuickStartKey; iso: string; disabled: boolean }> {
  const step = 5 * MINUTE_MS;
  const dayStart = vietnamDayStart(nowMs);
  const tonight = dayStart + 22 * HOUR_MS;
  return [
    {
      key: "in30",
      iso: iso(Math.ceil((nowMs + 30 * MINUTE_MS) / step) * step),
      disabled: false,
    },
    { key: "tonight22", iso: iso(tonight), disabled: tonight <= nowMs },
    {
      key: "tomorrow06",
      iso: iso(dayStart + DAY_MS + 6 * HOUR_MS),
      disabled: false,
    },
  ];
}

export function addMinutes(isoValue: string, minutes: number): string {
  return iso(Date.parse(isoValue) + minutes * MINUTE_MS);
}

/** Moves the end by the same amount as the start, keeping the duration. */
export function shiftEnd(
  prevStartIso: string,
  nextStartIso: string,
  endIso: string,
): string {
  return iso(
    Date.parse(endIso) + (Date.parse(nextStartIso) - Date.parse(prevStartIso)),
  );
}
