import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BellRing,
  Clock3,
  Database,
  FileSpreadsheet,
  Server,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import type { SystemMonitoring } from "@/features/admin/api/systemMonitoringApi";
import type { UserSummary } from "@/features/admin/types";
import {
  formatClock,
  Skeleton,
  STATUS_META,
} from "@/features/admin/components/monitoring/monitoringUi";
import { attentionNames } from "@/features/admin/components/monitoring/SystemStatusStrip";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { vietnamHour } from "@/shared/utils/vietnamTime";

/** Shared rounded bento frame inspired by HELIX's Student surface language. */
export const adminTile =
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

/** Count how many actionable items are currently queued for an administrator. */
export function countAdminTodos(data: SystemMonitoring | undefined): number {
  if (!data) return 0;
  let total = 0;
  if (data.database.status === "Warning" || data.database.status === "Critical")
    total += 1;
  if (data.server.status === "Warning" || data.server.status === "Critical")
    total += 1;
  if (data.ai.status === "Warning" || data.ai.status === "Critical") total += 1;
  total += data.workers.filter(
    (w) => w.status === "Warning" || w.status === "Critical",
  ).length;
  if (data.security.today.tokenReuse > 0) total += 1;
  total += data.queues.filter(
    (q) => q.status === "Warning" || q.status === "Critical",
  ).length;
  if (data.people.pendingImportBatches > 0) total += 1;
  if (data.people.pendingAccounts > 0) total += 1;
  if (data.people.lockedAccounts > 0) total += 1;
  if (data.security.today.loginFailed >= 10) total += 1;
  return total;
}

/**
 * Executive Command Hero: dynamic greeting, immediate system summary,
 * 3D tactile quick-create CTA, and a 4-stop Admin Operations metro line.
 */
