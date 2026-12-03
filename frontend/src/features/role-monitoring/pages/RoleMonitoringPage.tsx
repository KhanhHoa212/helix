import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Clock3, RefreshCw } from "lucide-react";
import { ErrorState } from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import type { UserRole } from "@/features/auth/types";
import { MetricBlock } from "@/features/admin/components/monitoring/MetricBlock";
import {
  Panel,
  Segmented,
} from "@/features/admin/components/monitoring/MonitoringBlocks";
import { monitorTile } from "@/features/admin/components/monitoring/MonitoringCockpitTiles";
import {
  STATUS_META,
  Skeleton,
  StatusLabel,
  bySeverity,
  formatAge,
  formatClock,
  formatWhen,
  needsAttention,
  tr,
} from "@/features/admin/components/monitoring/monitoringUi";
import type {
  RoleMonitoring,
  RoleMonitoringItem,
  RoleMonitoringRole,
} from "@/features/role-monitoring/api/roleMonitoringApi";
import { useRoleMonitoring } from "@/features/role-monitoring/hooks/useRoleMonitoring";
import {
  REASON_COUNT,
  ROLE_CONFIG,
  type RoleItemConfig,
} from "@/features/role-monitoring/roleMonitoringConfig";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

const REFRESH_OPTIONS = [
  { value: "off", ms: false },
  { value: "30", ms: 30_000 },
  { value: "60", ms: 60_000 },
  { value: "300", ms: 300_000 },
] as const;
type RefreshValue = (typeof REFRESH_OPTIONS)[number]["value"];

const AUTH_ROLE: Partial<Record<UserRole, RoleMonitoringRole>> = {
  Coordinator: "coordinator",
  Mentor: "mentor",
  Student: "student",
  HopeSchoolRepresentative: "hopeSchool",
};

const CALENDAR_REASONS = new Set([
  "notConfigured",
  "notConnected",
  "reconnect",
  "syncError",
  "syncLate",
]);

/** A time line next to these would contradict the sentence (an old sync under "not connected", a job time while it is off). */
const NO_TIME_REASONS = new Set(["workersOff", "notConfigured", "notConnected"]);

const panelCls = "rounded-[22px] border-[var(--blue-100)]";
const text = (key: string, options?: Record<string, unknown>) =>
  tr(`admin:taskMonitoring.${key}`, options);

function secondsBetween(earlier: string, later: string) {
  return Math.max(
    0,
    Math.round(
      (new Date(later).getTime() - new Date(earlier).getTime()) / 1000,
    ),
  );
}

/** The values every sentence of an item may use: its counts, and its time both as an age and as a clock time. */
function sentenceValues(
  item: RoleMonitoringItem,
  checkedAt: string,
  language: string,
) {
  return {
    waiting: item.waiting,
    attention: item.attention,
    failed: item.failed,
    done: item.done,
    stuck: item.stuck,
    age: item.at ? formatAge(secondsBetween(item.at, checkedAt)) : "—",
    when: item.at ? formatWhen(item.at, language) : "—",
  };
}

/** One sentence that says why the item has its status, or what "fine" means for it. */
export function itemSentence(
  item: RoleMonitoringItem,
  config: RoleItemConfig,
  checkedAt: string,
  language: string,
) {
  const values = sentenceValues(item, checkedAt, language);
  if (item.reason === "workersOff") return text("workersOff");
  if (item.reason && CALENDAR_REASONS.has(item.reason))
    return text(`items.googleCalendar.reasons.${item.reason}`, values);
  if (item.reason) {
    const field = REASON_COUNT[item.reason];
    return text(`items.${config.copy}.reasons.${item.reason}`, {
      ...values,
      count: field ? item[field] : 0,
    });
  }
  return text(`items.${config.copy}.healthy`, values);
}

/**
 * "Task monitoring" for coordinators, mentors, students and Hope School: the functions each role uses, built from the
 * same blocks as the admin system page (hero with refresh, four metrics, a list with status words, an attention panel)
 * so the two read alike. Every number is the signed-in account's own data.
 */
