import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { MonitoringStatus } from "@/features/admin/api/systemMonitoringApi";
import { Segmented } from "@/features/admin/components/monitoring/MonitoringBlocks";
import { LoadFailed } from "@/features/admin/components/monitoring/AssistantReportTab";
import {
  ArcGauge,
  BentoHeader,
  BentoSkeleton,
  BentoStyles,
  BentoSwitch,
  CardTitle,
  ChartLegend,
  FilterChip,
  FilterTabs,
  Insight,
  LinkedDonut,
  MicroMeter,
  MiniKpi,
  PART_COLORS,
  RefreshButton,
  SpecList,
  StatusPill,
  TONE,
  TelemetryChart,
  bentoCard,
  dayLabels,
  type DonutPart,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import {
  formatClock,
  needsAttention,
} from "@/features/admin/components/monitoring/monitoringUi";
import type {
  RoleMonitoring,
  RoleMonitoringField,
  RoleMonitoringFlow,
  RoleMonitoringItem,
  RoleMonitoringKey,
  RoleMonitoringRole,
} from "@/features/role-monitoring/api/roleMonitoringApi";
import {
  ITEM_PROGRESS,
  ROLE_CONFIG,
  type RoleItemConfig,
} from "@/features/role-monitoring/roleMonitoringConfig";
import {
  itemSentence,
  text,
} from "@/features/role-monitoring/roleMonitoringText";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

export const BENTO_REFRESH = [
  { value: "off", ms: false },
  { value: "30", ms: 30_000 },
  { value: "60", ms: 60_000 },
  { value: "300", ms: 300_000 },
] as const;
export type BentoRefresh = (typeof BENTO_REFRESH)[number]["value"];

type RowFilter =
  | { kind: "status"; status: MonitoringStatus }
  | { kind: "item"; key: RoleMonitoringKey; part: string }
  | null;
type RowTab = "all" | "attention" | "healthy";

const KPI_STATUSES = [
  { status: "Healthy", icon: CircleCheck },
  { status: "Warning", icon: TriangleAlert },
  { status: "Critical", icon: CircleAlert },
] as const;

const bento = (key: string, options?: Record<string, unknown>) =>
  text(`bento.${key}`, options);

function share(item: RoleMonitoringItem) {
  const rule = ITEM_PROGRESS[item.key];
  if (!rule) return null;
  const done = rule.done.reduce((sum, field) => sum + item[field], 0);
  const open = rule.open.reduce((sum, field) => sum + item[field], 0);
  const total = done + open;
  return total === 0
    ? null
    : { value: Math.round((done / total) * 100), done, total };
}

/** The count a row shows: the one the role's tiles ask to act on, else the function's first fact. */
function rowCount(
  role: RoleMonitoringRole,
  item: RoleMonitoringItem,
  config: RoleItemConfig,
) {
  const field: RoleMonitoringField | undefined =
    ROLE_CONFIG[role].tiles.find((tile) => tile.key === item.key)?.field ??
    config.facts[0];
  return field ? { field, value: item[field] } : null;
}

/** The page's status pill: share of the role's functions running normally and what needs a look. */
export function RolePill({ data }: { data: RoleMonitoring | undefined }) {
  const { t } = useTranslation("admin");
  const counted =
    data?.items.filter(
      (item) => item.status !== "Off" && item.status !== "Unknown",
    ) ?? [];
  const healthy = counted.filter((item) => item.status === "Healthy").length;
  const pct = counted.length
    ? Math.round((healthy / counted.length) * 100)
    : null;
  const flagged =
    data?.items.filter((item) => needsAttention(item.status)) ?? [];
  const critical = flagged.filter((item) => item.status === "Critical").length;
  const verdict = !data
    ? t("taskMonitoring.verdict.unknown")
    : critical > 0
      ? t("taskMonitoring.verdict.critical", { count: critical })
      : flagged.length > 0
        ? t("taskMonitoring.verdict.warning", { count: flagged.length })
        : t("taskMonitoring.verdict.healthy");
  const overall = data?.overall ?? "Unknown";
  return (
    <StatusPill
      status={overall}
      pulse={needsAttention(overall)}
      label={
        !data
          ? t("monitoring.bento.pillLoading")
          : pct === null
            ? verdict
            : t("monitoring.bento.pill", { pct, verdict })
      }
    />
  );
}

/**
 * Task monitoring of coordinators, mentors and Hope School as a telemetry bento: health of the role's functions, a
 * 14-day trend of the role's main work, every function in a ruler table, and the to-dos as a donut that filters it.
 * Every number is the signed-in account's own data from the database.
 */
export function RoleBentoMonitoring({
  role,
  data,
  isError,
  isFetching,
  onRetry,
  refresh,
  onChangeRefresh,
  embedded = false,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring | undefined;
  isError: boolean;
  isFetching: boolean;
  onRetry: () => void;
  refresh: BentoRefresh;
  onChangeRefresh: (value: BentoRefresh) => void;
  /** Inside a page that draws its own header (the coordinator monitoring page). */
  embedded?: boolean;
}) {
  const { t, i18n } = useTranslation("admin");
  const [filter, setFilter] = useState<RowFilter>(null);
  const [tab, setTab] = useState<RowTab>("all");
  const [lit, setLit] = useState<RoleMonitoringKey | null>(null);
  const config = ROLE_CONFIG[role];
  const number = (value: number) => value.toLocaleString(i18n.language);

  const counted =
    data?.items.filter(
      (item) => item.status !== "Off" && item.status !== "Unknown",
    ) ?? [];
  const healthy = counted.filter((item) => item.status === "Healthy").length;
  const pct = counted.length
    ? Math.round((healthy / counted.length) * 100)
    : null;

  return (
    <div
      className={cn(
        "grid w-full min-w-0 gap-4",
        !embedded && "mx-auto max-w-[1760px] pb-8",
      )}
      data-role-monitoring={role}
    >
      {!embedded && (
        <>
          <BentoStyles />
          <BentoHeader
            pill={<RolePill data={data} />}
            title={t(`taskMonitoring.eyebrow.${role}`)}
            subtitle={t(`taskMonitoring.subtitle.${role}`)}
            action={
              <RefreshButton
                label={t("monitoring.refresh.now")}
                busy={isFetching}
                onClick={onRetry}
              />
            }
          >
            <BentoRefreshControls
              refresh={refresh}
              onChangeRefresh={onChangeRefresh}
              busy={isFetching}
              onRefreshNow={onRetry}
              hideButton
            />
          </BentoHeader>
        </>
      )}

      {isError && !data ? (
        <LoadFailed
          title={t("monitoring.bento.loadFailed")}
          retrying={isFetching}
          onRetry={onRetry}
          className={cn(bentoCard, "p-5")}
        />
      ) : !data ? (
        <BentoSkeleton />
      ) : (
        <>
          <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-12">
            <HealthCard
              role={role}
              data={data}
              pct={pct}
              healthy={healthy}
              total={counted.length}
              refresh={refresh}
              isStale={isError}
              filter={filter}
              onFilter={(status) => {
                setTab("all");
                setFilter((current) =>
                  current?.kind === "status" && current.status === status
                    ? null
                    : { kind: "status", status },
                );
              }}
              className="bento-rise lg:col-span-5"
              style={{ "--i": 0 } as CSSProperties}
            />
            <TrendCard
              role={role}
              data={data}
              className="bento-rise lg:col-span-7"
              style={{ "--i": 1 } as CSSProperties}
            />
            <ItemsTable
              role={role}
              data={data}
              filter={filter}
              onClearFilter={() => setFilter(null)}
              tab={tab}
              onTab={(next) => {
                setTab(next);
                if (next !== "all") setFilter(null);
              }}
              lit={lit}
              number={number}
              className="bento-rise lg:col-span-7 lg:self-start"
              style={{ "--i": 2 } as CSSProperties}
            />
            <section
              className={cn(
                bentoCard,
                "bento-rise flex flex-col gap-4 p-5 lg:col-span-5 lg:self-start",
              )}
              style={{ "--i": 3 } as CSSProperties}
            >
              <CardTitle
                title={bento("donutTitle")}
                description={t("monitoring.bento.donutHint")}
                aside={
                  filter?.kind === "item" && (
                    <FilterChip
                      label={t("monitoring.bento.clear")}
                      clearLabel={t("monitoring.bento.clearFilter", {
                        label: text(
                          `items.${config.items[filter.key]?.copy}.name`,
                        ),
                      })}
                      onClear={() => setFilter(null)}
                    />
                  )
                }
              />
              <div>
                <LinkedDonut
                  parts={config.tiles.map<DonutPart>((tile, index) => ({
                    key: `${tile.key}:${tile.field}`,
                    label: text(`tiles.${tile.label}`),
                    value:
                      data.items.find((item) => item.key === tile.key)?.[
                        tile.field
                      ] ?? 0,
                    color:
                      PART_COLORS[index] ?? PART_COLORS[PART_COLORS.length - 1],
                  }))}
                  selected={filter?.kind === "item" ? filter.part : null}
                  onSelect={(part) => {
                    if (!part) return setFilter(null);
                    setTab("all");
                    setFilter({
                      kind: "item",
                      key: part.split(":")[0] as RoleMonitoringKey,
                      part,
                    });
                  }}
                  onHover={(part) =>
                    setLit(
                      part ? (part.split(":")[0] as RoleMonitoringKey) : null,
                    )
                  }
                  centerLabel={bento("donutCenter")}
                  emptyLabel={bento("donutEmpty")}
                  legendLabel={bento("donutTitle")}
                  formatNumber={number}
                />
              </div>
              <PriorityList role={role} data={data} />
            </section>
          </div>

          <p className="m-0 px-1 text-xs text-ink-subtle">
            {t(`taskMonitoring.thresholds.${role}`)}
          </p>
        </>
      )}
    </div>
  );
}

/** Auto-refresh choice and the refresh button of a monitoring header. */
export function BentoRefreshControls({
  refresh,
  onChangeRefresh,
  busy,
  onRefreshNow,
  hideButton = false,
}: {
  refresh?: BentoRefresh;
  onChangeRefresh?: (value: BentoRefresh) => void;
  busy: boolean;
  onRefreshNow: () => void;
  hideButton?: boolean;
}) {
  const { t } = useTranslation("admin");
  return (
    <>
      {refresh && onChangeRefresh && (
        <Segmented
          value={refresh}
          onChange={onChangeRefresh}
          label={t("monitoring.refresh.label")}
          options={BENTO_REFRESH.map((option) => ({
            value: option.value,
            label: t(
              `monitoring.refresh.short${option.value === "off" ? "Off" : option.value}`,
            ),
          }))}
        />
      )}
      {!hideButton && (
        <RefreshButton
          label={t("monitoring.refresh.now")}
          busy={busy}
          onClick={onRefreshNow}
        />
      )}
    </>
  );
}

function HealthCard({
  role,
  data,
  pct,
  healthy,
  total,
  refresh,
  isStale,
  filter,
  onFilter,
  className,
  style,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring;
  pct: number | null;
  healthy: number;
  total: number;
  refresh: BentoRefresh;
  isStale: boolean;
  filter: RowFilter;
  onFilter: (status: MonitoringStatus) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const { t, i18n } = useTranslation("admin");
  const time = formatClock(data.checkedAt, i18n.language);
  const calendar = data.items.find((item) => item.key === "googleCalendar");
  const students = data.items.find((item) => item.key === "attendanceRisk");
  const caption =
    pct === null
      ? t("monitoring.bento.gaugeNone")
      : t("monitoring.bento.gaugeCaption", { healthy, total });

  return (
    <section
      className={cn(
        bentoCard,
        "flex flex-col justify-between gap-4 p-5",
        className,
      )}
      style={style}
    >
      <CardTitle
        title={t("monitoring.bento.health")}
        aside={
          <span className="text-[11px] font-medium tabular-nums text-ink-muted">
            {isStale
              ? t("monitoring.strip.stale", { time })
              : refresh === "off"
                ? t("monitoring.bento.updatedManual", { time })
                : t("monitoring.bento.updatedEvery", {
                    time,
                    every: t(`monitoring.refresh.short${refresh}`),
                  })}
          </span>
        }
      />
      <div className="grid grid-cols-3 gap-2">
        {KPI_STATUSES.map(({ status, icon }) => {
          const value = data.items.filter(
            (item) => item.status === status,
          ).length;
          return (
            <MiniKpi
              key={status}
              icon={icon}
              iconColor={
                value > 0 || status === "Healthy"
                  ? TONE[status].fill
                  : "#94a3b8"
              }
              value={value.toLocaleString(i18n.language)}
              label={t(`monitoring.status.${status}`)}
              active={filter?.kind === "status" && filter.status === status}
              title={t("monitoring.bento.kpiFilter")}
              onClick={() => onFilter(status)}
            />
          );
        })}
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
            label: bento("specs.items"),
            value: bento("specs.itemsValue", { count: data.items.length }),
          },
          {
            label: bento("specs.workers"),
            value: data.workersEnabled
              ? bento("specs.workersOn")
              : bento("specs.workersOff"),
          },
          role === "hopeSchool"
            ? {
                label: bento("specs.students"),
                value: bento("specs.studentsValue", {
                  count: students?.waiting ?? 0,
                }),
                to: ROLE_CONFIG[role].items.attendanceRisk?.to,
              }
            : {
                label: bento("specs.calendar"),
                to: ROLE_CONFIG[role].items.googleCalendar?.to,
                value: bento(
                  `specs.calendarState.${
                    calendar?.status === "Healthy"
                      ? "connected"
                      : (calendar?.reason ?? "unknown")
                  }`,
                ),
              },
          role === "hopeSchool"
            ? {
                label: bento("specs.recentSubmissions"),
                value: bento("specs.recentSubmissionsValue", {
                  count:
                    data.items.find((item) => item.key === "missedWork")
                      ?.done ?? 0,
                }),
                to: ROLE_CONFIG[role].items.missedWork?.to,
              }
            : {
                label: bento("specs.todaySessions"),
                value: bento("specs.todaySessionsValue", {
                  count:
                    data.items.find((item) => item.key === "attendance")
                      ?.waiting ?? 0,
                }),
                to: TODAY_SESSIONS[role],
              },
        ]}
      />
    </section>
  );
}

