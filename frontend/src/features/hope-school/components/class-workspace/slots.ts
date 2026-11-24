import { getLocale } from "@/shared/i18n";
import type { HopeSessionSlot } from "../../types";

export type SlotPhase = "cancelled" | "ended" | "live" | "upcoming";

/** A lesson still marked Scheduled after its Vietnam end time has passed counts as ended. */
export function slotPhase(
  slot: Pick<HopeSessionSlot, "status" | "date" | "endTime">,
  now: number,
): SlotPhase {
  if (slot.status === "Cancelled") return "cancelled";
  if (slot.status === "Completed") return "ended";
  if (slot.status === "InProgress") return "live";
  const end = Date.parse(
    `${slot.date}T${slot.endTime.slice(0, 8).padEnd(8, ":00")}+07:00`,
  );
  return Number.isFinite(end) && end <= now ? "ended" : "upcoming";
}

/** The lesson to open first: the current or next one, else the last one taught. */
export function initialSlot(
  slots: HopeSessionSlot[],
  now: number,
): HopeSessionSlot | undefined {
  const active = slots.filter((s) => s.status !== "Cancelled");
  return (
    active.find((s) => {
      const phase = slotPhase(s, now);
      return phase === "live" || phase === "upcoming";
    }) ??
    active[active.length - 1] ??
    slots[0]
  );
}

function utcDate(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

/** "24 Nov" in the interface language. */
export function formatSlotDay(date: string): string {
  const parsed = utcDate(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(getLocale(), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
}

/** Month name for the rail headings (CSS uppercases it). */
export function formatSlotMonth(date: string): string {
  return utcDate(date).toLocaleDateString(getLocale(), {
    month: "long",
    timeZone: "UTC",
  });
}

/** "Tuesday 24 November" in the interface language. */
export function formatLongDate(date: string): string {
  return utcDate(date).toLocaleDateString(getLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

/** Month abbreviation for the date tile: "T11" in Vietnamese, "NOV" in English. */
export function formatMonthTile(date: string, language: string): string {
  if (language === "vi") return `T${Number(date.slice(5, 7))}`;
  return utcDate(date)
    .toLocaleDateString(getLocale(), { month: "short", timeZone: "UTC" })
    .toUpperCase();
}