export default function RoleMonitoringPage() {
  const { t } = useTranslation("admin");
  const { role: authRole } = useAuth();
  const [refresh, setRefresh] = useState<RefreshValue>("60");
  const refreshMs =
    REFRESH_OPTIONS.find((option) => option.value === refresh)?.ms ?? false;
  const query = useRoleMonitoring(refreshMs);
  const data = query.data;
  const role =
    data?.role ?? (authRole ? AUTH_ROLE[authRole] : undefined) ?? "mentor";

  return (
    <div
      className="mx-auto grid w-full max-w-[1760px] min-w-0 gap-4 pb-8"
      data-role-monitoring={role}
    >
      {query.isError && !data ? (
        <div className="rounded-[22px] border border-[var(--blue-100)] bg-white/95 p-6 backdrop-blur-md">
          <ErrorState
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : (
        <>
          <RoleHero
            role={role}
            data={data}
            isFetching={query.isFetching}
            isStale={query.isError && Boolean(data)}
            refresh={refresh}
            onChangeRefresh={setRefresh}
            onRefreshNow={() => void query.refetch()}
          />

          <RoleMetrics role={role} data={data} />

          <div className="grid min-w-0 gap-4 lg:grid-cols-12">
            <TaskList role={role} data={data} className="lg:col-span-8" />
            <AttentionList role={role} data={data} className="lg:col-span-4" />
          </div>

          <p className="px-1 text-xs text-ink-subtle">
            {t(`taskMonitoring.thresholds.${role}`)}
          </p>
        </>
      )}
    </div>
  );
}

function RoleHero({
  role,
  data,
  isFetching,
  isStale,
  refresh,
  onChangeRefresh,
  onRefreshNow,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring | undefined;
  isFetching: boolean;
  isStale: boolean;
  refresh: RefreshValue;
  onChangeRefresh: (value: RefreshValue) => void;
  onRefreshNow: () => void;
}) {
  const { t, i18n } = useTranslation("admin");
  const navigate = useNavigate();
  const config = ROLE_CONFIG[role];
  const status = data?.overall ?? "Unknown";
  const flagged =
    data?.items.filter((item) => needsAttention(item.status)) ?? [];
  const critical = flagged.filter((item) => item.status === "Critical").length;
  const verdict = !data
    ? t("taskMonitoring.verdict.unknown")
    : status === "Critical"
      ? t("taskMonitoring.verdict.critical", { count: critical })
      : status === "Warning"
        ? t("taskMonitoring.verdict.warning", { count: flagged.length })
        : status === "Healthy"
          ? t("taskMonitoring.verdict.healthy")
          : t("taskMonitoring.verdict.unknown");
  const accent =
    status === "Critical"
      ? "text-red-700"
      : status === "Warning"
        ? "text-[var(--orange-700)]"
        : "text-brand-600";
  const dot = STATUS_META[status].dot;
  const items = data?.items ?? [];

  return (
    <section
      className={cn(
        monitorTile,
        "dashboard-hero-surface flex flex-col overflow-hidden",
      )}
    >
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 flex items-center gap-2 text-xs font-semibold tracking-wide text-brand-700">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className={cn(
                  "absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping",
                  dot,
                )}
              />
              <span
                className={cn(
                  "relative inline-flex h-2.5 w-2.5 rounded-full",
                  dot,
                )}
              />
            </span>
            <span>{t(`taskMonitoring.eyebrow.${role}`)}</span>
          </p>
          {data && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--blue-100)] bg-white/90 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-ink-muted">
              <Clock3 size={12} className="text-brand-600" aria-hidden="true" />
              <span>
                {t(
                  isStale
                    ? "monitoring.strip.stale"
                    : "monitoring.strip.updated",
                  {
                    time: formatClock(data.checkedAt, i18n.language),
                  },
                )}
              </span>
            </span>
          )}
        </div>

        <h1 className="m-0 mt-2 text-[clamp(1.45rem,2.1vw,2rem)] font-extrabold leading-[1.15] tracking-tight text-[var(--blue-950)]">
          <span className={accent}>{verdict}</span>
        </h1>
        <p className="m-0 mt-1.5 max-w-[44rem] text-sm leading-relaxed text-ink-muted">
          {t(`taskMonitoring.subtitle.${role}`)}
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
              className={cn(
                isFetching && "animate-spin motion-reduce:animate-none",
              )}
            />
            <span>{t("monitoring.refresh.now")}</span>
          </button>
          <Segmented
            value={refresh}
            onChange={onChangeRefresh}
            label={t("monitoring.refresh.label")}
            options={REFRESH_OPTIONS.map((option) => ({
              value: option.value,
              label: t(
                `monitoring.refresh.short${option.value === "off" ? "Off" : option.value}`,
              ),
            }))}
          />
        </div>
      </div>

      <nav
        aria-label={t("taskMonitoring.nodesLabel")}
        className="border-t border-[var(--blue-100)] bg-slate-50/80 px-4 py-3 sm:px-6"
      >
        <p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
          {t("taskMonitoring.nodesLabel")}
        </p>
        <div
          className={cn(
            "grid grid-cols-2 gap-2",
            Object.keys(config.items).length > 5
              ? "sm:grid-cols-4"
              : Object.keys(config.items).length > 3
                ? "sm:grid-cols-3 lg:grid-cols-5"
                : "sm:grid-cols-3",
          )}
        >
          {!data
            ? Object.keys(config.items).map((key) => (
                <Skeleton key={key} className="h-[58px] w-full rounded-xl" />
              ))
            : items.map((item) => {
                const itemConfig = config.items[item.key];
                if (!itemConfig) return null;
                const Icon = itemConfig.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigate(itemConfig.to)}
                    className="group/node flex min-w-0 flex-col rounded-xl border border-[var(--blue-100)] bg-white px-2.5 py-2 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-xs motion-reduce:transition-none"
                  >
                    <span className="flex items-center justify-between gap-1">
                      <Icon
                        size={13}
                        aria-hidden="true"
                        className="shrink-0 text-brand-600"
                      />
                      <span
                        className={cn(
                          "h-2 w-2 shrink-0 rounded-full",
                          STATUS_META[item.status].dot,
                        )}
                      />
                    </span>
                    <span className="mt-1.5 truncate text-[11px] font-medium text-ink-muted">
                      {text(`items.${itemConfig.copy}.name`)}
                    </span>
                    <span className="truncate text-xs font-bold text-ink">
                      {t(`monitoring.status.${item.status}`)}
                    </span>
                  </button>
                );
              })}
        </div>
      </nav>
    </section>
  );
}

