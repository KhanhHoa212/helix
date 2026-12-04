import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import type {
  MonitoringQueueKey,
  MonitoringStatus,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { classAssistantKeys } from "@/features/class-assistant/api/classAssistantKeys";
import { useSystemMonitoring } from "@/features/admin/hooks/useSystemMonitoring";
import {
  AssistantReportTab,
  LoadFailed,
} from "@/features/admin/components/monitoring/AssistantReportTab";
import { AdminOverviewBento } from "@/features/admin/components/monitoring/bento/AdminOverviewBento";
import {
  BentoHeader,
  BentoSkeleton,
  BentoStyles,
  BentoSwitch,
  RefreshButton,
  StatusPill,
  bentoCard,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import {
  Panel,
  RecentFailures,
  Segmented,
  SecuritySignals,
  SignInChart,
} from "@/features/admin/components/monitoring/MonitoringBlocks";
import {
  QueueThroughputChart,
  SecurityCompareStrip,
  type MonitoringTabKey,
} from "@/features/admin/components/monitoring/MonitoringCockpitTiles";
import {
  MonitoringDonutCard,
  type DonutSegment,
} from "@/features/admin/components/monitoring/MonitoringDonutCard";
import { QueueList } from "@/features/admin/components/monitoring/QueueList";
import { ServerHealthTab } from "@/features/admin/components/monitoring/ServerHealth";
import {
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

const TABS: readonly MonitoringTabKey[] = [
  "overview",
  "queues",
  "security",
  "server",
  "assistant",
];

const QUEUE_STATUS_COLORS: Record<MonitoringStatus, string> = {
  Healthy: "#16a34a",
  Warning: "#d97706",
  Critical: "#b93632",
  Off: "#94a3b8",
  Unknown: "#cbd5e1",
};

const bentoCls = "rounded-2xl";

/**
 * Admin system monitoring: a bento header (overall status, sections, refresh) over five sections. The overview is the
 * telemetry bento (health, sign-ins of 7 days, one row per part of the system, parts by status); queues, security,
 * server and the AI assistant keep their own detail views.
 */
export default function SystemMonitoringPage() {
  const { t } = useTranslation("admin");
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: MonitoringTabKey =
    TABS.find((key) => key === requested) ?? "overview";
  const [refresh, setRefresh] = useState<RefreshValue>("60");
  const [inspectedQueueKey, setInspectedQueueKey] = useState<string | null>(
    null,
  );

  const refreshMs =
    REFRESH_OPTIONS.find((o) => o.value === refresh)?.ms ?? false;
  const query = useSystemMonitoring(tab === "assistant" ? false : refreshMs);
  const data = query.data;

  const refreshActiveTab = () => {
    void query.refetch();
    if (tab === "assistant") {
      void queryClient.invalidateQueries({ queryKey: classAssistantKeys.all });
    }
  };

  const openTab = (key: MonitoringTabKey) =>
    setParams(key === "overview" ? {} : { tab: key }, { replace: true });

  const inspectQueue = (queueKey: MonitoringQueueKey) => {
    setInspectedQueueKey(queueKey);
    openTab("queues");
  };

  const overallLabel = (current: SystemMonitoring) => {
    const parts = [
      current.server.status,
      current.database.status,
      current.ai.status,
      current.security.status,
      ...current.workers.map((w) => w.status),
      ...current.queues.map((q) => q.status),
    ];
    const counted = parts.filter((p) => p !== "Off" && p !== "Unknown");
    const critical = parts.filter((p) => p === "Critical").length;
    const warnings = parts.filter((p) => p === "Warning").length;
    const verdict =
      critical && warnings
        ? t("monitoring.strip.criticalAndWarning", {
            count: critical,
            warnings,
          })
        : critical
          ? t("monitoring.strip.critical", { count: critical })
          : warnings
            ? t("monitoring.strip.warning", { count: warnings })
            : t("monitoring.strip.healthy");
    return counted.length
      ? t("monitoring.bento.pill", {
          pct: Math.round(
            (counted.filter((p) => p === "Healthy").length / counted.length) *
              100,
          ),
          verdict,
        })
      : verdict;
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

  return (
    <>
      <BentoStyles />

      <div
        data-admin-monitoring
        className="mx-auto grid w-full max-w-[1760px] min-w-0 gap-4 pb-8"
      >
        <BentoHeader
          pill={
            <StatusPill
              status={data?.overall ?? "Unknown"}
              pulse={needsAttention(data?.overall ?? "Unknown")}
              label={
                data ? overallLabel(data) : t("monitoring.bento.pillLoading")
              }
            />
          }
          title={t("monitoring.title")}
          subtitle={t("monitoring.description")}
          action={
            <RefreshButton
              label={t("monitoring.refresh.now")}
              busy={query.isFetching}
              onClick={refreshActiveTab}
            />
          }
        >
          <BentoSwitch
            label={t("monitoring.tabs.label")}
            value={tab}
            onChange={(key) => openTab(key as MonitoringTabKey)}
            options={[
              { value: "overview", label: t("monitoring.tabs.overview") },
              {
                value: "queues",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{t("monitoring.tabs.queues")}</span>
                    {attentionQueuesCount > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums text-amber-700">
                        {attentionQueuesCount}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                value: "security",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{t("monitoring.tabs.security")}</span>
                    {securityTodayCount > 0 && (
                      <span
                        className={cn(
                          "text-[11px] font-semibold tabular-nums",
                          data?.security.status === "Critical"
                            ? "text-red-700"
                            : data?.security.status === "Warning"
                              ? "text-amber-700"
                              : "text-ink-subtle",
                        )}
                      >
                        {securityTodayCount}
                      </span>
                    )}
                  </span>
                ),
              },
              {
                value: "server",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{t("monitoring.tabs.server")}</span>
                    {serverIssues > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums text-amber-700">
                        {serverIssues}
                      </span>
                    )}
                  </span>
                ),
              },
              { value: "assistant", label: t("monitoring.tabs.assistant") },
            ]}
          />
          {tab !== "assistant" && (
            <Segmented
              value={refresh}
              onChange={(value) => setRefresh(value as RefreshValue)}
              label={t("monitoring.refresh.label")}
              options={REFRESH_OPTIONS.map((option) => ({
                value: option.value,
                label: t(
                  `monitoring.refresh.short${option.value === "off" ? "Off" : option.value}`,
                ),
              }))}
            />
          )}
        </BentoHeader>

        <div key={tab} className="bento-panel-enter grid min-w-0 gap-4">
          {tab === "assistant" ? (
            <AssistantReportTab />
          ) : query.isError && !data ? (
            <LoadFailed
              title={t("monitoring.bento.loadFailed")}
              retrying={query.isFetching}
              onRetry={() => void query.refetch()}
              className={cn(bentoCard, "p-5")}
            />
          ) : (
            <>
              {/* Tab 1: Overview Bento Command */}
              {tab === "overview" &&
                (data ? (
                  <AdminOverviewBento
                    data={data}
                    isStale={query.isError}
                    refreshLabel={
                      refresh === "off"
                        ? null
                        : t(`monitoring.refresh.short${refresh}`)
                    }
                    onOpen={openTab}
                  />
                ) : (
                  <BentoSkeleton />
                ))}

              {/* Tab 2: Background Queues & Throughput */}
              {tab === "queues" && (
                <div className="grid min-w-0 gap-4">
                  <div className="grid min-w-0 gap-4 lg:grid-cols-12">
                    <QueueHealthDonut
                      data={data}
                      onInspectQueue={inspectQueue}
                      className={cn(bentoCls, "lg:col-span-4")}
                    />
                    <QueueThroughputChart
                      data={data}
                      onInspectQueue={inspectQueue}
                      className="lg:col-span-8"
                    />
                  </div>

                  <div className="grid min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
                    <Panel
                      flush
                      className={cn(bentoCls, "min-w-0 lg:col-span-8")}
                      title={t("monitoring.queuesTitle")}
                      description={t("monitoring.queuesDescription")}
                    >
                      <QueueList
                        queues={
                          data ? [...data.queues].sort(bySeverity) : undefined
                        }
                        collapseOff
                        selectedKey={inspectedQueueKey}
                        onSelectedKeyChange={setInspectedQueueKey}
                      />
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
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Queue status distribution Donut with per-status queue drill-down. */
function QueueHealthDonut({
  data,
  onInspectQueue,
  className,
}: {
  data: SystemMonitoring | undefined;
  onInspectQueue: (key: MonitoringQueueKey) => void;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const order: MonitoringStatus[] = ["Critical", "Warning", "Healthy", "Off"];

  const segments: DonutSegment[] = data
    ? (order
        .map((st) => {
          const matching = data.queues.filter((q) => q.status === st);
          if (matching.length === 0 && st === "Off") return null;
          return {
            key: st,
            label: t(`monitoring.status.${st}`),
            value: matching.length,
            color: QUEUE_STATUS_COLORS[st],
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
              onClick: () => onInspectQueue(q.key),
            })),
          } satisfies DonutSegment;
        })
        .filter(Boolean) as DonutSegment[])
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
