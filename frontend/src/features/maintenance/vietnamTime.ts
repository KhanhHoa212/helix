// Vietnam time is UTC+07:00 all year. Conversions use explicit offset
// arithmetic, never the browser's time zone.
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

const pad = (value: number): string => String(value).padStart(2, "0");

// A Date whose UTC fields hold the Vietnam wall-clock time.
const toVietnamWall = (iso: string): Date =>
  new Date(new Date(iso).getTime() + VIETNAM_OFFSET_MS);

export function fromVietnamInput(date: string, time: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return new Date(
    Date.UTC(year, month - 1, day, hour, minute) - VIETNAM_OFFSET_MS,
  ).toISOString();
}

export function toVietnamInput(iso: string): { date: string; time: string } {
  const wall = toVietnamWall(iso);
  return {
    date: `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}`,
    time: `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`,
  };
}

export function formatVietnamTime(iso: string): string {
  return toVietnamInput(iso).time;
}

export interface VietnamWindowParts {
  sameDay: boolean;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  startWeekday: number;
  endWeekday: number;
}

export function vietnamWindowParts(
  startIso: string,
  endIso: string,
): VietnamWindowParts {
  const start = toVietnamWall(startIso);
  const end = toVietnamWall(endIso);
  const dateOf = (wall: Date): string =>
    `${pad(wall.getUTCDate())}/${pad(wall.getUTCMonth() + 1)}`;
  const startDate = dateOf(start);
  const endDate = dateOf(end);
  return {
    sameDay:
      start.getUTCFullYear() === end.getUTCFullYear() && startDate === endDate,
    startTime: formatVietnamTime(startIso),
    endTime: formatVietnamTime(endIso),
    startDate,
    endDate,
    startWeekday: start.getUTCDay(),
    endWeekday: end.getUTCDay(),
  };
}