function RoleMetrics({
  role,
  data,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring | undefined;
}) {
  const { t, i18n } = useTranslation("admin");
  const navigate = useNavigate();
  const config = ROLE_CONFIG[role];

  return (
    <MetricBlock
      items={config.tiles.map((tile) => {
        const item = data?.items.find(
          (candidate) => candidate.key === tile.key,
        );
        const value = item ? item[tile.field] : null;
        const raised = value !== null && value > 0;
        const itemConfig = config.items[tile.key];
        return {
          label: text(`tiles.${tile.label}`),
          value: value === null ? null : value.toLocaleString(i18n.language),
          icon: tile.icon,
          iconTone: raised ? tile.tone : "success",
          // A count to act on names where to act; zero just says so.
          note: !data
            ? undefined
            : raised && itemConfig
              ? text(`items.${itemConfig.copy}.action`)
              : t("taskMonitoring.tileNotes.none"),
          noteTone: raised ? tile.tone : "success",
          onClick: itemConfig ? () => navigate(itemConfig.to) : undefined,
        };
      })}
    />
  );
}

function TaskList({
  role,
  data,
  className,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const config = ROLE_CONFIG[role];
  const number = (value: number) => value.toLocaleString(i18n.language);

  return (
    <Panel
      flush
      className={cn(panelCls, "min-w-0", className)}
      title={t("taskMonitoring.listTitle")}
      description={t("taskMonitoring.listDescription")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-4 px-4 sm:px-5">
          {Object.keys(config.items).map((key) => (
            <Skeleton key={key} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {data.items.map((item) => {
              const itemConfig = config.items[item.key];
              if (!itemConfig) return null;
              const Icon = itemConfig.icon;
              const flagged = needsAttention(item.status);
              const values = sentenceValues(
                item,
                data.checkedAt,
                i18n.language,
              );
              return (
                <li key={item.key}>
                  <Link
                    to={itemConfig.to}
                    className="group flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 transition-colors hover:bg-[var(--blue-50)]/60 sm:flex-nowrap sm:px-5"
                  >
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-xl",
                        flagged
                          ? cn(
                              STATUS_META[item.status].soft,
                              STATUS_META[item.status].text,
                            )
                          : "bg-slate-50 text-ink-muted",
                      )}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {text(`items.${itemConfig.copy}.name`)}
                      </span>
                      <span
                        className={cn(
                          "block text-pretty text-xs",
                          flagged
                            ? STATUS_META[item.status].text
                            : "text-ink-subtle",
                        )}
                      >
                        {itemSentence(
                          item,
                          itemConfig,
                          data.checkedAt,
                          i18n.language,
                        )}
                      </span>
                      {item.at && !NO_TIME_REASONS.has(item.reason ?? "") && (
                        <span className="mt-0.5 block text-xs text-ink-subtle">
                          {text(`items.${itemConfig.copy}.at`, values)}
                        </span>
                      )}
                    </span>
                    {itemConfig.facts.length > 0 && (
                      <dl className="order-last flex w-full flex-wrap gap-x-5 gap-y-1 pl-[52px] sm:order-none sm:w-auto sm:flex-nowrap sm:pl-0">
                        {itemConfig.facts.map((field) => (
                          <div key={field} className="min-w-14 sm:text-right">
                            <dt className="whitespace-nowrap text-[11px] text-ink-subtle">
                              {text(`items.${itemConfig.copy}.facts.${field}`)}
                            </dt>
                            <dd
                              className={cn(
                                "text-sm font-semibold tabular-nums",
                                item[field] > 0 &&
                                  (field === "failed" ||
                                    (field === "attention" && flagged))
                                  ? STATUS_META[
                                      item.status === "Off"
                                        ? "Warning"
                                        : item.status
                                    ].text
                                  : "text-ink",
                              )}
                            >
                              {number(item[field])}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <StatusLabel
                      status={item.status}
                      label={t(`monitoring.status.${item.status}`)}
                      className="w-24 shrink-0 justify-end"
                    />
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="hidden shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700 motion-reduce:transition-none sm:block"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
          {!data.workersEnabled &&
            data.items.some((item) => item.reason === "workersOff") && (
              <p className="mx-4 mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-ink-muted sm:mx-5">
                {t("taskMonitoring.workersOffNote")}
              </p>
            )}
        </>
      )}
    </Panel>
  );
}

function AttentionList({
  role,
  data,
  className,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const config = ROLE_CONFIG[role];
  const flagged = data
    ? [...data.items]
        .filter((item) => needsAttention(item.status))
        .sort(bySeverity)
    : [];

  return (
    <Panel
      flush
      className={cn(panelCls, "h-full", className)}
      title={t("monitoring.attention.title")}
      description={t("taskMonitoring.attentionDescription")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-4 px-4 sm:px-5">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-3 w-2/3" />
          ))}
        </div>
      ) : flagged.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center sm:px-5">
          <span className="grid size-12 place-items-center rounded-2xl bg-[radial-gradient(circle_at_35%_30%,#fff,#e5f5ec_50%,#a7f3d0)] text-emerald-700 shadow-xs">
            <STATUS_META.Healthy.icon size={22} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">
            {t("monitoring.attention.emptyTitle")}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {t(`taskMonitoring.attentionEmpty.${role}`)}
          </p>
        </div>
      ) : (
        <ul className="px-2 sm:px-3">
          {flagged.map((item) => {
            const itemConfig = config.items[item.key];
            if (!itemConfig) return null;
            const Icon = itemConfig.icon;
            return (
              <li key={item.key}>
                <Link
                  to={itemConfig.to}
                  className="group flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--blue-50)]/70"
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl",
                      item.status === "Critical"
                        ? "bg-red-50 text-red-700"
                        : "bg-[var(--orange-100)] text-[var(--orange-700)]",
                    )}
                  >
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {text(`items.${itemConfig.copy}.name`)}
                    </span>
                    <span className="block text-xs text-ink-subtle">
                      {itemSentence(
                        item,
                        itemConfig,
                        data.checkedAt,
                        i18n.language,
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs font-medium text-brand-700">
                      {text(`items.${itemConfig.copy}.action`)}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700 motion-reduce:transition-none"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