/** Where the "sessions today" fact opens: the role's own timetable. */
const TODAY_SESSIONS: Partial<Record<RoleMonitoringRole, string>> = {
  coordinator: "/coordinator/sessions",
  mentor: "/mentor/timetable",
};

/** The functions to handle first, worst at the top, each with the page that handles it. */
function PriorityList({
  role,
  data,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring;
}) {
  const { t, i18n } = useTranslation("admin");
  const config = ROLE_CONFIG[role];
  const flagged = data.items
    .filter((item) => needsAttention(item.status) && config.items[item.key])
    .sort(
      (a, b) =>
        Number(b.status === "Critical") - Number(a.status === "Critical"),
    );

  return (
    <div className="border-t border-line pt-4">
      <h3 className="m-0 mb-2 text-xs font-semibold text-ink">
        {bento("priorityTitle")}
      </h3>
      {flagged.length === 0 ? (
        <p className="m-0 text-xs text-ink-muted">
          {t(`taskMonitoring.attentionEmpty.${role}`)}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {flagged.slice(0, 4).map((item) => {
            const itemConfig = config.items[item.key]!;
            const Icon = itemConfig.icon;
            const tone = TONE[item.status];
            return (
              <li key={item.key} className="min-w-0">
                <Link
                  to={itemConfig.to}
                  className="group -mx-2 flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
                >
                  <span
                    className="grid size-7 shrink-0 place-items-center rounded-lg"
                    style={{ background: tone.bg, color: tone.fg }}
                  >
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-pretty text-xs font-medium text-ink">
                      {itemSentence(
                        item,
                        itemConfig,
                        data.checkedAt,
                        i18n.language,
                      )}
                    </span>
                    <span className="block text-[11px] text-brand-700 group-hover:underline">
                      {text(`items.${itemConfig.copy}.action`)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function flowCopy(role: RoleMonitoringRole, flow: RoleMonitoringFlow) {
  return role === "hopeSchool" && flow.key === "attendance"
    ? "hopeAttendance"
    : flow.key;
}

function TrendCard({
  role,
  data,
  className,
  style,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring;
  className?: string;
  style?: CSSProperties;
}) {
  const { t, i18n } = useTranslation("admin");
  const [picked, setPicked] = useState<string | null>(null);
  const flows = data.trend;
  const flow = flows.find((candidate) => candidate.key === picked) ?? flows[0];
  const number = (value: number) => value.toLocaleString(i18n.language);
  const days = flow?.days ?? [];
  const labels = days.map((day) => dayLabels(day.day, i18n.language));

  if (!flow) return null;
  const copy = flowCopy(role, flow);
  const firstLabel = bento(`flows.${copy}.first`);
  const secondLabel = bento(`flows.${copy}.second`);
  const first = days.reduce((sum, day) => sum + day.first, 0);
  const second = days.reduce((sum, day) => sum + day.second, 0);
  const lastActive = days.reduce(
    (found, day, index) => (day.first || day.second ? index : found),
    -1,
  );
  const grading = data.items.find((item) => item.key === "grading");
  const compare =
    copy === "grading"
      ? (a: number, b: number) => ({
          label: bento("flows.grading.compare"),
          value: `${a - b > 0 ? "+" : ""}${number(a - b)}`,
        })
      : copy === "attendance"
        ? (a: number, b: number) => ({
            label: bento("flows.attendance.compare"),
            value: number(Math.max(0, a - b)),
          })
        : copy === "hopeAttendance"
          ? (a: number, b: number) =>
              a + b === 0
                ? null
                : {
                    label: bento("flows.hopeAttendance.compare"),
                    value: `${Math.round((a / (a + b)) * 100)}%`,
                  }
          : undefined;

  return (
    <section
      className={cn(bentoCard, "flex flex-col gap-3 p-5", className)}
      style={style}
    >
      <CardTitle
        title={bento("trendTitle", { days: days.length })}
        description={t("monitoring.bento.chartHint")}
        aside={
          flows.length > 1 && (
            <BentoSwitch
              role="radiogroup"
              label={bento("flowsLabel")}
              value={flow.key}
              onChange={setPicked}
              options={flows.map((candidate) => ({
                value: candidate.key,
                label: bento(`flows.${flowCopy(role, candidate)}.label`),
              }))}
            />
          )
        }
      />
      <ChartLegend a={firstLabel} b={secondLabel} />
      <TelemetryChart
        key={flow.key}
        labels={labels.map((label) => label.short)}
        fullLabels={labels.map((label) => label.full)}
        a={{ label: firstLabel, values: days.map((day) => day.first) }}
        b={{ label: secondLabel, values: days.map((day) => day.second) }}
        compare={compare}
        defaultIndex={lastActive >= 0 ? lastActive : undefined}
        ariaLabel={bento("chartAria", {
          days: days.length,
          a: firstLabel,
          b: secondLabel,
        })}
        formatNumber={number}
      />
      <Insight label={t("monitoring.bento.summary")}>
        {first + second === 0
          ? bento("noActivity", { days: days.length })
          : bento(`flows.${copy}.summary`, {
              days: days.length,
              first: number(first),
              second: number(second),
              waiting: number(grading?.waiting ?? 0),
              rate:
                first + second
                  ? Math.round((first / (first + second)) * 100)
                  : 0,
            })}
      </Insight>
    </section>
  );
}

function ItemsTable({
  role,
  data,
  filter,
  onClearFilter,
  tab,
  onTab,
  lit,
  number,
  className,
  style,
}: {
  role: RoleMonitoringRole;
  data: RoleMonitoring;
  filter: RowFilter;
  onClearFilter: () => void;
  tab: RowTab;
  onTab: (tab: RowTab) => void;
  lit: RoleMonitoringKey | null;
  number: (value: number) => string;
  className?: string;
  style?: CSSProperties;
}) {
  const { t, i18n } = useTranslation("admin");
  const config = ROLE_CONFIG[role];
  const rows = data.items.filter((item) => {
    if (!config.items[item.key]) return false;
    if (filter?.kind === "status" && item.status !== filter.status)
      return false;
    if (filter?.kind === "item" && item.key !== filter.key) return false;
    if (tab === "attention") return needsAttention(item.status);
    if (tab === "healthy") return item.status === "Healthy";
    return true;
  });
  const showProgress = data.items.some((item) => share(item) !== null);
  const filterLabel =
    filter?.kind === "status"
      ? t(`monitoring.status.${filter.status}`)
      : filter?.kind === "item"
        ? text(`items.${config.items[filter.key]?.copy}.name`)
        : null;

  return (
    <section
      className={cn(bentoCard, "flex flex-col overflow-hidden", className)}
      style={style}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="m-0 text-sm font-semibold text-ink">
            {t("monitoring.bento.tableTitle", { count: rows.length })}
          </h2>
          {filterLabel && (
            <FilterChip
              label={t("monitoring.bento.filter", { label: filterLabel })}
              clearLabel={t("monitoring.bento.clearFilter", {
                label: filterLabel,
              })}
              onClear={onClearFilter}
            />
          )}
        </div>
        <FilterTabs
          value={tab}
          onChange={onTab}
          label={t("monitoring.bento.tabsLabel")}
          options={(["all", "attention", "healthy"] as const).map((value) => ({
            value,
            label: t(`monitoring.bento.tabs.${value}`),
          }))}
        />
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-line bg-slate-50/70 text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {bento("columns.item")}
              </th>
              {showProgress && (
                <th
                  scope="col"
                  className="hidden px-3 py-2.5 font-medium xl:table-cell"
                >
                  {bento("columns.progress")}
                </th>
              )}
              <th
                scope="col"
                className="hidden px-3 py-2.5 font-medium sm:table-cell"
              >
                {bento("columns.status")}
              </th>
              <th
                scope="col"
                className="hidden px-3 py-2.5 text-right font-medium sm:table-cell"
              >
                {bento("columns.count")}
              </th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">{bento("columns.action")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={showProgress ? 5 : 4}
                  className="px-4 py-10 text-center text-sm text-ink-muted"
                >
                  {t("monitoring.bento.noRows")}
                </td>
              </tr>
            ) : (
              rows.map((item) => {
                const itemConfig = config.items[item.key]!;
                const Icon = itemConfig.icon;
                const name = text(`items.${itemConfig.copy}.name`);
                const progress = share(item);
                const count = rowCount(role, item, itemConfig);
                return (
                  <tr
                    key={item.key}
                    data-lit={lit === item.key}
                    className={cn(
                      "bento-row transition-colors duration-150 hover:bg-slate-50 motion-reduce:transition-none",
                      lit === item.key && "bg-[var(--blue-50)]/60",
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
                            {itemSentence(
                              item,
                              itemConfig,
                              data.checkedAt,
                              i18n.language,
                            )}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 sm:hidden">
                            <StatusPill
                              size="sm"
                              status={item.status}
                              label={t(`monitoring.status.${item.status}`)}
                            />
                            {count && (
                              <span className="text-[11px] tabular-nums text-ink-subtle">
                                <strong className="font-semibold text-ink">
                                  {number(count.value)}
                                </strong>{" "}
                                {text(
                                  `items.${itemConfig.copy}.facts.${count.field}`,
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    {showProgress && (
                      <td className="hidden px-3 py-3 align-middle xl:table-cell">
                        <MicroMeter
                          value={progress?.value ?? null}
                          status={item.status}
                          title={
                            progress
                              ? bento("progressTitle", {
                                  done: number(progress.done),
                                  total: number(progress.total),
                                })
                              : bento("progressNone")
                          }
                        />
                      </td>
                    )}
                    <td className="hidden px-3 py-3 align-middle sm:table-cell">
                      <StatusPill
                        size="sm"
                        status={item.status}
                        label={t(`monitoring.status.${item.status}`)}
                      />
                    </td>
                    <td className="hidden px-3 py-3 text-right align-middle sm:table-cell">
                      {count ? (
                        <>
                          <span className="block text-sm font-semibold tabular-nums text-ink">
                            {number(count.value)}
                          </span>
                          <span className="block whitespace-nowrap text-[11px] text-ink-subtle">
                            {text(
                              `items.${itemConfig.copy}.facts.${count.field}`,
                            )}
                          </span>
                        </>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-middle">
                      <Link
                        to={itemConfig.to}
                        aria-label={t("monitoring.bento.openItem", { name })}
                        className="bento-row-action inline-flex h-7 items-center rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-brand-600 hover:bg-brand-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 motion-reduce:transition-none"
                      >
                        {t("monitoring.bento.open")}
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
