import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Cpu,
  Database,
  KeyRound,
  LockKeyhole,
  Mic,
  OctagonAlert,
  RefreshCw,
  RotateCcwKey,
  ShieldCheck,
  ShieldX,
  Users,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import type {
  MonitoringQueueKey,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { Panel, Segmented } from "@/features/admin/components/monitoring/MonitoringBlocks";
import { attentionNames } from "@/features/admin/components/monitoring/SystemStatusStrip";
import {
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  bySeverity,
  formatAge,
  formatClock,
  needsAttention,
} from "@/features/admin/components/monitoring/monitoringUi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

export const monitorTile =
  "rounded-[22px] border border-[var(--blue-100)] bg-white/95 backdrop-blur-md shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] transition-[border-color,box-shadow] duration-200 hover:border-brand-200 hover:shadow-[0_14px_30px_-14px_rgba(13,121,199,0.22)] motion-reduce:transition-none";

function useCountUp(target: number, durationMs = 450): number {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    if (reduced) {
      shownRef.current = target;
      return;
    }
    const start = shownRef.current;
    if (start === target) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - t0) / durationMs, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Math.round(start + (target - start) * eased);
      shownRef.current = next;
      setShown(next);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduced]);

  return reduced ? target : shown;
}

export type MonitoringTabKey = "overview" | "queues" | "security" | "server" | "assistant";

/**
 * Infrastructure Mission Control Hero: live status radar, auto-refresh controls,
 * and an interactive 5-node core services topology strip.
 */
