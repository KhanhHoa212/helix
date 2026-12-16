import type { UpcomingMaintenance } from "./types";

export type NoticeState = "hidden" | "dismissible" | "pinned";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const SHOW_BEFORE_MS = 48 * HOUR_MS;
const PIN_BEFORE_MS = 30 * MINUTE_MS;

export function noticeKey(s: UpcomingMaintenance): string {
  return `${s.startsAt}|${s.endsAt}`;
}

export function noticeState(
  s: UpcomingMaintenance | null,
  nowMs: number,
  dismissedKey: string | null,
): NoticeState {
  if (!s) return "hidden";
  const start = Date.parse(s.startsAt);
  const end = Date.parse(s.endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return "hidden";
  if (nowMs >= end || nowMs < start - SHOW_BEFORE_MS) return "hidden";
  if (nowMs >= start - PIN_BEFORE_MS) return "pinned";
  return dismissedKey === noticeKey(s) ? "hidden" : "dismissible";
}

/** Whole hours and minutes left in `ms`, minutes rounded up (59 s -> 1 min). */
export function formatRelative(ms: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.ceil(ms / MINUTE_MS));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}
