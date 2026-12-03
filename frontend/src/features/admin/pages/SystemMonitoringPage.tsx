import { useState, type CSSProperties } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  BrainCircuit,
  ChevronRight,
  Clock3,
  Database,
  HeartPulse,
  ServerCog,
  ShieldAlert,
  Users,
  Wallet,
} from "lucide-react";
import { Tabs } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import type {
  MonitoringQueueKey,
  MonitoringStatus,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { useSystemMonitoring } from "@/features/admin/hooks/useSystemMonitoring";
import { AssistantReportTab } from "@/features/admin/components/monitoring/AssistantReportTab";
import { MetricBlock } from "@/features/admin/components/monitoring/MetricBlock";
import {
  Panel,
  RecentFailures,
  SecuritySignals,
  SignInChart,
} from "@/features/admin/components/monitoring/MonitoringBlocks";
import {
  MonitoringHeroDeck,
  MonitoringStatusAndPeopleStack,
  QueueThroughputChart,
  QueueWorkloadCard,
  SecurityCompareStrip,
  ThroughputGaugeTile,
  type MonitoringTabKey,
} from "@/features/admin/components/monitoring/MonitoringCockpitTiles";
import {
  MonitoringDonutCard,
  type DonutSegment,
} from "@/features/admin/components/monitoring/MonitoringDonutCard";
import { QueueList } from "@/features/admin/components/monitoring/QueueList";
import {
  ServerHealthTab,
  databaseReason,
  serverReason,
} from "@/features/admin/components/monitoring/ServerHealth";
import {
  aiReason,
  workerName,
  workerReason,
} from "@/features/admin/components/monitoring/WorkerAndAiHealth";
import {
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  bySeverity,
  formatAge,
  needsAttention,
} from "@/features/admin/components/monitoring/monitoringUi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

const REFRESH_OPTIONS = [
  { value: "off", ms: false },
  { value: "30", ms: 30_000 },
  { value: "60", ms: 60_000 },
  { value: "300", ms: 300_000 },
] as const;
type RefreshValue = (typeof REFRESH_OPTIONS)[number]["value"];

const TABS: readonly MonitoringTabKey[] = ["overview", "queues", "security", "server", "assistant"];

const ROLE_COLORS = [
  "var(--chart-1)",
  "#f3703f",
  "var(--chart-3)",
  "#8a5a00",
];

const QUEUE_STATUS_COLORS: Record<MonitoringStatus, string> = {
  Healthy: "#16a34a",
  Warning: "#d97706",
  Critical: "#b93632",
  Off: "#94a3b8",
  Unknown: "#cbd5e1",
};

const bentoCls = "rounded-[22px] border-[var(--blue-100)]";

/**
 * Admin System Monitoring Cockpit:
 * - Mission Control Hero with live status pulse, refresh selector, & 5 core infrastructure nodes.
 * - Animated radial 24h throughput gauge + severity/people bento stack.
 * - 3 non-duplicating interactive workspaces (`overview` / `queues` / `security`) with
 *   hover/click Donuts, grouped BarCharts, queue workload meters, and today-vs-week security cards.
 */
export default function SystemMonitoringPage() {
  const { t } = useTranslation("admin");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: MonitoringTabKey = TABS.find((key) => key === requested) ?? "overview";
  const [refresh, setRefresh] = useState<RefreshValue>("60");
  const [inspectedQueueKey, setInspectedQueueKey] = useState<string | null>(null);

  const refreshMs =
    REFRESH_OPTIONS.find((o) => o.value === refresh)?.ms ?? false;
  const query = useSystemMonitoring(refreshMs);
  const data = query.data;

  const openTab = (key: MonitoringTabKey) =>
    setParams(key === "overview" ? {} : { tab: key }, { replace: true });

  const inspectQueue = (queueKey: MonitoringQueueKey) => {
    setInspectedQueueKey(queueKey);
    openTab("queues");
  };

  const attentionQueuesCount =
    data?.queues.filter((q) => needsAttention(q.status)).length ?? 0;
  const serverIssues = data
    ? [
        data.server.status,
        data.database.status,
        data.ai.status,
        ...data.workers.map((w) => w.status),
      ].filter(needsAttention).length
    : 0;
  const securityTodayCount = data
    ? data.security.today.loginFailed +
      data.security.today.accountLocked +
      data.security.today.tokenReuse
    : 0;

  let riseOrder = 0;
  const riseStyle = (): CSSProperties =>
    ({ "--i": riseOrder++ }) as CSSProperties;

  return (
    <>
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .mon-rise{animation:mon-rise .55s cubic-bezier(.2,.8,.3,1) both;animation-delay:calc(var(--i) * 60ms)}
        }
        @keyframes mon-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
      `}</style>

      <div className="mx-auto grid w-full max-w-[1760px] min-w-0 gap-4 pb-8">
        {query.isError && !data ? (
          <div className="rounded-[22px] border border-[var(--blue-100)] bg-white/95 p-6 backdrop-blur-md">
            <ErrorState
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : (
          <>
            {/* 1. Mission Control Hero Bento Row */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12">
              <div
                className="mon-rise min-w-0 md:col-span-6 xl:col-span-6"
                style={riseStyle()}
              >
                <MonitoringHeroDeck
                  data={data}
                  isFetching={query.isFetching}
                  isStale={query.isError && Boolean(data)}
                  refresh={refresh}
                  refreshOptions={REFRESH_OPTIONS.map((option) => ({
                    value: option.value,
                    label: t(
                      `monitoring.refresh.short${option.value === "off" ? "Off" : option.value}`,
                    ),
                  }))}
                  onChangeRefresh={(val) => setRefresh(val as RefreshValue)}
                  onRefreshNow={() => void query.refetch()}
                  onOpenTab={openTab}
                />
              </div>

              <div
                className="mon-rise min-w-0 md:col-span-3 xl:col-span-3"
                style={riseStyle()}
              >
                <ThroughputGaugeTile
                  data={data}
                  onOpenQueues={() => openTab("queues")}
                />
              </div>

              <div
                className="mon-rise min-w-0 md:col-span-3 xl:col-span-3"
                style={riseStyle()}
              >
                <MonitoringStatusAndPeopleStack
                  data={data}
                  onJumpIssue={openTab}
                />
              </div>
            </div>

            {/* 2. Interactive Telemetry Strip */}
            <div className="mon-rise min-w-0" style={riseStyle()}>
              <TopKpiRow
                data={data}
                onOpenTab={openTab}
                onOpenUsers={() => navigate("/admin/users")}
              />
            </div>

            {/* 3. Navigation Tabs */}
            <div className="mon-rise -mb-1 min-w-0" style={riseStyle()}>
              <Tabs
                label={t("monitoring.tabs.label")}
                active={tab}
                onChange={(key) => openTab(key as MonitoringTabKey)}
                items={[
                  { key: "overview", label: t("monitoring.tabs.overview") },
                  {
                    key: "queues",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <span>{t("monitoring.tabs.queues")}</span>
                        {data && (
                          <span
                            className={cn(
                              "rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums",
                              attentionQueuesCount > 0
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-ink-muted",
                            )}
                          >
                            {data.queues.length}
                          </span>
                        )}
                      </span>
                    ),
                  },
                  {
                    key: "security",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <span>{t("monitoring.tabs.security")}</span>
                        {securityTodayCount > 0 && (
                          <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-red-700">
                            {securityTodayCount}
                          </span>
                        )}
                      </span>
                    ),
                  },
                  {
                    key: "server",
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <span>{t("monitoring.tabs.server")}</span>
                        {serverIssues > 0 && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-amber-800">
                            {serverIssues}
                          </span>
                        )}
                      </span>
                    ),
                  },
                  { key: "assistant", label: t("monitoring.tabs.assistant") },
                ]}
              />
            </div>

            {/* Tab 1: Overview Bento Command */}
            {tab === "overview" && (
              <OverviewTab
                data={data}
                onOpen={openTab}
                onInspectQueue={inspectQueue}
              />
            )}

            {/* Tab 2: Background Queues & Throughput */}
            {tab === "queues" && (
              <div className="grid min-w-0 gap-4">
                <div className="grid min-w-0 gap-4 lg:grid-cols-12">
                  <QueueHealthDonut
                    data={data}
                    onOpenQueues={() => openTab("queues")}
                    className={cn(bentoCls, "lg:col-span-4")}
                  />
                  <QueueThroughputChart
                    data={data}
                    onInspectQueue={inspectQueue}
                    className="lg:col-span-8"
                  />
                </div>

                <div className="grid min-w-0 gap-4 lg:grid-cols-12">
                  <Panel
                    flush
                    className={cn(bentoCls, "min-w-0 lg:col-span-8")}
                    title={t("monitoring.queuesTitle")}
                    description={t("monitoring.queuesDescription")}
                  >
                    <QueueList
                      queues={data ? [...data.queues].sort(bySeverity) : undefined}
                      collapseOff
                      selectedKey={inspectedQueueKey}
                      onSelectedKeyChange={setInspectedQueueKey}
                    />
                    {data && !data.workersEnabled && (
                      <p className="mx-4 mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-ink-muted sm:mx-5">
                        {t("monitoring.queuesOffNote")}
                      </p>
                    )}
                    {data && (
                      <p className="mt-3 px-4 text-xs text-ink-subtle sm:px-5">
                        {t(
                          data.pronunciationEnabled
                            ? "monitoring.pronunciationOn"
                            : "monitoring.pronunciationOff",
                        )}
                      </p>
                    )}
                  </Panel>

                  <div className="min-w-0 lg:col-span-4">
                    <RecentFailures data={data} />
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: API server and database limits */}
            {tab === "server" && <ServerHealthTab data={data} />}

            {/* Tab 3: Security & Sign-Ins */}
            {tab === "security" && (
              <div className="grid min-w-0 gap-4">
                <SecurityCompareStrip data={data} />
                {/* Chart and donut share a row of similar height; the signal list gets its own full-width row so
                    neither column stretches a card into empty space. */}
                <div className="grid min-w-0 gap-4 lg:grid-cols-12">
                  <SignInChart
                    data={data}
                    className={cn(bentoCls, "min-w-0 lg:col-span-8")}
                  />
                  <SecurityMixDonut
                    data={data}
                    className={cn(bentoCls, "lg:col-span-4")}
                  />
                </div>
                <SecuritySignals data={data} />
              </div>
            )}

            {/* Tab 5: Academic AI assistant usage, quality and errors */}
            {tab === "assistant" && <AssistantReportTab />}
          </>
        )}
      </div>
    </>
  );
}

/** 4 interactive KPI cells aligned beneath the Mission Control Hero. */
function TopKpiRow({
  data,
  onOpenTab,
  onOpenUsers,
}: {
  data: SystemMonitoring | undefined;
  onOpenTab: (tab: MonitoringTabKey) => void;
  onOpenUsers: () => void;
}) {
  const { t } = useTranslation("admin");
  const waiting = data?.queues
    .filter((q) => q.key !== "googleCalendar" && q.key !== "sessionCleanup")
    .reduce((sum, q) => sum + q.waiting, 0);
  const failed = data?.queues.reduce((sum, q) => sum + q.failed24h, 0);
  const attention =
    data?.queues.filter((q) => needsAttention(q.status)).length ?? 0;

  return (
    <MetricBlock
      items={[
        {
          label: t("monitoring.metrics.database"),
          value: data ? (data.database.latencyMs ?? "—") : null,
          unit: data?.database.latencyMs !== null ? "ms" : undefined,
          icon: Database,
          iconTone:
            data?.database.status === "Critical"
              ? "danger"
              : data?.database.status === "Warning"
                ? "warning"
                : "success",
          note: data
            ? t(
                data.database.status === "Critical"
                  ? "monitoring.metrics.databaseDown"
                  : data.database.status === "Warning"
                    ? "monitoring.metrics.databaseSlow"
                    : "monitoring.metrics.databaseOk",
              )
            : undefined,
          noteTone:
            data?.database.status === "Critical"
              ? "danger"
              : data?.database.status === "Warning"
                ? "warning"
                : undefined,
        },
        {
          label: t("monitoring.metrics.waiting"),
          value: waiting ?? null,
          icon: Clock3,
          iconTone: attention > 0 ? "warning" : "brand",
          onClick: () => onOpenTab("queues"),
          note: data
            ? attention > 0
              ? t("monitoring.metrics.queuesAttention", { count: attention })
              : t("monitoring.metrics.queuesOk", { count: data.queues.length })
            : undefined,
          noteTone: attention > 0 ? "warning" : undefined,
        },
        {
          label: t("monitoring.metrics.failed"),
          value: failed ?? null,
          icon: Activity,
          iconTone: failed && failed > 0 ? "danger" : "brand",
          onClick: () => onOpenTab("queues"),
          note: data
            ? failed
              ? t("monitoring.metrics.seeQueues")
              : t("monitoring.metrics.noFailures")
            : undefined,
          noteTone: failed && failed > 0 ? "danger" : undefined,
        },
        {
          label: t("monitoring.metrics.people"),
          value: data ? data.people.activeUsers : null,
          icon: Users,
          iconTone:
            data && data.people.lockedAccounts > 0 ? "warning" : "brand",
          onClick: onOpenUsers,
          note: data
            ? data.people.lockedAccounts > 0
              ? `${t("monitoring.donuts.lockedAccounts")}: ${data.people.lockedAccounts}`
              : `${t("monitoring.donuts.pendingAccounts")}: ${data.people.pendingAccounts}`
            : undefined,
          noteTone:
            data && data.people.lockedAccounts > 0 ? "warning" : undefined,
        },
      ]}
    />
  );
}

/** Queue status distribution Donut with per-status queue drill-down. */
function QueueHealthDonut({
  data,
  onOpenQueues,
  className,
}: {
  data: SystemMonitoring | undefined;
  onOpenQueues?: () => void;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const order: MonitoringStatus[] = ["Critical", "Warning", "Healthy", "Off"];

  const segments: DonutSegment[] = data
    ? order
        .map((st) => {
          const matching = data.queues.filter((q) => q.status === st);
          if (matching.length === 0 && st === "Off") return null;
          return {
            key: st,
            label: t(`monitoring.status.${st}`),
            value: matching.length,
            color: QUEUE_STATUS_COLORS[st],
            actionLabel: onOpenQueues
              ? t("monitoring.donuts.openQueuesTab")
              : undefined,
            onAction: onOpenQueues,
            detailItems: matching.slice(0, 4).map((q) => ({
              id: q.key,
              label: t(`monitoring.queues.${q.key}.name`),
              sublabel: q.reason
                ? t(`monitoring.reasons.${q.reason}`, {
                    count: q.attention,
                    age: formatAge(q.oldestWaitingSeconds),
                  })
                : t(`monitoring.queues.${q.key}.short`),
              // Google Calendar's `waiting` is connected accounts, not jobs.
              value:
                q.key === "googleCalendar"
                  ? t("monitoring.hero.calendarLinked", { count: q.waiting })
                  : t("monitoring.donuts.queuesWaiting", { count: q.waiting }),
              tone:
                st === "Critical"
                  ? "danger"
                  : st === "Warning"
                    ? "warning"
                    : st === "Healthy"
                      ? "success"
                      : "neutral",
              onClick: onOpenQueues,
            })),
          } satisfies DonutSegment;
        })
        .filter(Boolean) as DonutSegment[]
    : [];

  return (
    <MonitoringDonutCard
      loading={!data}
      title={t("monitoring.donuts.queuesTitle")}
      description={t("monitoring.donuts.queuesDesc")}
      totalLabel={t("monitoring.donuts.queuesTotal")}
      segments={segments}
      inspectHint={t("monitoring.donuts.inspectHint")}
      closeLabel={t("monitoring.donuts.close")}
      className={className}
    />
  );
}

/** Active users by role Donut with direct directory drill-down. */
function RoleBreakdownDonut({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t } = useTranslation("admin");

  // Ties keep the school's usual role order, so which role gets its own slice is never arbitrary.
  const roleOrder = ["Student", "Mentor", "Coordinator", "HopeSchoolRepresentative", "Admin"];
  const rank = (role: string) => {
    const index = roleOrder.indexOf(role);
    return index < 0 ? roleOrder.length : index;
  };
  const entries = data
    ? Object.entries(data.people.activeByRole)
        .filter(([, count]) => typeof count === "number" && count > 0)
        .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0) || rank(a[0]) - rank(b[0]))
    : [];

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  const segments: DonutSegment[] = top3.map(([role, count], idx) => ({
    key: role,
    label: t(`monitoring.roles.${role}`, { defaultValue: role }),
    value: count ?? 0,
    color: ROLE_COLORS[idx % ROLE_COLORS.length],
    actionLabel: t("monitoring.donuts.openUsers"),
    // Locked and pending counts are system-wide, so they are not shown under one role.
    actionTo: `/admin/users?role=${encodeURIComponent(role)}`,
  }));

  if (rest.length === 1) {
    const [role, count] = rest[0];
    segments.push({
      key: role,
      label: t(`monitoring.roles.${role}`, { defaultValue: role }),
      value: count ?? 0,
      color: ROLE_COLORS[3],
      actionLabel: t("monitoring.donuts.openUsers"),
      actionTo: `/admin/users?role=${encodeURIComponent(role)}`,
    });
  } else if (rest.length > 1) {
    segments.push({
      key: "other",
      label: t("monitoring.donuts.roleOther"),
      value: rest.reduce((s, [, c]) => s + (c ?? 0), 0),
      color: ROLE_COLORS[3],
      actionLabel: t("monitoring.donuts.openUsers"),
      actionTo: "/admin/users",
      detailItems: rest.map(([role, count]) => ({
        id: role,
        label: t(`monitoring.roles.${role}`, { defaultValue: role }),
        value: count ?? 0,
        to: `/admin/users?role=${encodeURIComponent(role)}`,
      })),
    });
  }

  return (
    <MonitoringDonutCard
      loading={!data}
      title={t("monitoring.donuts.rolesTitle")}
      description={t("monitoring.donuts.rolesDesc")}
      totalLabel={t("monitoring.donuts.rolesTotal")}
      segments={segments}
      inspectHint={t("monitoring.donuts.inspectHint")}
      closeLabel={t("monitoring.donuts.close")}
      emptyTitle={t("monitoring.metrics.nobody")}
      className={className}
    />
  );
}

/** 7-day security signals Donut with Today vs Week breakdown & audit deep-links. */
function SecurityMixDonut({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t } = useTranslation("admin");

  const meta = [
    {
      key: "loginFailed",
      action: "Auth.LoginFailed",
      color: "#d97706",
      tone: "warning" as const,
    },
    {
      key: "accountLocked",
      action: "Auth.AccountLocked",
      color: "#f3703f",
      tone: "warning" as const,
    },
    {
      key: "tokenReuse",
      action: "Auth.RefreshTokenReuse",
      color: "#b93632",
      tone: "danger" as const,
    },
    {
      key: "passwordReset",
      action: "Auth.PasswordReset",
      color: "var(--chart-1)",
      tone: "neutral" as const,
    },
  ] as const;

  const segments: DonutSegment[] = data
    ? meta.map((m) => {
        const weekVal = data.security.week[m.key];
        const todayVal = data.security.today[m.key];
        return {
          key: m.key,
          label: t(`monitoring.security.rows.${m.key}`),
          value: weekVal,
          color: m.color,
          actionLabel: t("monitoring.security.openAudit"),
          actionTo: `/admin/audit?action=${encodeURIComponent(m.action)}&datePreset=7days`,
          detailItems: [
            {
              id: `${m.key}-today`,
              label: t("monitoring.donuts.todayCount"),
              value: todayVal,
              tone: todayVal > 0 ? m.tone : "neutral",
              to: `/admin/audit?action=${encodeURIComponent(m.action)}&datePreset=today`,
            },
            {
              id: `${m.key}-week`,
              label: t("monitoring.donuts.weekCount"),
              value: weekVal,
              tone: "neutral",
              to: `/admin/audit?action=${encodeURIComponent(m.action)}&datePreset=7days`,
            },
          ],
        };
      })
    : [];

  return (
    <MonitoringDonutCard
      loading={!data}
      title={t("monitoring.donuts.securityTitle")}
      description={t("monitoring.donuts.securityDesc")}
      totalLabel={t("monitoring.donuts.securityTotal")}
      segments={segments}
      inspectHint={t("monitoring.donuts.inspectHint")}
      closeLabel={t("monitoring.donuts.close")}
      emptyTitle={t("monitoring.donuts.securityEmpty")}
      emptyBody={t("monitoring.donuts.securityEmptyBody")}
      className={className}
    />
  );
}

/** Overview tab: Multi-chart command grid + Workload Balance + Attention + Failures. */
function OverviewTab({
  data,
  onOpen,
  onInspectQueue,
}: {
  data: SystemMonitoring | undefined;
  onOpen: (tab: MonitoringTabKey) => void;
  onInspectQueue: (queueKey: MonitoringQueueKey) => void;
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <QueueHealthDonut
          data={data}
          onOpenQueues={() => onOpen("queues")}
          className={cn(bentoCls, "lg:col-span-4")}
        />
        <RoleBreakdownDonut
          data={data}
          className={cn(bentoCls, "lg:col-span-4")}
        />
        <QueueWorkloadCard
          data={data}
          onSelectQueue={onInspectQueue}
          className="lg:col-span-4"
        />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <SignInChart
          data={data}
          className={cn(bentoCls, "min-w-0 lg:col-span-8")}
        />
        <SecurityMixDonut
          data={data}
          className={cn(bentoCls, "lg:col-span-4")}
        />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6">
          <AttentionPanel data={data} onOpen={onOpen} />
        </div>
        <div className="min-w-0 lg:col-span-6">
          <RecentFailures data={data} />
        </div>
      </div>
    </div>
  );
}

function AttentionPanel({
  data,
  onOpen,
}: {
  data: SystemMonitoring | undefined;
  onOpen: (tab: MonitoringTabKey) => void;
}) {
  const { t } = useTranslation("admin");
  const items: {
    key: string;
    icon: typeof Wallet;
    tone: "warning" | "danger";
    title: string;
    detail: string;
    tab: MonitoringTabKey;
  }[] = [];

  if (data) {
    if (needsAttention(data.server.status)) {
      items.push({
        key: "server",
        icon: ServerCog,
        tone: data.server.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.server.title"),
        detail: serverReason(data),
        tab: "server",
      });
    }
    if (needsAttention(data.database.status)) {
      items.push({
        key: "database",
        icon: Database,
        tone: data.database.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.server.databaseTitle"),
        detail: databaseReason(data.database) ?? t(`monitoring.status.${data.database.status}`),
        tab: "server",
      });
    }
    for (const worker of [...data.workers]
      .sort(bySeverity)
      .filter((w) => needsAttention(w.status))) {
      items.push({
        key: `worker-${worker.key}`,
        icon: HeartPulse,
        tone: worker.status === "Critical" ? "danger" : "warning",
        title: workerName(worker.key),
        detail: workerReason(worker) ?? t(`monitoring.status.${worker.status}`),
        tab: "server",
      });
    }
    if (needsAttention(data.ai.status)) {
      items.push({
        key: "ai",
        icon: BrainCircuit,
        tone: data.ai.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.ai.title"),
        detail: aiReason(data.ai),
        tab: "server",
      });
    }
    for (const queue of [...data.queues]
      .sort(bySeverity)
      .filter((q) => needsAttention(q.status))) {
      items.push({
        key: queue.key,
        icon: QUEUE_ICONS[queue.key],
        tone: queue.status === "Critical" ? "danger" : "warning",
        title: t(`monitoring.queues.${queue.key}.name`),
        detail: queue.reason
          ? t(`monitoring.reasons.${queue.reason}`, {
              count: queue.attention,
              age: formatAge(queue.oldestWaitingSeconds),
            })
          : t(`monitoring.status.${queue.status}`),
        tab: "queues",
      });
    }
    if (needsAttention(data.security.status)) {
      items.push({
        key: "security",
        icon: ShieldAlert,
        tone: data.security.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.security.title"),
        detail: t("monitoring.attention.security", {
          failed: data.security.today.loginFailed,
          reuse: data.security.today.tokenReuse,
        }),
        tab: "security",
      });
    }
  }

  return (
    <Panel
      flush
      className={cn(bentoCls, "h-full")}
      title={t("monitoring.attention.title")}
      description={t("monitoring.attention.description")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-4 px-4 sm:px-5">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-3 w-2/3" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center sm:px-5">
          <span className="grid size-12 place-items-center rounded-2xl bg-[radial-gradient(circle_at_35%_30%,#fff,#e5f5ec_50%,#a7f3d0)] text-emerald-700 shadow-xs">
            <STATUS_META.Healthy.icon size={22} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">
            {t("monitoring.attention.emptyTitle")}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {t("monitoring.attention.emptyBody")}
          </p>
        </div>
      ) : (
        <ul className="px-2 sm:px-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onOpen(item.tab)}
                  className="group flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--blue-50)]/70"
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none",
                      item.tone === "danger"
                        ? "bg-red-50 text-red-700"
                        : "bg-[var(--orange-100)] text-[var(--orange-700)]",
                    )}
                  >
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {item.title}
                    </span>
                    <span className="block truncate text-xs text-ink-subtle">
                      {item.detail}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700 motion-reduce:transition-none"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
