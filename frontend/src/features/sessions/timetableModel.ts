import type { Session } from "@/features/sessions/types";
import type { TimetableSlot } from "@/features/sessions/api/timetableApi";

export function slotTime(value: string) {
  return /^\d{2}:\d{2}(?::00(?:\.0+)?)?$/.test(value)
    ? value.slice(0, 5)
    : value;
}

export function matchesSlot(
  slot: Pick<TimetableSlot, "startTime" | "endTime">,
  start: string,
  end: string,
) {
  return (
    slotTime(slot.startTime) === slotTime(start) &&
    slotTime(slot.endTime) === slotTime(end)
  );
}

export interface TimetableRow extends TimetableSlot {
  key: string;
  label: string;
}

export function hasOnlineMeeting(link: string | null | undefined): boolean {
  if (!link?.trim()) return false;
  try {
    const url = new URL(link.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isOnlineSession(
  session: Pick<Session, "meetingLink" | "hasMeetingLink">,
): boolean {
  return (
    Boolean(session.hasMeetingLink) || hasOnlineMeeting(session.meetingLink)
  );
}

export function buildTimetableRows(
  slots: TimetableSlot[],
  sessions: Session[],
): TimetableRow[] {
  const rows = new Map<string, TimetableRow>();
  const periods = slots.length
    ? slots
    : sessions.filter((session) => session.status !== "Cancelled");
  periods.forEach((period) => {
    const key = slotTime(period.startTime);
    const end = slotTime(period.endTime);
    const previous = rows.get(key);
    if (!previous || previous.endTime < end)
      rows.set(key, {
        key,
        number: 0,
        label: "",
        startTime: key,
        endTime: end,
      });
  });
  return [...rows.values()]
    .sort((left, right) => left.startTime.localeCompare(right.startTime))
    .map((row, index) => ({
      ...row,
      number: index + 1,
      label: "Slot " + (index + 1),
    }));
}

export function findSessionTimetableRow(
  session: Pick<Session, "startTime">,
  rows: TimetableRow[],
): TimetableRow | undefined {
  const start = slotTime(session.startTime);
  return (
    rows.find((row) => row.startTime === start) ??
    rows.filter((row) => row.startTime <= start && row.endTime > start).at(-1)
  );
}