export function AdminHeroTile({
  todayLabel,
  userName,
  summary,
  monitoring,
  todoCount,
  onNavigate,
}: {
  todayLabel: string;
  userName?: string | null;
  summary: UserSummary | undefined;
  monitoring: SystemMonitoring | undefined;
  todoCount: number;
  onNavigate: (to: string) => void;
}) {
  const { t } = useTranslation("admin");
  const hour = vietnamHour();
  const greetingPrefix =
    hour < 12
      ? t("home.hero.greetingMorning")
      : hour < 18
        ? t("home.hero.greetingAfternoon")
        : t("home.hero.greetingEvening");

  const displayName = userName?.trim() || t("home.hero.fallbackName");
  const onlineCount = monitoring?.people.activeUsers ?? 0;

  const headlineSummary = !monitoring
    ? t("home.hero.summaryLoading")
    : todoCount > 0
      ? t("home.hero.summaryAttention", {
          count: todoCount,
          online: onlineCount,
        })
      : t("home.hero.summaryClear", { online: onlineCount });

  const quickLinks = [
    {
      label: t("dashboard.importStudents"),
      to: "/admin/users/import",
      icon: FileSpreadsheet,
    },
    {
      label: t("dashboard.manageUsers"),
      to: "/admin/users",
      icon: Users,
    },
    {
      label: t("dashboard.monitoring"),
      to: "/admin/monitoring",
      icon: Activity,
    },
  ];

  const pendingImports = monitoring?.people.pendingImportBatches ?? 0;
  const pendingAccounts =
    summary?.pendingUsers ?? monitoring?.people.pendingAccounts ?? 0;
  const activeAccounts = summary?.activeUsers ?? 0;
  const dbLatency = monitoring?.database.latencyMs;

  const opsRoute = [
    {
      label: t("home.hero.stepImports"),
      hint:
        pendingImports > 0
          ? t("home.hero.stepImportsWait", { count: pendingImports })
          : t("home.hero.stepImportsClear"),
      to: "/admin/import-reviews",
      color: pendingImports > 0 ? "var(--orange-600)" : "var(--blue-600)",
    },
    {
      label: t("home.hero.stepAccounts"),
      hint:
        pendingAccounts > 0
          ? t("home.hero.stepAccountsPending", { count: pendingAccounts })
          : t("home.hero.stepAccountsActive", { count: activeAccounts }),
      to: pendingAccounts > 0 ? "/admin/users?status=Pending" : "/admin/users",
      color: "var(--orange-500)",
    },
    {
      label: t("home.hero.stepHealth"),
      hint:
        dbLatency !== null && dbLatency !== undefined
          ? `${dbLatency} ms`
          : monitoring
            ? t(`monitoring.status.${monitoring.overall}`)
            : "—",
      to: "/admin/monitoring",
      color: "#16a34a",
    },
  ];

  return (
    <section
      className={cn(
        adminTile,
        "dashboard-hero-surface flex min-h-[250px] flex-col overflow-hidden",
      )}
    >
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <p className="m-0 text-xs font-medium capitalize text-ink-muted">
          {t("home.hero.eyebrow", { date: todayLabel })}
        </p>

        <h1 className="m-0 mt-1.5 text-[clamp(1.55rem,2.2vw,2.15rem)] font-extrabold leading-[1.14] tracking-tight text-[var(--blue-950)]">
          {greetingPrefix}
          <span className="text-brand-600">{displayName}</span>
        </h1>

        <p className="m-0 mt-2 max-w-[36rem] text-sm leading-relaxed text-ink-muted">
          {headlineSummary}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("/admin/users?create=true")}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-[var(--orange-600)] px-4 text-[13px] font-semibold text-white shadow-[0_3px_0_var(--orange-800)] transition-all hover:bg-[var(--orange-700)] active:translate-y-px active:shadow-[0_2px_0_var(--orange-800)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-900)]"
          >
            <UserPlus size={15} aria-hidden="true" />
            <span>{t("dashboard.createUser")}</span>
          </button>

          {quickLinks.map(({ label, to, icon: Icon }) => (
            <button
              key={to}
              type="button"
              onClick={() => onNavigate(to)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-[13px] font-medium text-ink transition-colors hover:border-brand-200 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <Icon size={14} aria-hidden="true" className="text-brand-600" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Interactive 4-stop Admin Workflow Metro Strip */}
      <nav
        aria-label={t("home.hero.opsTitle")}
        className="border-t border-[var(--blue-100)] bg-slate-50/80 px-5 py-3 sm:px-6"
      >
        <p className="m-0 mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
          {t("home.hero.opsTitle")}
        </p>
        <ol className="m-0 grid list-none grid-cols-4 items-start p-0">
          {opsRoute.map((stop, index) => (
            <li key={stop.label} className="relative flex justify-center">
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-[9px] h-[3px] w-full"
                style={{
                  background: opsRoute[index + 1]?.color ?? "#16a34a",
                }}
              />
              <button
                type="button"
                onClick={() => onNavigate(stop.to)}
                className="group/stop relative flex flex-col items-center gap-1 rounded-lg px-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
              >
                <span
                  className="h-[21px] w-[21px] rounded-full border-[3px] bg-white transition-transform duration-150 group-hover/stop:scale-110 motion-reduce:transition-none"
                  style={{ borderColor: stop.color }}
                />
                <span className="text-[11px] font-semibold leading-tight text-ink group-hover/stop:text-brand-700 sm:text-xs">
                  {stop.label}
                </span>
                <span className="text-[11px] text-ink-subtle">{stop.hint}</span>
              </button>
            </li>
          ))}
          <li className="relative flex justify-center">
            <span
              aria-hidden="true"
              className="absolute right-1/2 top-[9px] w-full border-t-[3px] border-dashed border-[#16a34a]"
            />
            <button
              type="button"
              onClick={() => onNavigate("/admin/audit")}
              className="group/stop relative flex flex-col items-center gap-1 rounded-lg px-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <span className="h-[21px] w-[21px] rounded-full border-[3px] border-dashed border-[#16a34a] bg-white transition-transform duration-150 group-hover/stop:scale-110 motion-reduce:transition-none" />
              <span className="text-[11px] font-semibold leading-tight text-ink group-hover/stop:text-brand-700 sm:text-xs">
                {t("home.hero.stepAudit")}
              </span>
              <span className="text-[11px] text-ink-subtle">
                {t("home.hero.stepAuditHint")}
              </span>
            </button>
          </li>
        </ol>
      </nav>
    </section>
  );
}

/** Live online sessions & infrastructure pulse card (Admin counterpart to CountdownTile). */
export function AdminSystemPulseTile({
  monitoring,
  summary,
  isFetching,
  onOpenMonitoring,
  onJumpToTodos,
}: {
  monitoring: SystemMonitoring | undefined;
  summary: UserSummary | undefined;
  isFetching: boolean;
  onOpenMonitoring: () => void;
  onJumpToTodos: () => void;
}) {
  const { t, i18n } = useTranslation("admin");
  const online = monitoring?.people.activeUsers ?? 0;
  const shownOnline = useCountUp(online);
  const status = monitoring?.overall ?? "Unknown";
  const meta = STATUS_META[status];
  const issues = monitoring ? attentionNames(monitoring) : [];

  const dotColor =
    status === "Critical"
      ? "bg-red-500"
      : status === "Warning"
        ? "bg-amber-500"
        : status === "Healthy"
          ? "bg-emerald-500"
          : "bg-slate-400";

  return (
    <section
      className={cn(adminTile, "flex min-w-0 flex-col p-5 sm:p-6")}
      aria-label={t("home.pulse.title")}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <p className="m-0 flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium text-ink-muted">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {status === "Healthy" && (
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 motion-safe:animate-ping" />
            )}
            <span
              className={cn(
                "relative inline-flex h-2.5 w-2.5 rounded-full",
                dotColor,
              )}
            />
          </span>
          <span className="truncate">{t("home.pulse.title")}</span>
        </p>

        {monitoring && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
              meta.soft,
              meta.text,
              meta.ring,
            )}
          >
            {t(`monitoring.status.${status}`)}
          </span>
        )}
      </div>

      {!monitoring ? (
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-3.5 w-28" />
        </div>
      ) : (
        <>
          <p className="m-0 mt-2 flex items-baseline gap-2 text-[var(--blue-950)]">
            <span className="text-[42px] font-extrabold leading-none tabular-nums tracking-tight">
              {shownOnline}
            </span>
            <span className="text-sm font-medium text-ink-muted">
              {t("home.pulse.unit")}
            </span>
          </p>

          <dl className="m-0 mt-4 grid min-w-0 grid-cols-1 gap-2 text-[13px]">
            <div className="flex min-w-0 items-center gap-2 text-ink">
              <Database
                size={14}
                className="shrink-0 text-[var(--blue-500)]"
                aria-hidden="true"
              />
              <dt className="sr-only">{t("home.pulse.dbLabel")}</dt>
              <dd className="m-0 min-w-0 flex-1 truncate font-medium">
                {monitoring.database.latencyMs !== null &&
                monitoring.database.status !== "Critical"
                  ? t("home.pulse.dbLatency", {
                      ms: monitoring.database.latencyMs,
                    })
                  : t("home.pulse.dbDown")}
              </dd>
            </div>

            <div className="flex min-w-0 items-center gap-2 text-ink-muted">
              <UserCheck
                size={14}
                className="shrink-0 text-[var(--blue-500)]"
                aria-hidden="true"
              />
              <dt className="sr-only">{t("dashboard.activeAccounts")}</dt>
              <dd className="m-0 min-w-0 flex-1 truncate tabular-nums">
                {summary
                  ? t("home.pulse.activeAccounts", {
                      active: summary.activeUsers,
                      total: summary.totalUsers,
                    })
                  : "—"}
              </dd>
            </div>

            <div className="flex min-w-0 items-center gap-2 text-ink-muted">
              <Clock3
                size={14}
                className="shrink-0 text-[var(--blue-500)]"
                aria-hidden="true"
              />
              <dt className="sr-only">{t("monitoring.strip.label")}</dt>
              <dd className="m-0 min-w-0 flex-1 truncate">
                {t("home.pulse.checkedAt", {
                  time: formatClock(monitoring.checkedAt, i18n.language),
                })}
                {isFetching ? " · …" : ""}
              </dd>
            </div>
          </dl>
        </>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        <button
          type="button"
          onClick={onOpenMonitoring}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--blue-50)] px-3.5 text-[13px] font-semibold text-[var(--blue-800)] transition-colors hover:bg-[var(--blue-100)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)]"
        >
          <Server size={14} aria-hidden="true" />
          <span>{t("home.pulse.openMonitoring")}</span>
        </button>

        {issues.length > 0 && (
          <button
            type="button"
            onClick={onJumpToTodos}
            className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-amber-50 px-3 text-[12px] font-semibold text-amber-800 transition-colors hover:bg-amber-100"
          >
            <AlertTriangle size={13} aria-hidden="true" />
            <span>{t("home.pulse.viewAlerts")}</span>
          </button>
        )}
      </div>
    </section>
  );
}

