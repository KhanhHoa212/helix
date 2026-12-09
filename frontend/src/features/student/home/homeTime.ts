import { useEffect, useState } from "react";
import type { Session } from "@/features/sessions/types";
import type { Assignment } from "@/features/assignments/types";
import { getLanguage } from "@/shared/i18n/config";
import { VIETNAM_TIME_ZONE } from "@/shared/utils/vietnamTime";

/** Students may join from 15 minutes before the start (BR-18). */
export const JOIN_LEAD_MS = 15 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function vnDateKey(instant: number | Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

export function vnTime(instant: number | string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: VIETNAM_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

export function vnHour(instant: number) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: VIETNAM_TIME_ZONE,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(instant),
  );
}

export function sessionInstant(session: Session, which: "start" | "end") {
  const time = which === "start" ? session.startTime : session.endTime;
  return Date.parse(`${session.sessionDate}T${time.slice(0, 5)}:00+07:00`);
}

/** Calendar date (YYYY-MM-DD) shifted by whole days, independent of the browser zone. */
export function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(fromKey: string, toKey: string) {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) /
      DAY_MS,
  );
}

export function shortDayMonth(dateKey: string) {
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

export function shortMonthLabel(dateKey: string) {
  const monthNum = Number(dateKey.slice(5, 7));
  if (getLanguage().startsWith("vi")) {
    return `Th ${monthNum}`;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T00:00:00Z`));
}

export interface RelativeDayLabels {
  today: string;
  tomorrow: string;
  yesterday: string;
}

/** Concise student-friendly date: "Today" / "Tomorrow" / "Yesterday" or "DD/MM/YYYY" (or "DD/MM"). */
export function compactDate(
  dateKey: string,
  now: number,
  labels: RelativeDayLabels,
  includeYear = true,
) {
  const todayKey = vnDateKey(now);
  const diff = daysBetween(todayKey, dateKey);
  if (diff === 0) return labels.today;
  if (diff === 1) return labels.tomorrow;
  if (diff === -1) return labels.yesterday;
  if (!includeYear) return shortDayMonth(dateKey);
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}/${dateKey.slice(0, 4)}`;
}

/** Concise date + 24h time for deadlines and submissions in Vietnam timezone. */
export function compactDateTime(
  iso: string | null | undefined,
  now: number,
  labels: RelativeDayLabels,
) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const dateKey = vnDateKey(ms);
  const day = compactDate(dateKey, now, labels, true);
  return `${day} · ${vnTime(ms)}`;
}

export function weekdayLabel(dateKey: string, style: "short" | "long") {
  return new Intl.DateTimeFormat(getLanguage(), {
    weekday: style,
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T00:00:00Z`));
}

/** Re-render periodically so countdowns and the join button stay correct. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function isSubmitted(assignment: Assignment) {
  return Boolean(
    assignment.currentSubmission &&
      assignment.currentSubmission.status !== "NotSubmitted",
  );
}

export function isOpenTask(assignment: Assignment) {
  return (
    !isSubmitted(assignment) &&
    (assignment.status === "Published" || assignment.status === "PastDue") &&
    (!(assignment.isPastDue || assignment.status === "PastDue") ||
      assignment.allowLateSubmission)
  );
}

/** Score as a percentage once the mentor has returned the result. */
export function returnedPercent(assignment: Assignment) {
  const submission = assignment.currentSubmission;
  if (submission?.status !== "Returned" || !submission.currentGrade)
    return null;
  return Math.round(
    (submission.currentGrade.score / (assignment.maxScore || 100)) * 100,
  );
}

function prefersReducedMotion() {
  return Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
}

/** Counts up to `target` once, for numbers that should feel earned. */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(() =>
    typeof window !== "undefined" && prefersReducedMotion() ? target : 0,
  );
  useEffect(() => {
    if (prefersReducedMotion()) {
      const timer = window.setTimeout(() => setValue(target), 0);
      return () => window.clearTimeout(timer);
    }
    const started = Date.now();
    let timer = 0;
    const tick = () => {
      const progress = Math.min((Date.now() - started) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) timer = window.setTimeout(tick, 16);
    };
    timer = window.setTimeout(tick, 16);
    return () => window.clearTimeout(timer);
  }, [target, duration]);
  return value;
}
