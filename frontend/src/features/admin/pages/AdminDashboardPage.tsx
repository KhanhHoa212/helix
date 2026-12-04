import type { CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BrainCircuit,
  ChevronRight,
  Cpu,
  Database,
  FileCheck2,
  KeyRound,
  LockKeyhole,
  MailWarning,
  ServerCog,
  ShieldX,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import type { AuditLog } from "@/features/admin/types";
import type { SystemMonitoring } from "@/features/admin/api/systemMonitoringApi";
import { useUserSummary } from "@/features/admin/hooks/useUsers";
import { auditApi } from "@/features/admin/api/auditApi";
import { useSystemMonitoring } from "@/features/admin/hooks/useSystemMonitoring";
import {
  MonitoringDonutCard,
  type DonutSegment,
} from "@/features/admin/components/monitoring/MonitoringDonutCard";
import {
  Panel,
  SignInChart,
} from "@/features/admin/components/monitoring/MonitoringBlocks";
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
  QUEUE_ICONS,
  STATUS_META,
  Skeleton,
  bySeverity,
  formatAge,
  formatWhen,
  needsAttention,
} from "@/features/admin/components/monitoring/monitoringUi";
import {
  AdminActivationTile,
  AdminAttentionTile,
  AdminHeroTile,
  AdminSystemPulseTile,
  countAdminTodos,
} from "@/features/admin/components/overview/AdminOverviewTiles";
import {
  formatAuditAction,
  formatAuditActor,
  formatAuditEntity,
} from "@/features/admin/utils/auditDisplay";
import { resolveAuditTarget } from "@/features/admin/utils/auditTarget";
import ClassAssistantStatsCard from "@/features/admin/components/ClassAssistantStatsCard";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

const ROLE_MIX_META = [
  {
    role: "Student",
    count: "studentCount",
    label: "dashboard.roleStudents",
    color: "#0d79c7",
  },
  {
    role: "Mentor",
    count: "mentorCount",
    label: "dashboard.roleMentors",
    color: "#1392ec",
  },
  {
    role: "Coordinator",
    count: "coordinatorCount",
    label: "dashboard.roleCoordinators",
    color: "#f3703f",
  },
  {
    role: "HopeSchoolRepresentative",
    count: "hopeSchoolRepresentativeCount",
    label: "dashboard.roleHopeSchoolReps",
    color: "#16a34a",
  },
  {
    role: "Admin",
    count: "adminCount",
    label: "dashboard.roleAdministrators",
    color: "var(--chart-admin)",
  },
] as const;

const bentoPanelCls = "rounded-[22px] border-[var(--blue-100)]";

/**
 * The admin's front door: Student-inspired bento visual cadence reimagined for system governance —
 * dynamic command hero, live online beacon, interactive role mix donut, 7-day sign-in analytics,
 * waiting action checklist, and live audit trail.
 */
