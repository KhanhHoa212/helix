import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { Button, MetricStrip, Section } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { useUserSummary } from "@/features/admin/hooks/useUsers";
import ClassAssistantStatsCard from "@/features/admin/components/ClassAssistantStatsCard";

function formatCount(value: number | undefined): string {
  return typeof value === "number" ? `${value}` : "…";
}

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const { t } = useTranslation("admin");

  // One HTTP request + one GROUP BY query feeds every counter below.
  const summaryQuery = useUserSummary();
  const summary = summaryQuery.data;

  const totalUsers = summary?.totalUsers;
  const activeUsers = summary?.activeUsers;
  const pendingUsers = summary?.pendingUsers;
  const inactiveUsers = summary?.inactiveUsers;
  const activeNote =
    typeof totalUsers === "number" &&
    totalUsers > 0 &&
    typeof activeUsers === "number"
      ? t("dashboard.enabledPercent", {
          percent: ((activeUsers / totalUsers) * 100).toFixed(1),
        })
      : t("dashboard.liveFromServer");

  const priorities = [
    {
      icon: ShieldCheck,
      title: t("dashboard.priorityAccessTitle"),
      detail: t("dashboard.priorityAccessDesc"),
      label: t("dashboard.priorityAccessLabel"),
    },
    {
      icon: UserCog,
      title: t("dashboard.prioritySetupTitle"),
      detail: t("dashboard.prioritySetupDesc"),
      label: t("dashboard.prioritySetupLabel"),
    },
    {
      icon: CheckCircle2,
      title: t("dashboard.priorityAuditTitle"),
      detail: t("dashboard.priorityAuditDesc"),
      label: t("dashboard.priorityAuditLabel"),
    },
  ];

  const liveRoleMix = [
    { label: t("dashboard.roleStudents"), value: summary?.studentCount },
    { label: t("dashboard.roleMentors"), value: summary?.mentorCount },
    {
      label: t("dashboard.roleCoordinators"),
      value: summary?.coordinatorCount,
    },
    {
      label: t("dashboard.roleHopeSchoolReps"),
      value: summary?.hopeSchoolRepresentativeCount,
    },
    { label: t("dashboard.roleAdministrators"), value: summary?.adminCount },
  ];
  const roleMax = Math.max(
    1,
    ...liveRoleMix.map((item) =>
      typeof item.value === "number" ? item.value : 0,
    ),
  );

  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="admin"
        eyebrow={t("dashboard.eyebrow")}
        title={<>{t("dashboard.title")}</>}
        accent={t("dashboard.accent")}
        description={t("dashboard.description")}
        image="/assets/roles/admin-dashboard.jpg"
        imageAlt={t("dashboard.imageAlt")}
        meta={[
          { icon: Activity, label: t("dashboard.monitoring") },
          { icon: Users, label: t("dashboard.fiveRoles") },
          { icon: Clock3, label: t("dashboard.dailyAudit") },
        ]}
        actions={
          <>
            <Button
              icon={UserPlus}
              onClick={() => navigate("/admin/users?create=true")}
            >
              {t("dashboard.createUser")}
            </Button>
            <Button
              variant="light"
              icon={FileSpreadsheet}
              onClick={() => navigate("/admin/users/import")}
            >
              {t("dashboard.importStudents")}
            </Button>
            <Button
              variant="light"
              icon={Users}
              onClick={() => navigate("/admin/users")}
            >
              {t("dashboard.manageUsers")}
            </Button>
          </>
        }
        status={{
          short: "HX",
          title: t("dashboard.helixAdmin"),
          detail: t("dashboard.identityWorkspace"),
          state: t("dashboard.ready"),
        }}
      />

      <MetricStrip
        items={[
          {
            label: t("dashboard.totalUsers"),
            value: formatCount(totalUsers),
            note: t("dashboard.acrossRoles"),
          },
          {
            label: t("dashboard.activeAccounts"),
            value: formatCount(activeUsers),
            note: activeNote,
          },
          {
            label: t("dashboard.awaitingReview"),
            value: formatCount(pendingUsers),
            note: t("dashboard.needsAttention"),
            tone: "warning",
          },
          {
            label: t("dashboard.restricted"),
            value: formatCount(inactiveUsers),
            note: t("dashboard.lockedOrDisabled"),
          },
        ]}
      />

      {summaryQuery.error ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-4 py-3 text-xs text-ink-muted shadow-sm"
          role="alert"
        >
          <span>{t("dashboard.liveCountersUnavailable")}</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void summaryQuery.refetch()}
          >
            {t("dashboard.retry")}
          </Button>
        </div>
      ) : null}

      <ClassAssistantStatsCard />

      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(300px,0.6fr)] gap-5 max-lg:grid-cols-1">
        <Section
          title={t("dashboard.todayPriorities")}
          description={t("dashboard.todayPrioritiesDesc")}
          actions={
            <Button variant="ghost" onClick={() => navigate("/admin/audit")}>
              {t("dashboard.openAuditLog")} <ArrowRight size={16} />
            </Button>
          }
        >
          <div className="grid gap-2">
            {priorities.map(({ icon: Icon, title, detail, label }, index) => (
              <button
                key={title}
                type="button"
                onClick={() =>
                  navigate(index === 2 ? "/admin/audit" : "/admin/users")
                }
                className="group grid min-h-[76px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-white px-4 py-3 text-left transition hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 max-sm:grid-cols-[40px_minmax(0,1fr)]"
              >
                <span className="grid h-11 w-11 place-items-center rounded-md bg-brand-50 text-brand-700 group-hover:bg-white max-sm:h-10 max-sm:w-10">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <span className="grid min-w-0 gap-1">
                  <strong className="text-sm text-ink">{title}</strong>
                  <small className="text-xs leading-5 text-ink-muted">
                    {detail}
                  </small>
                </span>
                <span className="rounded-full bg-surface-muted px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted max-sm:col-start-2 max-sm:w-fit">
                  {label}
                </span>
              </button>
            ))}
          </div>
        </Section>

        <Section
          title={t("dashboard.accountMix")}
          description={t("dashboard.accountMixDesc")}
        >
          <div className="grid gap-5">
            {liveRoleMix.map((item) => {
              const width =
                typeof item.value === "number" && roleMax > 0
                  ? Math.max(8, Math.round((item.value / roleMax) * 100))
                  : 8;
              return (
                <div className="grid gap-2" key={item.label}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-ink-muted">
                      {item.label}
                    </span>
                    <strong className="text-ink">
                      {formatCount(item.value)}
                    </strong>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-brand-50">
                    <span
                      className="block h-full rounded-full bg-gradient-to-r from-brand-700 to-brand-600"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
    </div>
  );
}
