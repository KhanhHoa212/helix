import {
  AudioLines,
  CalendarClock,
  CalendarDays,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CirclePause,
  FileSpreadsheet,
  FileX2,
  KeyRound,
  LibraryBig,
  Mail,
  MessageSquareText,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { i18n } from "@/shared/i18n/config";
import type {
  MonitoringQueueKey,
  MonitoringStatus,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { cn } from "@/shared/utils";

/** Dynamic keys (status, queue and failure codes come from the API), translated like the audit helpers do. */
export const tr = i18n.t as (
  key: string,
  options?: Record<string, unknown>,
) => string;

/** One colour language for the whole console: colour, icon and words always travel together. */
export const STATUS_META: Record<
  MonitoringStatus,
  { icon: LucideIcon; text: string; dot: string; soft: string; ring: string }
> = {
  Healthy: {
    icon: CircleCheck,
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    soft: "bg-emerald-50",
    ring: "border-emerald-200",
  },
  Warning: {
    icon: TriangleAlert,
    text: "text-amber-700",
    dot: "bg-amber-500",
    soft: "bg-amber-50",
    ring: "border-amber-200",
  },
  Critical: {
    icon: CircleAlert,
    text: "text-red-700",
    dot: "bg-red-500",
    soft: "bg-red-50",
    ring: "border-red-200",
  },
  Off: {
    icon: CirclePause,
    text: "text-slate-600",
    dot: "bg-slate-400",
    soft: "bg-slate-50",
    ring: "border-line",
  },
  Unknown: {
    icon: CircleHelp,
    text: "text-slate-600",
    dot: "bg-slate-300",
    soft: "bg-slate-50",
    ring: "border-line",
  },
};

export const QUEUE_ICONS: Record<MonitoringQueueKey, LucideIcon> = {
  email: Mail,
  aiFeedback: MessageSquareText,
  scheduledAssignments: CalendarClock,
  attendanceExport: FileSpreadsheet,
  catalogImport: LibraryBig,
  googleCalendar: CalendarDays,
  fileCleanup: FileX2,
  sessionCleanup: KeyRound,
  pronunciation: AudioLines,
};

const SEVERITY: Record<MonitoringStatus, number> = {
  Critical: 3,
  Warning: 2,
  Healthy: 1,
  Off: 0,
  Unknown: 0,
};

export function bySeverity<T extends { status: MonitoringStatus }>(a: T, b: T) {
  return SEVERITY[b.status] - SEVERITY[a.status];
}

export function needsAttention(status: MonitoringStatus) {
  return status === "Warning" || status === "Critical";
}

/** The parts that need a look, worst first, in words the admin knows. */
export function attentionNames(data: SystemMonitoring) {
  const t = (key: string) => tr(`admin:${key}`);
  const names: { status: SystemMonitoring["overall"]; name: string }[] = [];
  if (needsAttention(data.database.status))
    names.push({
      status: data.database.status,
      name: t("monitoring.database"),
    });
  if (needsAttention(data.server.status))
    names.push({
      status: data.server.status,
      name: t("monitoring.server.title"),
    });
  for (const worker of data.workers)
    if (needsAttention(worker.status))
      names.push({
        status: worker.status,
        name: t(`monitoring.workers.names.${worker.key}`),
      });
  if (needsAttention(data.ai.status))
    names.push({ status: data.ai.status, name: t("monitoring.ai.title") });
  for (const queue of data.queues)
    if (needsAttention(queue.status))
      names.push({
        status: queue.status,
        name: t(`monitoring.queues.${queue.key}.name`),
      });
  if (needsAttention(data.security.status))
    names.push({
      status: data.security.status,
      name: t("monitoring.security.title"),
    });
  return names.sort((a, b) =>
    a.status === b.status ? 0 : a.status === "Critical" ? -1 : 1,
  );
}

/** Small status label: dot + words. Used in tables and rows where the icon would be noise. */
export function StatusLabel({
  status,
  label,
  className,
}: {
  status: MonitoringStatus;
  label: string;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium",
        meta.text,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0 rounded-full", meta.dot)}
      />
      {label}
    </span>
  );
}

/** "18 minutes", "2 hours", "6 days": the age of the oldest waiting job. */
export function formatAge(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60)
    return tr("admin:monitoring.age.seconds", { count: seconds });
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60)
    return tr("admin:monitoring.age.minutes", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return tr("admin:monitoring.age.hours", { count: hours });
  return tr("admin:monitoring.age.days", { count: Math.floor(hours / 24) });
}

/** Clock time for "updated at" lines; seconds matter on a page that refreshes every minute. */
export function formatClock(iso: string, language: string) {
  return new Intl.DateTimeFormat(
    language.startsWith("vi") ? "vi-VN" : "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    },
  ).format(new Date(iso));
}

/** Seconds from an ISO time until now; outside render so components stay pure. */
export function secondsSince(iso: string) {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
}

/** Today: time only; yesterday: "Yesterday 14:20"; older: day and month. */
export function formatWhen(iso: string, language: string) {
  const locale = language.startsWith("vi") ? "vi-VN" : "en-GB";
  const zone = "Asia/Ho_Chi_Minh";
  const day = (value: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(value);
  const when = new Date(iso);
  const now = new Date();
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: zone,
  }).format(when);
  if (day(when) === day(now)) return time;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (day(when) === day(yesterday))
    return tr("admin:monitoring.when.yesterday", { time });
  // Day/month with a slash everywhere, like the rest of the app (vi-VN would print 25-11).
  const [, month, dayOfMonth] = day(when).split("-");
  return `${dayOfMonth}/${month}`;
}

/** Classified failure codes get plain words; unknown codes stay readable instead of disappearing. */
export function failureLabel(kind: string) {
  const key = `admin:monitoring.failureKinds.${kind}`;
  const translated = tr(key, { defaultValue: "" });
  if (translated && !translated.startsWith("monitoring.failureKinds."))
    return translated;
  const words = kind
    .replace(/^CATALOG_/, "")
    .replace(/_/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block animate-pulse rounded-full bg-slate-900/5 motion-reduce:animate-none",
        className,
      )}
    />
  );
}
