import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronRight,
  KeyRound,
  LockKeyhole,
  RotateCcwKey,
  ShieldX,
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
import { Panel } from "@/features/admin/components/monitoring/MonitoringBlocks";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

export const monitorTile = "rounded-2xl border border-line bg-white";

export type MonitoringTabKey =
  | "overview"
  | "queues"
  | "security"
  | "server"
  | "assistant";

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
  const [selectedKey, setSelectedKey] = useState<MonitoringQueueKey | null>(
    null,
  );

  const activeQueues = (data?.queues ?? []).filter(
    (q) => q.status !== "Off" && q.key !== "googleCalendar",
  );
  const rows = activeQueues.map((q) => {
    const denom = q.completed24h + q.failed24h;
    const rate =
      denom > 0 ? `${Math.round((q.completed24h / denom) * 100)}%` : "—";
    const fullName = t(`monitoring.queues.${q.key}.name`);
    const shortLabel =
      activeQueues.length <= 4 || fullName.length <= 20
        ? fullName
        : `${fullName.slice(0, 18).trimEnd()}…`;
    return {
      ...q,
      name: fullName,
      shortLabel,
      rate,
    };
  });

  const activeKey = hoveredKey ?? selectedKey;
  const activeEntry = rows.find((r) => r.key === activeKey) ?? null;
  const selectedEntry = rows.find((r) => r.key === selectedKey) ?? null;

  return (
    <Panel
      className={className}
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
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm bg-brand-600"
            />
            {t("monitoring.columns.completed")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm bg-amber-500"
            />
            {t("monitoring.columns.waiting")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm bg-red-600"
            />
            {t("monitoring.columns.failed")}
          </span>
        </div>
      }
    >
      {!data ? (
        <div
          aria-busy="true"
          className="flex min-h-[13rem] flex-1 items-end gap-3"
        >
          {[55, 75, 40, 85, 35, 65].map((h, i) => (
            <span
              key={i}
              className="mx-auto block w-full max-w-10 animate-pulse rounded-t-md bg-slate-900/5 motion-reduce:animate-none"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="grid min-h-[13rem] flex-1 place-items-center px-4 text-center text-sm text-ink-muted">
          {t("monitoring.workersOffShort")}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <figure
            role="img"
            aria-label={t("monitoring.workload.throughputAria")}
            className="min-h-[224px] w-full flex-1 [&_*]:outline-none"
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
                  domain={[
                    0,
                    (dataMax: number) =>
                      Math.max(10, Math.ceil(dataMax * 1.18)),
                  ]}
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
                      setSelectedKey((prev) =>
                        prev === hit.key ? null : hit.key,
                      );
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
                      fillOpacity={
                        activeKey !== null && activeKey !== entry.key ? 0.35 : 1
                      }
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
                      setSelectedKey((prev) =>
                        prev === hit.key ? null : hit.key,
                      );
                    }
                  }}
                >
                  {rows.map((entry) => (
                    <Cell
                      key={`wait-${entry.key}`}
                      fill="#f59e0b"
                      fillOpacity={
                        activeKey !== null && activeKey !== entry.key ? 0.35 : 1
                      }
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
                      setSelectedKey((prev) =>
                        prev === hit.key ? null : hit.key,
                      );
                    }
                  }}
                >
                  {rows.map((entry) => (
                    <Cell
                      key={`fail-${entry.key}`}
                      fill="#dc2626"
                      fillOpacity={
                        activeKey !== null && activeKey !== entry.key ? 0.35 : 1
                      }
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
                    <span className="font-semibold text-ink">
                      {selectedEntry.name}
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.columns.completed")}:{" "}
                      <strong className="text-ink">
                        {selectedEntry.completed24h}
                      </strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.columns.waiting")}:{" "}
                      <strong className="text-ink">
                        {selectedEntry.waiting}
                      </strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.workload.throughputRate", {
                        rate: selectedEntry.rate,
                      })}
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
        const ratio =
          weekVal > 0
            ? Math.min(100, Math.round((todayVal / weekVal) * 100))
            : 0;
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
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  barColor,
                )}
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