/** Top vibrant gradient card: highlights waiting work cleanly like Student's StreakTile. */
export function AdminAttentionTile({
  todoCount,
  onClick,
}: {
  todoCount: number;
  onClick: () => void;
}) {
  const { t } = useTranslation("admin");
  const shown = useCountUp(todoCount);
  const hasAttention = todoCount > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group/att flex w-full items-center gap-4 rounded-[22px] p-4 text-left shadow-[0_8px_24px_-12px_rgba(8,46,79,0.28)] transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-900)] motion-reduce:transition-none",
        hasAttention
          ? "bg-[linear-gradient(135deg,var(--orange-600),var(--orange-700))] text-white"
          : "bg-[linear-gradient(135deg,var(--blue-600),var(--blue-800))] text-white",
      )}
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 backdrop-blur-sm transition-transform duration-150 group-hover/att:scale-105 motion-reduce:transition-none">
        {hasAttention ? (
          <BellRing size={23} aria-hidden="true" />
        ) : (
          <ShieldCheck size={24} aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 flex items-baseline gap-2">
          <span className="text-[30px] font-extrabold leading-none tabular-nums">
            {shown}
          </span>
          <span className="truncate text-[13px] font-semibold">
            {hasAttention
              ? t("home.attention.label")
              : t("home.attention.clearTitle")}
          </span>
        </p>
        <p className="m-0 mt-1 truncate text-xs text-white/90">
          {hasAttention
            ? t("home.attention.pendingSub")
            : t("home.attention.clearSub")}
        </p>
      </div>
    </button>
  );
}