export default function AdminDashboardPage() {
  const { t, i18n } = useTranslation("admin");
  const { user } = useAuth();
  const navigate = useNavigate();
  const summaryQuery = useUserSummary();
  const monitoringQuery = useSystemMonitoring();
  const summary = summaryQuery.data;
  const monitoring = monitoringQuery.data;

  const today = new Intl.DateTimeFormat(
    i18n.language.startsWith("vi") ? "vi-VN" : "en-GB",
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Asia/Ho_Chi_Minh",
    },
  ).format(new Date());

  const todoCount = countAdminTodos(monitoring);

  const jumpToTodos = () => {
    const el = document.getElementById("admin-todos");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } else if ((monitoring?.people.pendingImportBatches ?? 0) > 0) {
      navigate("/admin/import-reviews");
    } else {
      navigate("/admin/monitoring");
    }
  };

  const roleSegments: DonutSegment[] = summary
    ? ROLE_MIX_META.map((row) => {
        const count = summary[row.count];
        const online = monitoring?.people.activeByRole?.[row.role] ?? 0;
        const roleLabel = t(row.label);
        const onlineLabel =
          online > 0
            ? t("home.roles.online", { count: online })
            : t("home.roles.offline");
        return {
          key: row.role,
          label: roleLabel,
          value: count,
          color: row.color,
          hint: onlineLabel,
          detailItems: [
            {
              id: `${row.role}-total`,
              label: roleLabel,
              sublabel: onlineLabel,
              value: t("home.roles.accountsUnit", { count }),
              tone: online > 0 ? "success" : "neutral",
              to: `/admin/users?role=${encodeURIComponent(row.role)}`,
            },
          ],
          actionLabel: t("home.roles.openRoleList", { role: roleLabel }),
          actionTo: `/admin/users?role=${encodeURIComponent(row.role)}`,
        };
      })
    : [];

  let riseOrder = 0;
  const riseStyle = (): CSSProperties =>
    ({
      "--i": riseOrder++,
    }) as CSSProperties;

  return (
    <>
      <style>{`
        @media (prefers-reduced-motion:no-preference){
          .admin-rise{animation:admin-rise .55s cubic-bezier(.2,.8,.3,1) both;animation-delay:calc(var(--i) * 65ms)}
        }
        @keyframes admin-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
      `}</style>

      <div className="mx-auto grid w-full max-w-[1760px] gap-4 pb-8">
        {/* 1. Surface Hero Bento Row: Command Hero (6) + Live Beacon (3) + Stacked Status Pills (3) */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6 xl:grid-cols-12">
          <div
            className="admin-rise min-w-0 md:col-span-6 xl:col-span-6"
            style={riseStyle()}
          >
            <AdminHeroTile
              todayLabel={today}
              userName={user?.fullName}
              summary={summary}
              monitoring={monitoring}
              todoCount={todoCount}
              onNavigate={navigate}
            />
          </div>

          <div
            className="admin-rise min-w-0 md:col-span-3 xl:col-span-3"
            style={riseStyle()}
          >
            <AdminSystemPulseTile
              monitoring={monitoring}
              summary={summary}
              isFetching={monitoringQuery.isFetching}
              onOpenMonitoring={() => navigate("/admin/monitoring")}
              onJumpToTodos={jumpToTodos}
            />
          </div>

          <div
            className="admin-rise grid min-w-0 gap-4 md:col-span-3 xl:col-span-3"
            style={riseStyle()}
          >
            <AdminAttentionTile todoCount={todoCount} onClick={jumpToTodos} />
            <AdminActivationTile
              summary={summary}
              activeByRole={monitoring?.people.activeByRole}
              onSelectRole={(role) =>
                navigate(`/admin/users?role=${encodeURIComponent(role)}`)
              }
            />
          </div>
        </div>

        {/* 2. Visual Analytics Bento Row: 7-Day Sign-In Chart (7) + Interactive Role Mix Donut (5) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="admin-rise min-w-0 lg:col-span-7" style={riseStyle()}>
            <SignInChart
              data={monitoring}
              className={cn(bentoPanelCls, "h-full")}
            />
          </div>

          <div className="admin-rise min-w-0 lg:col-span-5" style={riseStyle()}>
            <MonitoringDonutCard
              title={t("dashboard.accountMix")}
              description={t("home.roles.description")}
              totalLabel={t("home.roles.totalLabel")}
              segments={roleSegments}
              loading={summaryQuery.isLoading && !summary}
              emptyTitle={t("dashboard.accountMix")}
              emptyBody={t("home.roles.description")}
              closeLabel={t("home.roles.closeDetail")}
              inspectHint={t("home.roles.inspectHint")}
              className={cn(bentoPanelCls, "h-full")}
            />
          </div>
        </div>

        {/* 3. Academic AI assistant, last 30 days; each tile opens its monitoring tab */}
        <div className="admin-rise min-w-0" style={riseStyle()}>
          <ClassAssistantStatsCard />
        </div>

        {/* 4. Action Center & Audit Feed Row: Waiting Todos (5) + Recent Activity (7) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div
            id="admin-todos"
            className="admin-rise min-w-0 lg:col-span-5"
            style={riseStyle()}
          >
            <TodoPanel data={monitoring} />
          </div>

          <div className="admin-rise min-w-0 lg:col-span-7" style={riseStyle()}>
            <RecentActivity />
          </div>
        </div>
      </div>
    </>
  );
}

interface Todo {
  key: string;
  icon: LucideIcon;
  tone: "warning" | "danger" | "neutral";
  title: string;
  detail: string;
  to: string;
}

/** What is waiting for an administrator right now. Empty means nothing to do, and says so. */
function TodoPanel({ data }: { data: SystemMonitoring | undefined }) {
  const { t } = useTranslation("admin");
  const todos: Todo[] = [];
  if (data) {
    if (needsAttention(data.database.status))
      todos.push({
        key: "database",
        icon: Database,
        tone: data.database.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.database"),
        detail:
          databaseReason(data.database) ??
          t(`monitoring.status.${data.database.status}`),
        to: "/admin/monitoring?tab=server",
      });
    if (needsAttention(data.server.status))
      todos.push({
        key: "server",
        icon: ServerCog,
        tone: data.server.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.server.title"),
        detail: serverReason(data),
        to: "/admin/monitoring?tab=server",
      });
    if (needsAttention(data.ai.status))
      todos.push({
        key: "ai",
        icon: BrainCircuit,
        tone: data.ai.status === "Critical" ? "danger" : "warning",
        title: t("monitoring.ai.title"),
        detail: aiReason(data.ai),
        to: "/admin/monitoring?tab=server",
      });
    for (const worker of [...data.workers]
      .sort(bySeverity)
      .filter((w) => needsAttention(w.status)))
      todos.push({
        key: `worker-${worker.key}`,
        icon: Cpu,
        tone: worker.status === "Critical" ? "danger" : "warning",
        title: workerName(worker.key),
        detail: workerReason(worker) ?? t(`monitoring.status.${worker.status}`),
        to: "/admin/monitoring?tab=server",
      });
    if (data.security.today.tokenReuse > 0)
      todos.push({
        key: "token",
        icon: ShieldX,
        tone: "danger",
        title: t("home.todo.tokenReuse", {
          count: data.security.today.tokenReuse,
        }),
        detail: t("home.todo.tokenReuseDetail"),
        to: "/admin/audit?action=Auth.RefreshTokenReuse&datePreset=today",
      });
    for (const queue of [...data.queues]
      .sort(bySeverity)
      .filter((q) => needsAttention(q.status)))
      todos.push({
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
        to: "/admin/monitoring?tab=queues",
      });
    if (data.people.pendingImportBatches > 0) {
      const oldestAge = data.people.oldestPendingImportAt
        ? Math.max(
            0,
            Math.round(
              (new Date(data.checkedAt).getTime() -
                new Date(data.people.oldestPendingImportAt).getTime()) /
                1000,
            ),
          )
        : null;
      todos.push({
        key: "imports",
        icon: FileCheck2,
        tone: "warning",
        title: t("home.todo.imports", {
          count: data.people.pendingImportBatches,
        }),
        detail:
          oldestAge !== null
            ? t("home.todo.importsDetail", {
                age: formatAge(oldestAge),
              })
            : t("home.todo.importsDetailNoAge"),
        to: "/admin/import-reviews",
      });
    }
    if (data.people.pendingAccounts > 0)
      todos.push({
        key: "pending",
        icon: MailWarning,
        tone: "neutral",
        title: t("home.todo.pending", { count: data.people.pendingAccounts }),
        detail: t("home.todo.pendingDetail"),
        to: "/admin/users?status=Pending",
      });
    if (data.people.lockedAccounts > 0)
      todos.push({
        key: "locked",
        icon: LockKeyhole,
        tone: "warning",
        title: t("home.todo.locked", { count: data.people.lockedAccounts }),
        detail: t("home.todo.lockedDetail"),
        to: "/admin/audit?action=Auth.AccountLocked&datePreset=7days",
      });
    if (data.security.today.loginFailed >= 10)
      todos.push({
        key: "failed",
        icon: KeyRound,
        tone: "warning",
        title: t("home.todo.loginFailed", {
          count: data.security.today.loginFailed,
        }),
        detail: t("home.todo.loginFailedDetail"),
        to: "/admin/audit?action=Auth.LoginFailed&datePreset=today",
      });
  }

  return (
    <Panel
      flush
      className={cn(bentoPanelCls, "h-full")}
      title={t("home.todo.title")}
      description={t("home.todo.description")}
    >
      {!data ? (
        <div aria-busy="true" className="space-y-4 px-4 sm:px-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className={cn("h-3", i === 1 ? "w-1/2" : "w-2/3")} />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : todos.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center sm:px-5">
          <span className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <STATUS_META.Healthy.icon size={22} aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">
            {t("home.todo.emptyTitle")}
          </p>
          <p className="mt-0.5 max-w-xs text-sm text-ink-muted">
            {t("home.todo.emptyBody")}
          </p>
        </div>
      ) : (
        <ul className="px-2 sm:px-3">
          {todos.slice(0, 6).map((todo) => {
            const Icon = todo.icon;
            return (
              <li key={todo.key}>
                <Link
                  to={todo.to}
                  className="group flex items-center gap-3 rounded-2xl px-2.5 py-2.5 transition-colors hover:bg-[var(--blue-50)]/70"
                >
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none",
                      todo.tone === "danger"
                        ? "bg-red-50 text-red-700"
                        : todo.tone === "warning"
                          ? "bg-[var(--orange-100)] text-[var(--orange-700)]"
                          : "bg-[var(--blue-50)] text-[var(--blue-700)]",
                    )}
                  >
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {todo.title}
                    </span>
                    <span className="block truncate text-xs text-ink-subtle">
                      {todo.detail}
                    </span>
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden="true"
                    className="shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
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

function lowerFirst(text: string) {
  return text.charAt(0).toLocaleLowerCase() + text.slice(1);
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HX";
  const first = parts.length > 1 ? parts[parts.length - 2][0] : "";
  return (first + parts[parts.length - 1][0]).toUpperCase();
}

/** Who changed what, newest first: one sentence per change, the changed record is a link when it has a page. */
function RecentActivity() {
  const { t, i18n } = useTranslation("admin");
  // Sign-ins already have their own chart; the feed is for changes people made.
  const query = useQuery({
    queryKey: ["admin", "audit", "recent-changes"],
    queryFn: ({ signal }) =>
      auditApi.list(
        { pageNumber: 1, pageSize: 6, excludeSignIns: true },
        { signal },
      ),
    staleTime: 30_000,
  });
  const logs = query.data?.items;

  return (
    <Panel
      flush
      className={cn(bentoPanelCls, "h-full")}
      title={t("home.activity.title")}
      description={t("home.activity.description")}
      action={
        <Link
          to="/admin/audit"
          className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--blue-50)] px-3 text-xs font-semibold text-[var(--blue-800)] transition-colors hover:bg-[var(--blue-100)]"
        >
          <span>{t("home.activity.viewAll")}</span>
          <ChevronRight size={13} aria-hidden="true" />
        </Link>
      }
    >
      {query.isError ? (
        <p className="px-4 text-sm text-ink-muted sm:px-5">
          {t("home.activity.error")}
        </p>
      ) : !logs ? (
        <div aria-busy="true" className="space-y-4 px-4 sm:px-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className={cn("h-3", i % 2 ? "w-1/2" : "w-3/4")} />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </div>
      ) : logs.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-ink-muted sm:px-5">
          {t("home.activity.empty")}
        </p>
      ) : (
        <ul className="px-2 sm:px-3">
          {logs.map((log: AuditLog) => {
            const actor = formatAuditActor(log.actorName, log.actorUserId);
            const target = resolveAuditTarget(log);
            const entity =
              log.entityName || formatAuditEntity(log.entityType, log.entityId);
            return (
              <li
                key={log.id}
                className="flex items-start gap-3 rounded-2xl px-2.5 py-2.5 transition-colors hover:bg-slate-50/90"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-100">
                  {log.actorName ? initials(log.actorName) : "HX"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-ink-muted">
                    <span className="font-semibold text-ink">{actor}</span>{" "}
                    <span>{lowerFirst(formatAuditAction(log.action))}</span>
                    {entity !== "—" && (
                      <>
                        {" · "}
                        {target?.kind === "route" ? (
                          <Link
                            to={target.to}
                            className="font-medium text-brand-700 hover:underline"
                          >
                            {entity}
                          </Link>
                        ) : (
                          <span className="font-medium text-ink">{entity}</span>
                        )}
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-subtle">
                    {formatWhen(log.createdAt, i18n.language)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
