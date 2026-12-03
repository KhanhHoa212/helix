import type { ClassAssistantDraftSlot, DayOfWeekName } from "../types";

/** Monday first, as the school week is shown everywhere else in the product. */
export const WEEK_DAYS: DayOfWeekName[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** "19:00:00" and "19:00" both become "19:00". */
export function hhmm(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "";
}

export interface SlotGroup {
  days: DayOfWeekName[];
  start: string | null;
  end: string | null;
}

/** Days that share the same times are shown together: "Mon, Wed, Fri - 19:00-21:00". */
export function groupSlots(slots: ClassAssistantDraftSlot[]): SlotGroup[] {
  const groups = new Map<string, SlotGroup>();
  const ordered = [...slots].sort(
    (a, b) => WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day),
  );
  for (const slot of ordered) {
    const key = `${hhmm(slot.start)}|${hhmm(slot.end)}`;
    const group = groups.get(key);
    if (group) group.days.push(slot.day);
    else
      groups.set(key, {
        days: [slot.day],
        start: slot.start ? hhmm(slot.start) : null,
        end: slot.end ? hhmm(slot.end) : null,
      });
  }
  return [...groups.values()];
}

/** "HH:mm" to the "HH:mm:ss" the backend expects for a time of day. */
export function withSeconds(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}