const LADDER_ROLES = [
  {
    role: "Student",
    countKey: "studentCount",
    labelKey: "dashboard.roleStudents",
  },
  {
    role: "Mentor",
    countKey: "mentorCount",
    labelKey: "dashboard.roleMentors",
  },
  {
    role: "Coordinator",
    countKey: "coordinatorCount",
    labelKey: "dashboard.roleCoordinators",
  },
  {
    role: "HopeSchoolRepresentative",
    countKey: "hopeSchoolRepresentativeCount",
    labelKey: "dashboard.roleHopeSchoolReps",
  },
  {
    role: "Admin",
    countKey: "adminCount",
    labelKey: "dashboard.roleAdministrators",
  },
] as const;

/** Bottom frosted blue card: account activation ratio + clickable 5-role shortcut bar. */
export function AdminActivationTile({
  summary,
  activeByRole,
  onSelectRole,
}: {
  summary: UserSummary | undefined;
  activeByRole: Partial<Record<string, number>> | undefined;
  onSelectRole: (role: string) => void;
}) {
  const { t } = useTranslation("admin");
  const percent =
    summary && summary.totalUsers > 0
      ? Math.round((summary.activeUsers / summary.totalUsers) * 100)
      : null;
  const shownPercent = useCountUp(percent ?? 0);

  return (
    <section
      className="flex flex-col justify-center gap-3 rounded-[22px] border border-[var(--blue-100)] bg-[var(--blue-50)] p-4 text-[var(--blue-900)] shadow-[0_1px_2px_rgb(8,46,79,0.03)]"
      aria-label={t("home.activation.title")}
    >
      <div className="flex items-center gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-[var(--blue-700)] shadow-xs">
          <Users size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-baseline gap-1.5">
            <span className="text-[28px] font-extrabold leading-none tabular-nums tracking-tight">
              {percent !== null ? `${shownPercent}%` : "—"}
            </span>
            <span className="truncate text-[13px] font-semibold">
              {t("home.activation.title")}
            </span>
          </p>
          <p className="m-0 mt-0.5 truncate text-xs text-[var(--blue-700)]">
            {summary
              ? `${summary.activeUsers}/${summary.totalUsers}`
              : t("home.metrics.acrossRoles")}
          </p>
        </div>
      </div>

      {/* Interactive 5-role shortcut chips */}
      <ol
        className="m-0 grid list-none grid-cols-5 gap-1.5 p-0"
        aria-label={t("home.activation.ladderLabel")}
      >
        {LADDER_ROLES.map((item) => {
          const count = summary?.[item.countKey] ?? 0;
          const online = activeByRole?.[item.role] ?? 0;
          const roleName = t(item.labelKey);
          const shortCode = t(`home.activation.roleShort.${item.role}`);
          return (
            <li key={item.role} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelectRole(item.role)}
                title={t("home.activation.roleTip", {
                  role: roleName,
                  count,
                  online,
                })}
                className={cn(
                  "flex w-full flex-col items-center rounded-xl px-1 py-1.5 text-center transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--blue-700)] motion-reduce:transition-none",
                  online > 0
                    ? "bg-[var(--blue-600)] text-white shadow-xs hover:bg-[var(--blue-700)]"
                    : "bg-white text-[var(--blue-800)] hover:bg-[var(--blue-100)]",
                )}
              >
                <span className="text-[11px] font-bold leading-none">
                  {shortCode}
                </span>
                <span
                  className={cn(
                    "mt-1 text-[10px] font-semibold tabular-nums leading-none",
                    online > 0 ? "text-white/90" : "text-ink-subtle",
                  )}
                >
                  {summary ? count : "—"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
