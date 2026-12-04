import {
  Activity,
  Ban,
  Database,
  Route,
  ServerCog,
  Timer,
  TriangleAlert,
} from "lucide-react";
import type {
  MonitoringDatabase,
  MonitoringStatus,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { MetricBlock } from "./MetricBlock";
import { Panel } from "./MonitoringBlocks";
import { GeminiPanel, WorkersPanel } from "./WorkerAndAiHealth";
import {
  STATUS_META,
  Skeleton,
  StatusLabel,
  formatAge,
  formatWhen,
  needsAttention,
  tr,
} from "./monitoringUi";

const text = (key: string, options?: Record<string, unknown>) =>
  tr(`admin:${key}`, options);

const panelCls = "";

/** Fill colour of a usage bar: only the limit the backend flagged takes its status colour. */
const BAR_TONE: Record<MonitoringStatus, string> = {
  Critical: "bg-red-500",
  Warning: "bg-amber-500",
  Healthy: "bg-brand-500",
  Off: "bg-slate-300",
  Unknown: "bg-slate-300",
};

function percent(used: number, limit: number) {
  return limit > 0 ? Math.round((used / limit) * 100) : 0;
}

function formatBytes(bytes: number, language: string) {
  const locale = language.startsWith("vi") ? "vi-VN" : "en-GB";
  const mb = bytes / (1024 * 1024);
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return mb >= 1024
    ? `${format.format(mb / 1024)} GB`
    : `${format.format(mb)} MB`;
}

/** The sentence under the server's status: what pushed it out of Healthy, or that nothing did. */
export function serverReason(data: SystemMonitoring) {
  const t = text;
  const { requests, reason } = data.server;
  const minutes = requests.windowMinutes;
  if (reason === "errors" || requests.serverErrors > 0)
    return t("monitoring.server.reasons.errors", {
      count: requests.serverErrors,
      minutes,
    });
  if (reason === "slow")
    return t("monitoring.server.reasons.slow", {
      count: requests.slow,
      minutes,
    });
  if (reason === "rateLimited")
    return t("monitoring.server.reasons.rateLimited", {
      count: requests.rateLimited,
    });
  return t("monitoring.server.reasons.healthy", { minutes });
}

/** The sentence under the database's status, or null while it is healthy. */
export function databaseReason(database: MonitoringDatabase) {
  const t = text;
  if (database.status === "Critical" && database.sizeBytes === null)
    return t("monitoring.server.databaseUnavailable");
  if (
    database.reason === "size" &&
    database.sizeBytes !== null &&
    database.sizeLimitBytes
  )
    return t("monitoring.server.dbReasons.size", {
      percent: percent(database.sizeBytes, database.sizeLimitBytes),
    });
  if (
    database.reason === "connections" &&
    database.connections !== null &&
    database.connectionLimit
  )
    return t("monitoring.server.dbReasons.connections", {
      percent: percent(database.connections, database.connectionLimit),
    });
  if (database.reason === "slow") return t("monitoring.server.dbReasons.slow");
  return null;
}

/**
 * The "Server" tab: the API process itself (build, uptime, recent requests and the endpoints that failed),
 * its background workers and its Gemini calls, and the database's own limits (speed, size against the plan, connections against what it accepts).
 */
export function ServerHealthTab({
  data,
}: {
  data: SystemMonitoring | undefined;
}) {
  const { t, i18n } = useTranslation("admin");
  const requests = data?.server.requests;
  const number = (value: number) => value.toLocaleString(i18n.language);
  const minutes = requests?.windowMinutes ?? 15;

  return (
    <div className="grid min-w-0 gap-4">
      <MetricBlock
        items={[
          {
            label: t("monitoring.server.requestsLabel", { minutes }),
            value: requests ? number(requests.total) : null,
            icon: Activity,
            note:
              requests && requests.total === 0
                ? t("monitoring.server.noRequests")
                : undefined,
          },
          {
            label: t("monitoring.server.errorsLabel"),
            value: requests ? number(requests.serverErrors) : null,
            icon: TriangleAlert,
            iconTone:
              requests && requests.serverErrors > 0 ? "danger" : "success",
            note: requests
              ? requests.serverErrors > 0
                ? t("monitoring.server.errorsWarn")
                : t("monitoring.server.errorsNone")
              : undefined,
            noteTone:
              data && data.server.reason === "errors"
                ? data.server.status === "Critical"
                  ? "danger"
                  : "warning"
                : requests && requests.serverErrors === 0
                  ? "success"
                  : undefined,
          },
          {
            label: t("monitoring.server.slowLabel"),
            value: requests ? number(requests.slow) : null,
            icon: Timer,
            iconTone: data?.server.reason === "slow" ? "warning" : "brand",
            note:
              requests && requests.total > 0
                ? t("monitoring.server.slowShare", {
                    percent: percent(requests.slow, requests.total),
                  })
                : undefined,
            noteTone: data?.server.reason === "slow" ? "warning" : undefined,
          },
          {
            label: t("monitoring.server.rateLimitedLabel"),
            value: requests ? number(requests.rateLimited) : null,
            icon: Ban,
            iconTone:
              data?.server.reason === "rateLimited" ? "warning" : "brand",
            note: t("monitoring.server.rateLimitedNote"),
            noteTone:
              data?.server.reason === "rateLimited" ? "warning" : undefined,
          },
        ]}
      />

      <div className="grid min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
        <ServerInfoPanel data={data} className="lg:col-span-5" />
        <ErrorRoutesPanel data={data} className="lg:col-span-7" />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
        <WorkersPanel data={data} className="lg:col-span-7" />
        <GeminiPanel data={data} className="lg:col-span-5" />
      </div>

      <DatabasePanel data={data} />
    </div>
  );
}

function ServerInfoPanel({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const server = data?.server;
  const uptimeSeconds =
    data && server
      ? Math.max(
          0,
          Math.round(
            (new Date(data.checkedAt).getTime() -
              new Date(server.startedAt).getTime()) /
              1000,
          ),
        )
      : null;

  return (
    <Panel
      className={cn(panelCls, className)}
      title={
        <span className="inline-flex items-center gap-2">
          <ServerCog size={17} aria-hidden="true" className="text-brand-700" />
          {t("monitoring.server.title")}
        </span>
      }
      description={t("monitoring.server.description")}
      action={
        server ? (
          <StatusLabel
            status={server.status}
            label={t(`monitoring.status.${server.status}`)}
            className="text-sm"
          />
        ) : undefined
      }
    >
      {!data || !server ? (
        <div aria-busy="true" className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-4 w-3/4" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <p
            className={cn(
              "text-sm",
              needsAttention(server.status)
                ? STATUS_META[server.status].text
                : "text-ink-muted",
            )}
          >
            {serverReason(data)}
          </p>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
            <dt className="text-ink-muted">{t("monitoring.server.version")}</dt>
            <dd className="min-w-0 font-medium text-ink">{server.version}</dd>

            <dt className="text-ink-muted">{t("monitoring.server.commit")}</dt>
            <dd className="min-w-0">
              {server.commit ? (
                <code
                  title={server.commit}
                  className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-ink"
                >
                  {server.commit.slice(0, 7)}
                </code>
              ) : (
                <span className="text-ink-subtle">
                  {t("monitoring.server.commitUnknown")}
                </span>
              )}
            </dd>

            <dt className="text-ink-muted">
              {t("monitoring.server.environment")}
            </dt>
            <dd className="min-w-0 font-medium text-ink">
              {server.environment}
            </dd>

            <dt className="text-ink-muted">
              {t("monitoring.server.startedAt")}
            </dt>
            <dd className="min-w-0 text-ink">
              <time dateTime={server.startedAt} className="font-medium">
                {formatWhen(server.startedAt, i18n.language)}
              </time>
              <span className="block text-xs text-ink-subtle">
                {t("monitoring.server.uptime", {
                  age: formatAge(uptimeSeconds),
                })}
              </span>
            </dd>

            <dt className="text-ink-muted">
              {t("monitoring.server.errorsSinceStart")}
            </dt>
            <dd className="min-w-0 text-ink">
              <span className="font-medium tabular-nums">
                {server.requests.serverErrorsSinceStart.toLocaleString(
                  i18n.language,
                )}
              </span>
              {server.requests.lastServerErrorAt && (
                <span className="block text-xs text-ink-subtle">
                  {t("monitoring.server.lastError", {
                    when: formatWhen(
                      server.requests.lastServerErrorAt,
                      i18n.language,
                    ),
                  })}
                </span>
              )}
            </dd>
          </dl>

          <p className="text-xs text-ink-subtle">
            {t("monitoring.server.threshold")}
          </p>
        </div>
      )}
    </Panel>
  );
}

function ErrorRoutesPanel({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const requests = data?.server.requests;
  const minutes = requests?.windowMinutes ?? 15;
  const top = requests?.topErrorRoutes ?? [];
  const most = top.reduce((max, route) => Math.max(max, route.count), 0);

  return (
    <Panel
      className={cn(panelCls, className)}
      title={
        <span className="inline-flex items-center gap-2">
          <Route size={17} aria-hidden="true" className="text-brand-700" />
          {t("monitoring.server.routesTitle")}
        </span>
      }
      description={t("monitoring.server.routesDescription", { minutes })}
    >
      {!requests ? (
        <div aria-busy="true" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : top.length === 0 ? (
        <div className="flex min-h-[11rem] flex-col items-center justify-center py-4 text-center">
          <span className="grid size-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
            <STATUS_META.Healthy.icon size={20} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm text-ink-muted">
            {t("monitoring.server.routesEmpty", { minutes })}
          </p>
        </div>
      ) : (
        <ol className="space-y-3">
          {top.map((route) => (
            <li key={route.route} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <code
                  className="min-w-0 truncate text-sm font-medium text-ink"
                  title={route.route}
                >
                  {route.route}
                </code>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-red-700">
                  {t("monitoring.server.routeCount", { count: route.count })}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-red-50"
              >
                <div
                  className="h-full rounded-full bg-red-400"
                  style={{
                    width: `${most > 0 ? Math.max(6, (route.count / most) * 100) : 0}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function DatabasePanel({ data }: { data: SystemMonitoring | undefined }) {
  const { t, i18n } = useTranslation("admin");
  const database = data?.database;
  const reason = database ? databaseReason(database) : null;

  return (
    <Panel
      className={panelCls}
      title={
        <span className="inline-flex items-center gap-2">
          <Database size={17} aria-hidden="true" className="text-brand-700" />
          {t("monitoring.server.databaseTitle")}
        </span>
      }
      description={t("monitoring.server.databaseDescription")}
      action={
        database ? (
          <StatusLabel
            status={database.status}
            label={t(`monitoring.status.${database.status}`)}
            className="text-sm"
          />
        ) : undefined
      }
    >
      {!database ? (
        <div aria-busy="true" className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {reason && (
            <p className={cn("text-sm", STATUS_META[database.status].text)}>
              {reason}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-line p-4">
              <p className="text-xs font-medium text-ink-muted">
                {t("monitoring.server.latency")}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
                {database.latencyMs !== null
                  ? `${database.latencyMs.toLocaleString(i18n.language)} ms`
                  : "—"}
              </p>
              <p
                className={cn(
                  "mt-1 text-xs",
                  database.reason === "slow"
                    ? STATUS_META[database.status].text
                    : "text-ink-subtle",
                )}
              >
                {t("monitoring.server.latencyNote")}
              </p>
            </div>

            <UsageCell
              label={t("monitoring.server.size")}
              used={database.sizeBytes}
              limit={database.sizeLimitBytes}
              tone={database.reason === "size" ? database.status : "Healthy"}
              format={(value) => formatBytes(value, i18n.language)}
              noLimit={t("monitoring.server.sizeNoLimit")}
            />

            <UsageCell
              label={t("monitoring.server.connections")}
              used={database.connections}
              limit={database.connectionLimit}
              tone={
                database.reason === "connections" ? database.status : "Healthy"
              }
              format={(value) => value.toLocaleString(i18n.language)}
            />
          </div>
          <p className="text-xs text-ink-subtle">
            {t("monitoring.server.databaseThreshold")}
          </p>
        </div>
      )}
    </Panel>
  );
}

/** One limit of the database: the value against its limit, written out and drawn as a bar. */
function UsageCell({
  label,
  used,
  limit,
  tone,
  format,
  noLimit,
}: {
  label: string;
  used: number | null;
  limit: number | null;
  tone: MonitoringStatus;
  format: (value: number) => string;
  noLimit?: string;
}) {
  const { t } = useTranslation("admin");
  const share =
    used !== null && limit ? Math.min(100, percent(used, limit)) : null;

  return (
    <div className="rounded-2xl border border-line p-4">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      {used === null ? (
        <p className="mt-1 text-xl font-semibold text-ink">—</p>
      ) : (
        <p className="mt-1 text-xl font-semibold tabular-nums text-ink">
          {limit
            ? t("monitoring.server.sizeOf", {
                used: format(used),
                limit: format(limit),
              })
            : format(used)}
        </p>
      )}
      {share !== null ? (
        <>
          <div
            role="meter"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
            aria-valuetext={t("monitoring.server.percentUsed", {
              percent: share,
            })}
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={cn("h-full rounded-full", BAR_TONE[tone])}
              style={{ width: `${Math.max(2, share)}%` }}
            />
          </div>
          <p
            className={cn(
              "mt-1 text-xs",
              needsAttention(tone) ? STATUS_META[tone].text : "text-ink-subtle",
            )}
          >
            {t("monitoring.server.percentUsed", { percent: share })}
          </p>
        </>
      ) : (
        noLimit &&
        used !== null && (
          <p className="mt-1 text-xs text-ink-subtle">{noLimit}</p>
        )
      )}
    </div>
  );
}
