import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ChevronRight,
  KeyRound,
  LockKeyhole,
  RotateCcwKey,
  ShieldAlert,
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
  MonitoringSecurityCounts,
  SystemMonitoring,
} from "@/features/admin/api/systemMonitoringApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import {
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  failureLabel,
  formatWhen,
} from "./monitoringUi";

/** Shared glass card frame across admin overview & monitoring. */
export function Panel({
  title,
  description,
  action,
  children,
  className,
  flush,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The body is a list or table that runs edge to edge. */
  flush?: boolean;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border border-line bg-white",
        flush ? "py-4 sm:py-5" : "p-4 sm:p-5",
        className,
      )}
    >
      <header
        className={cn(
          "flex flex-wrap items-start justify-between gap-3",
          flush ? "mb-3 px-4 sm:px-5" : "mb-4",
        )}
      >
        <div className={cn("min-w-0 flex-1 basis-56", action && "min-h-9")}>
          <h2 className="text-balance text-base font-semibold text-ink">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-pretty text-sm text-ink-muted">
              {description}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

/** Segmented switch (sunk track, raised thumb). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.04),inset_0_1px_2px_rgb(0_0_0/0.04)]"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-8 rounded-lg px-3 text-xs font-medium transition-[color,background-color,box-shadow] duration-150 motion-reduce:transition-none",
              selected
                ? "bg-white text-ink shadow-[0_0_0_1px_rgb(0_0_0/0.04),0_1px_2px_rgb(0_0_0/0.06),0_2px_6px_-2px_rgb(0_0_0/0.08)]"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

type SecurityKey = keyof MonitoringSecurityCounts;

const SECURITY_ROWS: {
  key: SecurityKey;
  action: string;
  icon: typeof KeyRound;
  warnAt: number;
  critical?: boolean;
}[] = [
  {
    key: "loginFailed",
    action: "Auth.LoginFailed",
    icon: KeyRound,
    warnAt: 10,
  },
  {
    key: "accountLocked",
    action: "Auth.AccountLocked",
    icon: LockKeyhole,
    warnAt: 1,
  },
  {
    key: "tokenReuse",
    action: "Auth.RefreshTokenReuse",
    icon: ShieldX,
    warnAt: 1,
    critical: true,
  },
  {
    key: "passwordReset",
    action: "Auth.PasswordReset",
    icon: RotateCcwKey,
    warnAt: Number.POSITIVE_INFINITY,
  },
];

/** Sign-in security from the audit trail. Each row opens the audit log already filtered to it. */
export function SecuritySignals({
  data,
}: {
  data: SystemMonitoring | undefined;
}) {
  const { t } = useTranslation("admin");
  const [range, setRange] = useState<"today" | "week">("today");
  const counts = data
    ? range === "today"
      ? data.security.today
      : data.security.week
    : null;
  const preset = range === "today" ? "today" : "7days";

  return (
    <Panel
      flush
      title={t("monitoring.security.title")}
      description={t("monitoring.security.description")}
      action={
        <Segmented
          value={range}
          onChange={setRange}
          label={t("monitoring.security.range")}
          options={[
            { value: "today", label: t("monitoring.security.today") },
            { value: "week", label: t("monitoring.security.week") },
          ]}
        />
      }
    >
      <ul className="grid gap-x-2 px-2 sm:grid-cols-2 sm:px-3 xl:grid-cols-3">
        <WrongPasswordRow data={data} />
        {SECURITY_ROWS.map((row) => {
          const value = counts?.[row.key];
          const tone =
            value === undefined || value < row.warnAt
              ? null
              : row.critical
                ? STATUS_META.Critical
                : STATUS_META.Warning;
          const Icon = row.icon;
          return (
            <li key={row.key}>
              <Link
                to={`/admin/audit?action=${encodeURIComponent(row.action)}&datePreset=${preset}`}
                className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-brand-50"
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none",
                    tone
                      ? cn(tone.soft, tone.text)
                      : "bg-slate-100 text-ink-muted",
                  )}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink">
                    {t(`monitoring.security.rows.${row.key}`)}
                  </span>
                  <span className="block text-xs text-ink-subtle group-hover:text-brand-700">
                    {t("monitoring.security.openAudit")}
                  </span>
                </span>
                {value === undefined ? (
                  <Skeleton className="h-4 w-8" />
                ) : (
                  <span
                    className={cn(
                      "text-lg font-semibold tabular-nums",
                      tone ? tone.text : "text-ink",
                    )}
                  >
                    {value}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Accounts that start to look like a password guess: this many with wrong passwords in a row reads amber. */
const WRONG_PASSWORD_WARN_AT = 3;

/**
 * Wrong passwords in a row from the users table (the audit log only records one once it locks the account). Always
 * the last 24 hours and only accounts not locked now, so it does not follow the today / 7 days switch.
 */
function WrongPasswordRow({ data }: { data: SystemMonitoring | undefined }) {
  const { t } = useTranslation("admin");
  const accounts = data?.people.failingSignInAccounts;
  const tone =
    accounts !== undefined && accounts >= WRONG_PASSWORD_WARN_AT
      ? STATUS_META.Warning
      : null;

  return (
    <li>
      <div className="flex items-center gap-3 rounded-xl px-2.5 py-2.5">
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg",
            tone ? cn(tone.soft, tone.text) : "bg-slate-100 text-ink-muted",
          )}
        >
          <ShieldAlert size={16} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-ink">
            {t("monitoring.security.wrongPassword.label")}
          </span>
          <span className="block text-xs text-ink-subtle">
            {data
              ? accounts
                ? t("monitoring.security.wrongPassword.detail", {
                    count: data.people.failingSignInAttempts,
                  })
                : t("monitoring.security.wrongPassword.none")
              : " "}
          </span>
        </span>
        {accounts === undefined ? (
          <Skeleton className="h-4 w-8" />
        ) : (
          <span
            className={cn(
              "text-lg font-semibold tabular-nums",
              tone ? tone.text : "text-ink",
            )}
          >
            {accounts}
          </span>
        )}
      </div>
    </li>
  );
}

/** Latest job failures across queues, newest first. */
export function RecentFailures({
  data,
}: {
  data: SystemMonitoring | undefined;
}) {
  const { t, i18n } = useTranslation("admin");
  const failures = data?.recentFailures.slice(0, 6);

  return (
    <Panel
      flush
      title={t("monitoring.failures.title")}
      description={t("monitoring.failures.description")}
    >
      {!failures ? (
        <div aria-busy="true" className="space-y-3 px-4 sm:px-5">
          {[0, 1, 2].map((i) => (
            <Skeleton
              key={i}
              className={cn("h-3", i === 1 ? "w-1/2" : "w-3/4")}
            />
          ))}
        </div>
      ) : failures.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-6 text-center sm:px-5">
          <span className="grid size-10 place-items-center rounded-full bg-emerald-50 text-emerald-700">
            <STATUS_META.Healthy.icon size={20} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-medium text-ink">
            {t("monitoring.failures.emptyTitle")}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {t("monitoring.failures.emptyBody")}
          </p>
        </div>
      ) : (
        <ol className="px-2 sm:px-3">
          {failures.map((failure, index) => {
            const Icon =
              QUEUE_ICONS[failure.source] ?? QUEUE_ICONS.catalogImport;
            return (
              <li
                key={`${failure.source}-${failure.occurredAt}-${index}`}
                className="flex items-start gap-3 rounded-xl px-2 py-2.5"
              >
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-red-50 text-red-700">
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">
                    {failureLabel(failure.kind)}
                  </span>
                  <span className="block truncate text-xs text-ink-subtle">
                    {t(`monitoring.queues.${failure.source}.name`)}
                  </span>
                </span>
                <time
                  dateTime={failure.occurredAt}
                  className="shrink-0 pt-0.5 text-xs tabular-nums text-ink-subtle"
                >
                  {formatWhen(failure.occurredAt, i18n.language)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/**
 * Interactive 7-day grouped Recharts bar chart:
 * - Hover any day to spotlight its bars and read live counts/success rate in the header badge.
 * - Click any day to pin an inspection strip below with a direct jump to Audit Log.
 */
export function SignInChart({
  data,
  className,
}: {
  data: SystemMonitoring | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation("admin");
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const days = data?.signIns;
  const total = (days ?? []).reduce((sum, d) => sum + d.succeeded, 0);
  const failed = (days ?? []).reduce((sum, d) => sum + d.failed, 0);
  const locale = i18n.language.startsWith("vi") ? "vi-VN" : "en-GB";

  const chartData = (days ?? []).map((day, index) => {
    const isToday = index === (days?.length ?? 0) - 1;
    const label = isToday
      ? t("monitoring.chart.today")
      : new Intl.DateTimeFormat(locale, {
          weekday: "short",
          timeZone: "UTC",
        }).format(new Date(`${day.day}T00:00:00Z`));
    const dateFull = new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${day.day}T00:00:00Z`));
    return {
      ...day,
      label,
      dateFull,
      isToday,
    };
  });

  const activeDayIso = hoveredDay ?? selectedDay;
  const activeEntry = chartData.find((d) => d.day === activeDayIso) ?? null;
  const selectedEntry = chartData.find((d) => d.day === selectedDay) ?? null;

  const dayRate = (ok: number, fail: number) => {
    const sum = ok + fail;
    return sum > 0 ? Math.round((ok / sum) * 100) : 100;
  };

  return (
    <Panel
      className={className}
      title={t("monitoring.chart.title")}
      description={
        activeEntry
          ? t("monitoring.chart.hoverDay", {
              day: activeEntry.dateFull,
              ok: activeEntry.succeeded,
              fail: activeEntry.failed,
              rate: dayRate(activeEntry.succeeded, activeEntry.failed),
            })
          : days
            ? t("monitoring.chart.summary", { total, failed })
            : t("monitoring.chart.description")
      }
      action={
        <div className="flex items-center gap-3 pt-1 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm bg-brand-600"
            />
            {t("monitoring.chart.succeeded")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm bg-amber-500"
            />
            {t("monitoring.chart.failed")}
          </span>
        </div>
      }
    >
      {!days ? (
        <div
          aria-busy="true"
          className="flex min-h-[13rem] flex-1 items-end gap-3"
        >
          {[40, 65, 30, 80, 55, 70, 25].map((h, i) => (
            <span
              key={i}
              className="mx-auto block w-full max-w-8 animate-pulse rounded-t-md bg-slate-900/5 motion-reduce:animate-none"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <figure
            role="img"
            aria-label={t("monitoring.chart.aria", { total, failed })}
            className="min-h-[224px] w-full flex-1 [&_*]:outline-none"
            onMouseLeave={() => setHoveredDay(null)}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                accessibilityLayer={false}
                margin={{ top: 22, right: 8, left: 8, bottom: 2 }}
                barGap={4}
              >
                <YAxis
                  hide
                  domain={[
                    0,
                    (dataMax: number) =>
                      Math.max(10, Math.ceil(dataMax * 1.16)),
                  ]}
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={{ stroke: "var(--line)" }}
                  tick={{ fill: "var(--ink-3)", fontSize: 12 }}
                />
                <Bar
                  dataKey="succeeded"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                  isAnimationActive={false}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={(_, idx) => {
                    const hit = chartData[idx];
                    if (hit) setHoveredDay(hit.day);
                  }}
                  onClick={(_, idx) => {
                    const hit = chartData[idx];
                    if (hit) {
                      setSelectedDay((prev) =>
                        prev === hit.day ? null : hit.day,
                      );
                    }
                  }}
                >
                  <LabelList
                    dataKey="succeeded"
                    position="top"
                    fill="var(--ink-2)"
                    fontSize={12}
                  />
                  {chartData.map((entry) => {
                    const dimmed =
                      activeDayIso !== null && activeDayIso !== entry.day;
                    const opacity = dimmed ? 0.35 : entry.isToday ? 0.52 : 1;
                    return (
                      <Cell
                        key={`ok-${entry.day}`}
                        fill="var(--chart-1)"
                        fillOpacity={opacity}
                      />
                    );
                  })}
                </Bar>
                <Bar
                  dataKey="failed"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={18}
                  isAnimationActive={false}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={(_, idx) => {
                    const hit = chartData[idx];
                    if (hit) setHoveredDay(hit.day);
                  }}
                  onClick={(_, idx) => {
                    const hit = chartData[idx];
                    if (hit) {
                      setSelectedDay((prev) =>
                        prev === hit.day ? null : hit.day,
                      );
                    }
                  }}
                >
                  <LabelList
                    dataKey="failed"
                    position="top"
                    fill="var(--ink-3)"
                    fontSize={12}
                  />
                  {chartData.map((entry) => {
                    const dimmed =
                      activeDayIso !== null && activeDayIso !== entry.day;
                    const opacity = dimmed ? 0.35 : entry.isToday ? 0.52 : 1;
                    return (
                      <Cell
                        key={`fail-${entry.day}`}
                        fill="#d97706"
                        fillOpacity={opacity}
                      />
                    );
                  })}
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
                      {selectedEntry.label} ({selectedEntry.dateFull})
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.chart.succeeded")}:{" "}
                      <strong className="text-ink">
                        {selectedEntry.succeeded.toLocaleString()}
                      </strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.chart.failed")}:{" "}
                      <strong className="text-amber-800">
                        {selectedEntry.failed.toLocaleString()}
                      </strong>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {t("monitoring.chart.successRate", {
                        rate: dayRate(
                          selectedEntry.succeeded,
                          selectedEntry.failed,
                        ),
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/admin/audit?action=Auth.LoginFailed&datePreset=7days"
                      className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline"
                    >
                      {t("monitoring.security.openAudit")}
                      <ChevronRight size={13} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSelectedDay(null)}
                      aria-label={t("monitoring.chart.closeDetail", {
                        defaultValue: "Close",
                      })}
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