export function MonitoringHeroDeck({
  data,
  isFetching,
  isStale,
  refresh,
  refreshOptions,
  onChangeRefresh,
  onRefreshNow,
  onOpenTab,
}: {
  data: SystemMonitoring | undefined;
  isFetching: boolean;
  isStale: boolean;
  refresh: string;
  refreshOptions: readonly { value: string; label: string }[];
  onChangeRefresh: (value: string) => void;
  onRefreshNow: () => void;
  onOpenTab: (tab: MonitoringTabKey) => void;
}) {
  const { t, i18n } = useTranslation("admin");
  const status = data?.overall ?? "Unknown";
  const attentionList = data ? attentionNames(data) : [];
  const criticalCount = attentionList.filter((a) => a.status === "Critical").length;

  const verdict = !data
    ? t("monitoring.hero.verdictUnknown")
    : status === "Critical"
      ? t("monitoring.hero.verdictCritical", { count: criticalCount || 1 })
      : status === "Warning"
        ? t("monitoring.hero.verdictWarning", { count: attentionList.length || 1 })
        : status === "Healthy"
          ? t("monitoring.hero.verdictHealthy")
          : t("monitoring.hero.verdictUnknown");

  const accentColor =
    status === "Critical"
      ? "text-red-700"
      : status === "Warning"
        ? "text-[var(--orange-700)]"
        : "text-brand-600";

  const dotColor =
    status === "Critical"
      ? "bg-red-500"
      : status === "Warning"
        ? "bg-amber-500"
        : status === "Healthy"
          ? "bg-emerald-500"
          : "bg-slate-400";

  const activeQueues = data?.queues.filter((q) => q.status !== "Off") ?? [];
  const healthyQueues = activeQueues.filter((q) => q.status === "Healthy").length;
  const calendarQueue = data?.queues.find((q) => q.key === "googleCalendar");
  const securityEventsToday = data
    ? data.security.today.loginFailed +
      data.security.today.accountLocked +
      data.security.today.tokenReuse
    : 0;

  const nodes = [
    {
      key: "db",
      icon: Database,
      label: t("monitoring.hero.nodeDb"),
      value:
        data?.database.latencyMs !== null && data?.database.latencyMs !== undefined
          ? `${data.database.latencyMs} ms`
          : "—",
      tone:
        data?.database.status === "Critical"
          ? "danger"
          : data?.database.status === "Warning"
            ? "warning"
            : "success",
      onClick: () => onOpenTab("overview"),
    },
    {
      key: "workers",
      icon: Cpu,
      label: t("monitoring.hero.nodeWorkers"),
      value: data
        ? data.workersEnabled
          ? `${healthyQueues}/${activeQueues.length}`
          : t("monitoring.hero.workersOffHere")
        : "—",
      // Off is a setting of the server answering (BackgroundJobs:Enabled), not a failure: say why on hover.
      hint: data && !data.workersEnabled ? t("monitoring.queuesOffNote") : undefined,
      tone: !data?.workersEnabled
        ? "neutral"
        : healthyQueues < activeQueues.length
          ? "warning"
          : "success",
      onClick: () => onOpenTab("queues"),
    },
    {
      key: "calendar",
      icon: CalendarDays,
      label: t("monitoring.hero.nodeCalendar"),
      value: data
        ? data.calendarConfigured
          ? t("monitoring.hero.calendarLinked", { count: calendarQueue?.waiting ?? 0 })
          : t("monitoring.hero.notConfigured")
        : "—",
      tone:
        calendarQueue?.status === "Critical"
          ? "danger"
          : calendarQueue?.status === "Warning"
            ? "warning"
            : data?.calendarConfigured
              ? "success"
              : "neutral",
      onClick: () => onOpenTab("queues"),
    },
    {
      key: "speech",
      icon: Mic,
      label: t("monitoring.hero.nodeSpeech"),
      value: data
        ? data.pronunciationEnabled
          ? t("monitoring.hero.on")
          : t("monitoring.hero.off")
        : "—",
      tone: data?.pronunciationEnabled ? "success" : "neutral",
      onClick: () => onOpenTab("queues"),
    },
    {
      key: "security",
      icon: ShieldCheck,
      label: t("monitoring.hero.nodeSecurity"),
      value: data
        ? securityEventsToday > 0
          ? t("monitoring.hero.securityEvents", { count: securityEventsToday })
          : t("monitoring.hero.securityClean")
        : "—",
      tone:
        data?.security.status === "Critical"
          ? "danger"
          : data?.security.status === "Warning"
            ? "warning"
            : "success",
      onClick: () => onOpenTab("security"),
    },
  ] as const;

  return (
    <section
      className={cn(
        monitorTile,
        "dashboard-hero-surface flex min-h-[258px] flex-col overflow-hidden",
      )}
    >
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 flex items-center gap-2 text-xs font-semibold tracking-wide text-brand-700">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className={cn(
                  "absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping",
                  dotColor,
                )}
              />
              <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", dotColor)} />
            </span>
            <span>{t("monitoring.hero.eyebrow")}</span>
          </p>

          {data && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--blue-100)] bg-white/90 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-ink-muted">
              <Clock3 size={12} className="text-brand-600" aria-hidden="true" />
              <span>
                {isStale
                  ? t("monitoring.strip.stale", {
                      time: formatClock(data.checkedAt, i18n.language),
                    })
                  : t("monitoring.strip.updated", {
                      time: formatClock(data.checkedAt, i18n.language),
                    })}
              </span>
            </span>
          )}
        </div>

        <h1 className="m-0 mt-2 text-[clamp(1.45rem,2.1vw,2rem)] font-extrabold leading-[1.15] tracking-tight text-[var(--blue-950)]">
          <span className={accentColor}>{verdict}</span>
        </h1>

        <p className="m-0 mt-1.5 max-w-[38rem] text-sm leading-relaxed text-ink-muted">
          {t("monitoring.hero.subtitle")}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefreshNow}
            disabled={isFetching}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-4 text-[13px] font-semibold text-white shadow-[0_3px_0_var(--blue-900)] transition-all hover:bg-brand-700 active:translate-y-px active:shadow-[0_2px_0_var(--blue-900)] disabled:cursor-not-allowed disabled:opacity-70"
          >
            <RefreshCw
              size={14}
              aria-hidden="true"
              className={cn(isFetching && "animate-spin motion-reduce:animate-none")}
            />
            <span>{t("monitoring.refresh.now")}</span>
          </button>

          <Segmented
            value={refresh}
            onChange={onChangeRefresh}
            label={t("monitoring.refresh.label")}
            options={refreshOptions.map((o) => ({ value: o.value, label: o.label }))}
          />
        </div>
      </div>

      {/* 5-node Interactive Infrastructure Topology Bar */}
      <nav
        aria-label={t("monitoring.hero.topologyLabel")}
        className="border-t border-[var(--blue-100)] bg-slate-50/80 px-4 py-3 sm:px-6"
      >
        <p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
          {t("monitoring.hero.topologyLabel")}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {nodes.map((node) => {
            const Icon = node.icon;
            const dotCls =
              node.tone === "danger"
                ? "bg-red-500"
                : node.tone === "warning"
                  ? "bg-amber-500"
                  : node.tone === "success"
                    ? "bg-emerald-500"
                    : "bg-slate-400";
            return (
              <button
                key={node.key}
                type="button"
                onClick={node.onClick}
                title={"hint" in node ? node.hint : undefined}
                className="group/node flex min-w-0 flex-col rounded-xl border border-[var(--blue-100)] bg-white px-2.5 py-2 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-xs motion-reduce:transition-none"
              >
                <span className="flex items-center justify-between gap-1">
                  <Icon
                    size={13}
                    aria-hidden="true"
                    className="shrink-0 text-brand-600 transition-transform group-hover/node:scale-110 motion-reduce:transition-none"
                  />
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", dotCls)} />
                </span>
                <span className="mt-1.5 truncate text-[11px] font-medium text-ink-muted">
                  {node.label}
                </span>
                <span className="text-pretty text-xs font-bold leading-snug tabular-nums text-ink">
                  {node.value}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </section>
  );
}

/** Animated Radial Success Gauge + 24h Throughput Breakdown. */
export function ThroughputGaugeTile({
  data,
  onOpenQueues,
}: {
  data: SystemMonitoring | undefined;
  onOpenQueues: () => void;
}) {
  const { t } = useTranslation("admin");
  // Google Calendar reports connected accounts in `waiting`, not jobs, so it stays out of throughput.
  const activeQueues = data?.queues.filter((q) => q.status !== "Off" && q.key !== "googleCalendar") ?? [];
  const totalDone = activeQueues.reduce((sum, q) => sum + q.completed24h, 0);
  const totalFailed = activeQueues.reduce((sum, q) => sum + q.failed24h, 0);
  const totalWaiting = activeQueues.reduce((sum, q) => sum + q.waiting, 0);

  const oldestSec = activeQueues.reduce<number | null>((max, q) => {
    if (q.oldestWaitingSeconds === null) return max;
    return max === null ? q.oldestWaitingSeconds : Math.max(max, q.oldestWaitingSeconds);
  }, null);

  const denom = totalDone + totalFailed;
  // Nothing finished or failed in 24 hours: there is no success rate to show, not 100%.
  const rate = denom > 0 ? Math.round((totalDone / denom) * 1000) / 10 : null;
  const shownDone = useCountUp(totalDone);

  const r = 28;
  const circ = 2 * Math.PI * r;
  const offset = rate === null ? circ : circ - (Math.min(Math.max(rate, 0), 100) / 100) * circ;
  const ringColor = rate !== null && rate < 95 ? "#d97706" : "#0d79c7";

  return (
    <section
      className={cn(monitorTile, "flex min-w-0 flex-col p-5 sm:p-6")}
      aria-label={t("monitoring.gauge.title")}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 text-[13px] font-medium text-ink-muted">
            {t("monitoring.gauge.title")}
          </p>
          {!data ? (
            <Skeleton className="mt-2 h-10 w-24" />
          ) : (
            <p className="m-0 mt-1.5 flex items-baseline gap-1.5 text-[var(--blue-950)]">
              <span className="text-[36px] font-extrabold leading-none tabular-nums tracking-tight">
                {shownDone.toLocaleString()}
              </span>
              <span className="text-xs font-medium text-ink-muted">
                {t("monitoring.gauge.completedUnit")}
              </span>
            </p>
          )}
        </div>

        {/* SVG Radial Reliability Gauge Ring */}
        <div
          className="relative grid size-[72px] shrink-0 place-items-center"
          title={t("monitoring.gauge.successRate")}
        >
          <svg className="size-full -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
            <circle
              cx="36"
              cy="36"
              r={r}
              fill="none"
              stroke="var(--blue-50)"
              strokeWidth="7"
            />
            <circle
              cx="36"
              cy="36"
              r={r}
              fill="none"
              stroke={ringColor}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={data ? offset : circ}
              className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
            />
          </svg>
          <span className="absolute text-xs font-extrabold tabular-nums text-[var(--blue-950)]">
            {data && rate !== null ? `${rate}%` : "—"}
          </span>
        </div>
      </div>

      <dl className="m-0 mt-4 grid grid-cols-1 gap-2 text-[13px]">
        <div className="flex items-center justify-between gap-2 text-ink">
          <dt className="text-ink-muted">{t("monitoring.gauge.waitingLabel")}</dt>
          <dd className="m-0 font-semibold tabular-nums">
            {data ? totalWaiting.toLocaleString() : "—"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 text-ink">
          <dt className="text-ink-muted">{t("monitoring.gauge.failedLabel")}</dt>
          <dd
            className={cn(
              "m-0 font-semibold tabular-nums",
              totalFailed > 0 ? "text-red-700" : "text-emerald-700",
            )}
          >
            {data ? totalFailed.toLocaleString() : "—"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 text-ink">
          <dt className="text-ink-muted">{t("monitoring.gauge.oldestLabel")}</dt>
          <dd className="m-0 font-semibold tabular-nums">{formatAge(oldestSec)}</dd>
        </div>
      </dl>

      <div className="mt-auto pt-4">
        <button
          type="button"
          onClick={onOpenQueues}
          className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--blue-50)] px-3.5 text-[13px] font-semibold text-[var(--blue-800)] transition-colors hover:bg-[var(--blue-100)]"
        >
          <Activity size={14} aria-hidden="true" />
          <span>{t("monitoring.gauge.openQueues")}</span>
        </button>
      </div>
    </section>
  );
}

/** Stacked Top-Right Severity Banner + People & Identity Pulse Card. */
export function MonitoringStatusAndPeopleStack({
  data,
  onJumpIssue,
}: {
  data: SystemMonitoring | undefined;
  onJumpIssue: (tab: MonitoringTabKey) => void;
}) {
  const { t } = useTranslation("admin");
  const attentionList = data ? attentionNames(data) : [];
  const count = attentionList.length;
  const shownOnline = useCountUp(data?.people.activeUsers ?? 0);

  const critical = data?.overall === "Critical";
  const warning = count > 0 || data?.overall === "Warning";
  const gradientCls = critical
    ? "bg-[linear-gradient(135deg,#dc2626,#b91c1c)] text-white"
    : warning
      ? "bg-[linear-gradient(135deg,var(--orange-600),var(--orange-700))] text-white"
      : "bg-[linear-gradient(135deg,var(--blue-600),var(--blue-800))] text-white";

  const targetTab: MonitoringTabKey =
    data && data.queues.some((q) => needsAttention(q.status))
      ? "queues"
      : data && needsAttention(data.security.status)
        ? "security"
        : data && (needsAttention(data.server.status) || needsAttention(data.database.status))
          ? "server"
          : "overview";

  return (
    <div className="grid h-full min-w-0 gap-4">
      <button
        type="button"
        onClick={() => onJumpIssue(targetTab)}
        className={cn(
          "group/sev flex w-full min-w-0 items-center gap-3.5 overflow-hidden rounded-[22px] p-4 text-left shadow-[0_8px_24px_-12px_rgba(8,46,79,0.28)] transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none",
          gradientCls,
        )}
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 backdrop-blur-sm transition-transform duration-150 group-hover/sev:scale-105 motion-reduce:transition-none">
          {critical ? (
            <OctagonAlert size={24} aria-hidden="true" />
          ) : warning ? (
            <AlertTriangle size={23} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={24} aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-baseline gap-2">
            <span className="text-[30px] font-extrabold leading-none tabular-nums">
              {data ? count : "—"}
            </span>
            <span className="truncate text-[13px] font-semibold">
              {t("monitoring.attention.title")}
            </span>
          </p>
          <p className="m-0 mt-1 truncate text-xs text-white/90">
            {count > 0
              ? attentionList.map((a) => a.name).join(" · ")
              : t("monitoring.attention.emptyTitle")}
          </p>
        </div>
      </button>

      <section
        className="flex min-w-0 flex-col justify-center gap-3 overflow-hidden rounded-[22px] border border-[var(--blue-100)] bg-[var(--blue-50)] p-4 text-[var(--blue-950)]"
        aria-label={t("monitoring.metrics.people")}
      >
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-[var(--blue-700)] shadow-xs">
            <Users size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 flex items-baseline gap-1.5">
              <span className="text-[28px] font-extrabold leading-none tabular-nums">
                {data ? shownOnline : "—"}
              </span>
              <span className="truncate text-xs font-semibold text-[var(--blue-800)]">
                {t("monitoring.peopleCard.onlineUnit")}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Link
            to="/admin/audit?action=Auth.AccountLocked&datePreset=7days"
            className={cn(
              "inline-flex items-center rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors",
              (data?.people.lockedAccounts ?? 0) > 0
                ? "bg-amber-100 text-amber-900 hover:bg-amber-200"
                : "bg-white text-[var(--blue-800)] hover:bg-[var(--blue-100)]",
            )}
          >
            {t("monitoring.peopleCard.lockedChip", {
              count: data?.people.lockedAccounts ?? 0,
            })}
          </Link>
          <Link
            to="/admin/users?status=Pending"
            className="inline-flex items-center rounded-lg bg-white px-2 py-1 text-[11px] font-semibold tabular-nums text-[var(--blue-800)] transition-colors hover:bg-[var(--blue-100)]"
          >
            {t("monitoring.peopleCard.pendingChip", {
              count: data?.people.pendingAccounts ?? 0,
            })}
          </Link>
          <Link
            to="/admin/import-reviews"
            className={cn(
              "inline-flex items-center rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors",
              (data?.people.pendingImportBatches ?? 0) > 0
                ? "bg-[var(--orange-100)] text-[var(--orange-800)] hover:bg-[#ffe1d2]"
                : "bg-white text-[var(--blue-800)] hover:bg-[var(--blue-100)]",
            )}
          >
            {t("monitoring.peopleCard.importsChip", {
              count: data?.people.pendingImportBatches ?? 0,
            })}
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Interactive Segmented Queue Load Visualizer on Overview Tab. */
export function QueueWorkloadCard({
  data,
  onSelectQueue,
  className,
}: {
  data: SystemMonitoring | undefined;
  onSelectQueue: (key: MonitoringQueueKey) => void;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const activeQueues = data
    ? [...data.queues]
        .filter((q) => q.status !== "Off" && q.key !== "googleCalendar")
        .sort(bySeverity)
        .slice(0, 6)
    : [];

  return (
    <Panel
      className={cn("rounded-[22px] border-[var(--blue-100)]", className)}
      title={t("monitoring.workload.title")}
      description={t("monitoring.workload.description")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-3.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-2.5 w-full" />
            </div>
          ))}
        </div>
      ) : (
        <ul className="space-y-3">
          {activeQueues.map((queue) => {
            const Icon = QUEUE_ICONS[queue.key];
            const total = Math.max(
              1,
              queue.completed24h + queue.waiting + queue.failed24h,
            );
            const donePct = (queue.completed24h / total) * 100;
            const waitPct = (queue.waiting / total) * 100;
            const failPct = (queue.failed24h / total) * 100;
            const isHovered = hoveredKey === queue.key;
            const isDimmed = hoveredKey !== null && !isHovered;

            return (
              <li key={queue.key}>
                <button
                  type="button"
                  onMouseEnter={() => setHoveredKey(queue.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSelectQueue(queue.key)}
                  className={cn(
                    "w-full rounded-xl px-2.5 py-2 text-left transition-all duration-150 hover:bg-[var(--blue-50)] motion-reduce:transition-none",
                    isDimmed && "opacity-55",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                      <Icon
                        size={14}
                        aria-hidden="true"
                        className={cn(
                          "shrink-0",
                          needsAttention(queue.status)
                            ? STATUS_META[queue.status].text
                            : "text-brand-600",
                        )}
                      />
                      <span className="truncate">
                        {t(`monitoring.queues.${queue.key}.name`)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[11px] text-ink-muted">
                      {t("monitoring.workload.completedShort", {
                        count: queue.completed24h,
                      })}
                      {queue.waiting > 0 &&
                        ` · ${t("monitoring.workload.waitingShort", {
                          count: queue.waiting,
                        })}`}
                      {queue.failed24h > 0 && (
                        <span className="ml-1 font-semibold text-red-700">
                          · {t("monitoring.workload.failedShort", {
                            count: queue.failed24h,
                          })}
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Animated stacked proportion meter */}
                  <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    {donePct > 0 && (
                      <div
                        className="h-full bg-brand-600 transition-all duration-300"
                        style={{ width: `${donePct}%` }}
                      />
                    )}
                    {waitPct > 0 && (
                      <div
                        className="h-full bg-amber-500 transition-all duration-300"
                        style={{ width: `${waitPct}%` }}
                      />
                    )}
                    {failPct > 0 && (
                      <div
                        className="h-full bg-red-600 transition-all duration-300"
                        style={{ width: `${failPct}%` }}
                      />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Interactive 24h Queue Throughput Recharts BarChart on Queues Tab. */
export function QueueThroughputChart({
  data,
  onInspectQueue,
  className,
}: {
  data: SystemMonitoring | undefined;
  onInspectQueue: (key: MonitoringQueueKey) => void;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<MonitoringQueueKey | null>(null);

  const rows = (data?.queues ?? [])
    .filter((q) => q.status !== "Off" && q.key !== "googleCalendar")
    .map((q) => {
      const denom = q.completed24h + q.failed24h;
      const rate = denom > 0 ? `${Math.round((q.completed24h / denom) * 100)}%` : "—";
      const fullName = t(`monitoring.queues.${q.key}.name`);
      return {
        ...q,
        name: fullName,
        shortLabel: fullName.split(" ").slice(0, 2).join(" "),
        rate,
      };
    });

  const activeKey = hoveredKey ?? selectedKey;
  const activeEntry = rows.find((r) => r.key === activeKey) ?? null;
  const selectedEntry = rows.find((r) => r.key === selectedKey) ?? null;

  return (
    <Panel
      className={cn("rounded-[22px] border-[var(--blue-100)]", className)}
      title={t("monitoring.workload.throughputTitle")}
      description={
        activeEntry
          ? t("monitoring.workload.throughputHover", {
              name: activeEntry.name,
              done: activeEntry.completed24h,
              wait: activeEntry.waiting,
              fail: activeEntry.failed24h,
              rate: activeEntry.rate,
            })
          : t("monitoring.workload.throughputDesc")
      }
      action={
        <div className="flex items-center gap-3 pt-1 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-brand-600" />
            {t("monitoring.columns.completed")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-amber-500" />
            {t("monitoring.columns.waiting")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-red-600" />
            {t("monitoring.columns.failed")}
          </span>
        </div>
      }
    >
      {!data ? (
        <div aria-busy="true" className="flex min-h-[13rem] items-end gap-3">
          {[55, 75, 40, 85, 35, 65].map((h, i) => (
            <span
              key={i}
              className="mx-auto block w-full max-w-10 animate-pulse rounded-t-md bg-slate-900/5 motion-reduce:animate-none"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      ) : (
        <div>
          <figure
            role="img"
            aria-label={t("monitoring.workload.throughputAria")}
            className="h-[224px] w-full [&_*]:outline-none"
            onMouseLeave={() => setHoveredKey(null)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                accessibilityLayer={false}
                margin={{ top: 20, right: 8, left: 8, bottom: 2 }}
                barGap={3}
              >
                <YAxis
                  hide
                  domain={[0, (dataMax: number) => Math.max(10, Math.ceil(dataMax * 1.18))]}
                />
                <XAxis
                  dataKey="shortLabel"
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                />
                <Bar
                  dataKey="completed24h"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) setHoveredKey(hit.key);
                  }}
                  onClick={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) {
                      setSelectedKey((prev) => (prev === hit.key ? null : hit.key));
                    }
                  }}
                >
                  <LabelList
                    dataKey="completed24h"
                    position="top"
                    fill="var(--ink-2)"
                    fontSize={11}
                  />
                  {rows.map((entry) => (
                    <Cell
                      key={`done-${entry.key}`}
                      fill="var(--chart-1)"
                      fillOpacity={activeKey !== null && activeKey !== entry.key ? 0.35 : 1}
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="waiting"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={14}
                  isAnimationActive={false}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) setHoveredKey(hit.key);
                  }}
                  onClick={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) {
                      setSelectedKey((prev) => (prev === hit.key ? null : hit.key));
                    }
                  }}
                >
                  {rows.map((entry) => (
                    <Cell
                      key={`wait-${entry.key}`}
                      fill="#f59e0b"
                      fillOpacity={activeKey !== null && activeKey !== entry.key ? 0.35 : 1}
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="failed24h"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={14}
                  isAnimationActive={false}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) setHoveredKey(hit.key);
                  }}
                  onClick={(_, idx) => {
                    const hit = rows[idx];
                    if (hit) {
                      setSelectedKey((prev) => (prev === hit.key ? null : hit.key));
                    }
                  }}
                >
                  {rows.map((entry) => (
                    <Cell
                      key={`fail-${entry.key}`}
                      fill="#dc2626"
                      fillOpacity={activeKey !== null && activeKey !== entry.key ? 0.35 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </figure>

          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none",
              selectedEntry
                ? "mt-3 grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              {selectedEntry && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50 px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-semibold text-ink">{selectedEntry.name}</span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.columns.completed")}:{" "}
                      <strong className="text-ink">{selectedEntry.completed24h}</strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.columns.waiting")}:{" "}
                      <strong className="text-ink">{selectedEntry.waiting}</strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.workload.throughputRate", { rate: selectedEntry.rate })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectQueue(selectedEntry.key)}
                      className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                    >
                      {t("monitoring.workload.inspectQueue")}
                      <ChevronRight size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedKey(null)}
                      aria-label={t("monitoring.donuts.close")}
                      className="grid size-6 place-items-center rounded-md text-ink-muted hover:bg-white hover:text-ink"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

/** 4 Interactive Security Comparison Cards (Today vs 7-Day Trend) on Security Tab. */
export function SecurityCompareStrip({
  data,
}: {
  data: SystemMonitoring | undefined;
}) {
  const { t } = useTranslation("admin");
  const rows = [
    {
      key: "loginFailed" as const,
      icon: KeyRound,
      action: "Auth.LoginFailed",
      tone: "warning" as const,
    },
    {
      key: "accountLocked" as const,
      icon: LockKeyhole,
      action: "Auth.AccountLocked",
      tone: "warning" as const,
    },
    {
      key: "tokenReuse" as const,
      icon: ShieldX,
      action: "Auth.RefreshTokenReuse",
      tone: "danger" as const,
    },
    {
      key: "passwordReset" as const,
      icon: RotateCcwKey,
      action: "Auth.PasswordReset",
      tone: "neutral" as const,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {rows.map((row) => {
        const Icon = row.icon;
        const todayVal = data?.security.today[row.key] ?? 0;
        const weekVal = data?.security.week[row.key] ?? 0;
        const ratio = weekVal > 0 ? Math.min(100, Math.round((todayVal / weekVal) * 100)) : 0;
        const alertColor =
          row.tone === "danger" && todayVal > 0
            ? "text-red-700 bg-red-50"
            : row.tone === "warning" && todayVal > 0
              ? "text-amber-700 bg-amber-50"
              : "text-brand-700 bg-[var(--blue-50)]";
        const barColor =
          row.tone === "danger" && todayVal > 0
            ? "bg-red-600"
            : row.tone === "warning" && todayVal > 0
              ? "bg-amber-500"
              : "bg-brand-600";

        return (
          <Link
            key={row.key}
            to={`/admin/audit?action=${encodeURIComponent(row.action)}&datePreset=7days`}
            className={cn(
              monitorTile,
              "group/sec flex flex-col p-4 transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="m-0 truncate text-xs font-medium text-ink-muted">
                  {t(`monitoring.security.rows.${row.key}`)}
                </p>
                <p className="m-0 mt-1 flex items-baseline gap-1.5">
                  <span className="text-2xl font-extrabold tabular-nums text-ink">
                    {data ? todayVal : "—"}
                  </span>
                  <span className="text-[11px] font-medium text-ink-subtle">
                    {t("monitoring.securityCompare.todayLabel")}
                  </span>
                </p>
              </div>
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-xl transition-transform duration-150 group-hover/sec:scale-105 motion-reduce:transition-none",
                  alertColor,
                )}
              >
                <Icon size={17} aria-hidden="true" />
              </span>
            </div>

            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className={cn("h-full rounded-full transition-all duration-300", barColor)}
                style={{ width: `${ratio}%` }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] text-ink-muted">
              <span className="tabular-nums">
                {t("monitoring.securityCompare.weekLabel", { count: weekVal })}
              </span>
              <span className="inline-flex items-center gap-0.5 font-semibold text-brand-700">
                {t("monitoring.securityCompare.openFilter")}
                <ChevronRight
                  size={12}
                  aria-hidden="true"
                  className="transition-transform group-hover/sec:translate-x-0.5"
                />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
