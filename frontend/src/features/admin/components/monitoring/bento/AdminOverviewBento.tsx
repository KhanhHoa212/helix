import { useState, type CSSProperties } from "react";
import {
  BrainCircuit,
  Clock3,
  Cpu,
  Database,
  Layers,
  ServerCog,
  ShieldAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type {
  MonitoringStatus,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import type { MonitoringTabKey } from "@/features/admin/components/monitoring/MonitoringCockpitTiles";
import {
  databaseReason,
  serverReason,
} from "@/features/admin/components/monitoring/ServerHealth";
import {
  aiReason,
  workerName,
  workerReason,
} from "@/features/admin/components/monitoring/WorkerAndAiHealth";
import {
  ArcGauge,
  CardTitle,
  ChartLegend,
  FilterChip,
  FilterTabs,
  Insight,
  LinkedDonut,
  MicroMeter,
  MiniKpi,
  SpecList,
  StatusPill,
  TONE,
  TelemetryChart,
  bentoCard,
  dayLabels,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import {
  bySeverity,
  formatAge,
  formatClock,
  needsAttention,
  tr,
} from "@/features/admin/components/monitoring/monitoringUi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

type GroupKey =
  | "server"
  | "database"
  | "ai"
  | "workers"
  | "queues"
  | "security";
type RowTab = "all" | "attention" | "healthy";

const GROUP_ICONS: Record<GroupKey, LucideIcon> = {
  server: ServerCog,
  database: Database,
  ai: BrainCircuit,
  workers: Cpu,
  queues: Layers,
  security: ShieldAlert,
};

const GROUP_TAB: Record<GroupKey, MonitoringTabKey> = {
  server: "server",
  database: "server",
  ai: "server",
  workers: "server",
  queues: "queues",
  security: "security",
};

const DONUT_STATUSES: MonitoringStatus[] = [
  "Healthy",
  "Warning",
  "Critical",
  "Off",
  "Unknown",
];

const copy = (key: string, options?: Record<string, unknown>) =>
  tr(`admin:monitoring.bento.admin.${key}`, options);

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : null;

/** Worst status of a group; a group whose parts are all off reads Off. */
function worst(statuses: MonitoringStatus[]): MonitoringStatus {
  const sorted = statuses.map((status) => ({ status })).sort(bySeverity);
  const top = sorted[0]?.status ?? "Unknown";
  if (top === "Healthy" || needsAttention(top)) return top;
  return statuses.every((status) => status === "Off") ? "Off" : top;
}

interface Group {
  key: GroupKey;
  status: MonitoringStatus;
  parts: MonitoringStatus[];
  sentence: string;
  figure: string;
  figureLabel: string;
  share: number | null;
  shareTitle: string;
}

/** One row per part of the system the admin answers for, each with its own measure of how well it runs. */
function buildGroups(data: SystemMonitoring, language: string): Group[] {
  const number = (value: number) => value.toLocaleString(language);
  const { requests } = data.server;
  const minutes = requests.windowMinutes;
  const traffic = data.ai.traffic;
  const db = data.database;
  const counted = data.workers.filter(
    (worker) => worker.status !== "Off" && worker.status !== "Unknown",
  );
  const running = counted.filter(
    (worker) => worker.status === "Healthy",
  ).length;
  const off = data.workers.filter((worker) => worker.status === "Off").length;
  const brokenWorker = [...data.workers]
    .sort(bySeverity)
    .find((worker) => needsAttention(worker.status));
  const flaggedQueues = data.queues.filter((queue) =>
    needsAttention(queue.status),
  );
  const activeQueues = data.queues.filter(
    (queue) => queue.status !== "Off" && queue.status !== "Unknown",
  );
  const healthyQueues = activeQueues.filter(
    (queue) => queue.status === "Healthy",
  ).length;
  const waiting = data.queues.reduce((sum, queue) => sum + queue.waiting, 0);
  const today = data.signIns[data.signIns.length - 1];

  const groups: Group[] = [
    {
      key: "server",
      status: data.server.status,
      parts: [data.server.status],
      sentence: serverReason(data),
      figure: number(requests.total),
      figureLabel: copy("figures.server", { minutes }),
      share: percent(requests.total - requests.serverErrors, requests.total),
      shareTitle: "server",
    },
    {
      key: "database",
      status: db.status,
      parts: [db.status],
      sentence:
        databaseReason(db) ??
        copy("sentences.databaseOk", { ms: db.latencyMs ?? "—" }),
      figure: db.latencyMs === null ? "—" : `${number(db.latencyMs)} ms`,
      figureLabel: copy("figures.database"),
      share:
        db.sizeBytes !== null && db.sizeLimitBytes
          ? Math.max(
              0,
              Math.round((1 - db.sizeBytes / db.sizeLimitBytes) * 100),
            )
          : null,
      shareTitle: "database",
    },
    {
      key: "ai",
      status: data.ai.status,
      parts: [data.ai.status],
      sentence: aiReason(data.ai),
      figure: number(traffic.calls),
      figureLabel: copy("figures.ai", { minutes: traffic.windowMinutes }),
      share: percent(traffic.calls - traffic.failures, traffic.calls),
      shareTitle: "ai",
    },
    {
      key: "workers",
      status: worst(data.workers.map((worker) => worker.status)),
      parts: data.workers.map((worker) => worker.status),
      sentence: brokenWorker
        ? `${workerName(brokenWorker.key)}: ${workerReason(brokenWorker) ?? ""}`.replace(
            /:\s*$/,
            "",
          )
        : counted.length === 0
          ? copy("sentences.workersOff")
          : off > 0
            ? copy("sentences.workersSomeOff", { running, off })
            : copy("sentences.workersOk"),
      figure: `${running}/${data.workers.length}`,
      figureLabel: copy("figures.workers"),
      share: percent(running, counted.length),
      shareTitle: "workers",
    },
    {
      key: "queues",
      status: worst(data.queues.map((queue) => queue.status)),
      parts: data.queues.map((queue) => queue.status),
      sentence: flaggedQueues.length
        ? copy("sentences.queuesFlagged", {
            count: flaggedQueues.length,
            names: flaggedQueues
              .map((queue) => tr(`admin:monitoring.queues.${queue.key}.name`))
              .join(", "),
          })
        : copy("sentences.queuesOk"),
      figure: number(waiting),
      figureLabel: copy("figures.queues"),
      share: percent(healthyQueues, activeQueues.length),
      shareTitle: "queues",
    },
    {
      key: "security",
      status: data.security.status,
      parts: [data.security.status],
      sentence: copy("sentences.security", {
        failed: number(data.security.today.loginFailed),
        locked: number(data.security.today.accountLocked),
      }),
      figure: number(data.people.failingSignInAccounts),
      figureLabel: copy("figures.security"),
      share: today
        ? percent(today.succeeded, today.succeeded + today.failed)
        : null,
      shareTitle: "security",
    },
  ];
  return groups;
}

/**
 * Overview of the admin monitoring page as a telemetry bento: health of every monitored part, sign-ins of the last
 * seven days, one row per part of the system, and the parts by status as a donut that filters the rows.
 */
export function AdminOverviewBento({
  data,
  refreshLabel,
  isStale,
  onOpen,
}: {
  data: SystemMonitoring;
  refreshLabel: string | null;
  isStale: boolean;
  onOpen: (tab: MonitoringTabKey) => void;
}) {
  const { t, i18n } = useTranslation("admin");
  const [status, setStatus] = useState<MonitoringStatus | null>(null);
  const [tab, setTab] = useState<RowTab>("all");
  const [lit, setLit] = useState<MonitoringStatus | null>(null);
  const number = (value: number) => value.toLocaleString(i18n.language);
  const groups = buildGroups(data, i18n.language);
  const parts = groups.flatMap((group) => group.parts);
  const counted = parts.filter((part) => part !== "Off" && part !== "Unknown");
  const healthy = counted.filter((part) => part === "Healthy").length;
  const pct = counted.length
    ? Math.round((healthy / counted.length) * 100)
    : null;
  const time = formatClock(data.checkedAt, i18n.language);
  const waiting = data.queues.reduce((sum, queue) => sum + queue.waiting, 0);
  const caption =
    pct === null
      ? t("monitoring.bento.gaugeNone")
      : copy("gaugeCaption", { healthy, total: counted.length });

  const rows = groups.filter((group) => {
    if (status && !group.parts.includes(status)) return false;
    if (tab === "attention") return needsAttention(group.status);
    if (tab === "healthy") return group.status === "Healthy";
    return true;
  });

  const signIns = data.signIns;
  const labels = signIns.map((day) => dayLabels(day.day, i18n.language));
  const ok = signIns.reduce((sum, day) => sum + day.succeeded, 0);
  const bad = signIns.reduce((sum, day) => sum + day.failed, 0);
  const flagged = groups
    .filter((group) => needsAttention(group.status))
    .sort(bySeverity);
  const uptime = Math.max(
    0,
    Math.round(
      (new Date(data.checkedAt).getTime() -
        new Date(data.server.startedAt).getTime()) /
        1000,
    ),
  );

  return (
    <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-12">
      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col justify-between gap-4 p-5 lg:col-span-5",
        )}
        style={{ "--i": 0 } as CSSProperties}
      >
        <CardTitle
          title={t("monitoring.bento.health")}
          aside={
            <span className="text-[11px] font-medium tabular-nums text-ink-muted">
              {isStale
                ? t("monitoring.strip.stale", { time })
                : refreshLabel
                  ? t("monitoring.bento.updatedEvery", {
                      time,
                      every: refreshLabel,
                    })
                  : t("monitoring.bento.updatedManual", { time })}
            </span>
          }
        />
        <div className="grid grid-cols-3 gap-2">
          <MiniKpi
            icon={Database}
            iconColor={TONE[data.database.status].fill}
            value={
              data.database.latencyMs === null
                ? "—"
                : `${number(data.database.latencyMs)} ms`
            }
            label={copy("mini.database")}
            title={copy("mini.open")}
            onClick={() => onOpen("server")}
          />
          <MiniKpi
            icon={TriangleAlert}
            iconColor={
              data.server.requests.serverErrors > 0
                ? TONE.Critical.fill
                : "#94a3b8"
            }
            value={number(data.server.requests.serverErrors)}
            label={copy("mini.errors", {
              minutes: data.server.requests.windowMinutes,
            })}
            title={copy("mini.open")}
            onClick={() => onOpen("server")}
          />
          <MiniKpi
            icon={Clock3}
            value={number(waiting)}
            label={copy("mini.waiting")}
            title={copy("mini.open")}
            onClick={() => onOpen("queues")}
          />
        </div>
        <ArcGauge
          value={pct}
          caption={caption}
          label={
            pct === null
              ? caption
              : t("monitoring.bento.gaugeLabel", { value: pct, caption })
          }
        />
        <SpecList
          items={[
            {
              label: copy("specs.version"),
              value: data.server.commit
                ? `${data.server.version} · ${data.server.commit.slice(0, 7)}`
                : data.server.version,
              to: "/admin/monitoring?tab=server",
            },
            {
              label: copy("specs.environment"),
              value: data.server.environment,
              to: "/admin/monitoring?tab=server",
            },
            {
              label: copy("specs.uptime"),
              value: formatAge(uptime),
              to: "/admin/monitoring?tab=server",
            },
            {
              label: copy("specs.users"),
              value: number(data.people.activeUsers),
              to: "/admin/users",
            },
          ]}
        />
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-3 p-5 lg:col-span-7",
        )}
        style={{ "--i": 1 } as CSSProperties}
      >
        <CardTitle
          title={copy("trend.title", { days: signIns.length })}
          description={t("monitoring.bento.chartHint")}
        />
        <ChartLegend a={copy("trend.first")} b={copy("trend.second")} />
        <TelemetryChart
          labels={labels.map((label) => label.short)}
          fullLabels={labels.map((label) => label.full)}
          a={{
            label: copy("trend.first"),
            values: signIns.map((day) => day.succeeded),
          }}
          b={{
            label: copy("trend.second"),
            values: signIns.map((day) => day.failed),
          }}
          compare={(a, b) =>
            a + b === 0
              ? null
              : {
                  label: copy("trend.compare"),
                  value: `${Math.round((b / (a + b)) * 100)}%`,
                }
          }
          ariaLabel={copy("trend.aria", { days: signIns.length })}
          formatNumber={number}
        />
        <Insight label={t("monitoring.bento.summary")}>
          {copy("trend.summary", {
            days: signIns.length,
            ok: number(ok),
            failed: number(bad),
            accounts: number(data.people.failingSignInAccounts),
            locked: number(data.people.lockedAccounts),
          })}
        </Insight>
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col overflow-hidden lg:col-span-7 lg:self-start",
        )}
        style={{ "--i": 2 } as CSSProperties}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="m-0 text-sm font-semibold text-ink">
              {t("monitoring.bento.tableTitle", { count: rows.length })}
            </h2>
            {status && (
              <FilterChip
                label={t("monitoring.bento.filter", {
                  label: t(`monitoring.status.${status}`),
                })}
                clearLabel={t("monitoring.bento.clearFilter", {
                  label: t(`monitoring.status.${status}`),
                })}
                onClear={() => setStatus(null)}
              />
            )}
          </div>
          <FilterTabs
            value={tab}
            onChange={(next) => {
              setTab(next);
              if (next !== "all") setStatus(null);
            }}
            label={t("monitoring.bento.tabsLabel")}
            options={(["all", "attention", "healthy"] as const).map(
              (value) => ({
                value,
                label: t(`monitoring.bento.tabs.${value}`),
              }),
            )}
          />
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-line bg-slate-50/70 text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {copy("columns.item")}
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 font-medium xl:table-cell"
                >
                  {copy("columns.stability")}
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 font-medium sm:table-cell"
                >
                  {copy("columns.status")}
                </th>
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 text-right font-medium sm:table-cell"
                >
                  {copy("columns.figure")}
                </th>
                <th scope="col" className="px-4 py-2.5">
                  <span className="sr-only">{copy("columns.action")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-sm text-ink-muted"
                  >
                    {t("monitoring.bento.noRows")}
                  </td>
                </tr>
              ) : (
                rows.map((group) => {
                  const Icon = GROUP_ICONS[group.key];
                  const name = copy(`names.${group.key}`);
                  const isLit = lit !== null && group.parts.includes(lit);
                  return (
                    <tr
                      key={group.key}
                      data-lit={isLit}
                      className={cn(
                        "bento-row transition-colors duration-150 hover:bg-slate-50 motion-reduce:transition-none",
                        isLit && "bg-[var(--blue-50)]/60",
                      )}
                    >
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center gap-2.5">
                          <span className="bento-row-icon grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-ink-muted transition-colors duration-150">
                            <Icon size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="m-0 text-[13px] font-medium text-ink">
                              {name}
                            </p>
                            <p className="m-0 text-pretty text-[11px] leading-snug text-ink-muted">
                              {group.sentence}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 sm:hidden">
                              <StatusPill
                                size="sm"
                                status={group.status}
                                label={t(`monitoring.status.${group.status}`)}
                              />
                              <span className="text-[11px] tabular-nums text-ink-subtle">
                                <strong className="font-semibold text-ink">
                                  {group.figure}
                                </strong>{" "}
                                {group.figureLabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 align-middle xl:table-cell">
                        <MicroMeter
                          value={group.share}
                          status={group.status}
                          title={
                            group.share === null
                              ? copy("meters.none")
                              : copy(`meters.${group.shareTitle}`, {
                                  value: group.share,
                                  minutes: data.server.requests.windowMinutes,
                                })
                          }
                        />
                      </td>
                      <td className="hidden px-3 py-3 align-middle sm:table-cell">
                        <StatusPill
                          size="sm"
                          status={group.status}
                          label={t(`monitoring.status.${group.status}`)}
                        />
                      </td>
                      <td className="hidden px-3 py-3 text-right align-middle sm:table-cell">
                        <span className="block whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
                          {group.figure}
                        </span>
                        <span className="block whitespace-nowrap text-[11px] text-ink-subtle">
                          {group.figureLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => onOpen(GROUP_TAB[group.key])}
                          aria-label={copy("openTab", { name })}
                          className="bento-row-action inline-flex h-7 items-center rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand-600 hover:bg-brand-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
                        >
                          {t("monitoring.bento.open")}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-4 p-5 lg:col-span-5 lg:self-start",
        )}
        style={{ "--i": 3 } as CSSProperties}
      >
        <CardTitle
          title={copy("donutTitle")}
          description={t("monitoring.bento.donutHint")}
          aside={
            status && (
              <FilterChip
                label={t("monitoring.bento.clear")}
                clearLabel={t("monitoring.bento.clearFilter", {
                  label: t(`monitoring.status.${status}`),
                })}
                onClear={() => setStatus(null)}
              />
            )
          }
        />
        <LinkedDonut
          parts={DONUT_STATUSES.map((key) => ({
            key,
            label: t(`monitoring.status.${key}`),
            value: parts.filter((part) => part === key).length,
            color: TONE[key].fill,
          })).filter((part) => part.value > 0 || part.key !== "Unknown")}
          selected={status}
          onSelect={(key) => {
            setTab("all");
            setStatus(key as MonitoringStatus | null);
          }}
          onHover={(key) => setLit(key as MonitoringStatus | null)}
          centerLabel={copy("donutCenter")}
          emptyLabel={copy("donutEmpty")}
          legendLabel={copy("donutTitle")}
          formatNumber={number}
        />
        <div className="border-t border-line pt-4">
          <h3 className="m-0 mb-2 text-xs font-semibold text-ink">
            {copy("priorityTitle")}
          </h3>
          {flagged.length === 0 ? (
            <p className="m-0 text-xs text-ink-muted">
              {copy("priorityEmpty")}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {flagged.slice(0, 4).map((group) => {
                const Icon = GROUP_ICONS[group.key];
                const tone = TONE[group.status];
                return (
                  <li key={group.key} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpen(GROUP_TAB[group.key])}
                      className="group -mx-2 flex w-[calc(100%+1rem)] items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
                    >
                      <span
                        className="grid size-7 shrink-0 place-items-center rounded-lg"
                        style={{ background: tone.bg, color: tone.fg }}
                      >
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-pretty text-xs font-medium text-ink">
                          {copy(`names.${group.key}`)}: {group.sentence}
                        </span>
                        <span className="block text-[11px] text-brand-700 group-hover:underline">
                          {copy("openTab", {
                            name: t(`monitoring.tabs.${GROUP_TAB[group.key]}`),
                          })}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
