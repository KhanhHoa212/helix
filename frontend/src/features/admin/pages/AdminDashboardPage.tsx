import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { Button, MetricStrip, Section } from "@/components/ui";
import {
  useAdminRoleStats,
  useUsers,
} from "@/features/admin/hooks/useUsers";

function formatCount(value: number | undefined): string {
  return typeof value === "number" ? `${value}` : "…";
}

const priorities = [
  {
    icon: ShieldCheck,
    title: "Review account access",
    detail: "Verify role changes and recently disabled accounts.",
    label: "Security",
  },
  {
    icon: UserCog,
    title: "Complete account setup",
    detail: "Check profiles that still need role or status confirmation.",
    label: "Accounts",
  },
  {
    icon: CheckCircle2,
    title: "Finish the daily audit",
    detail: "Confirm that important administrative actions are recorded.",
    label: "Audit",
  },
];

export default function AdminDashboardPage() {
  const navigate = useNavigate();

  const { data: totalData, error: totalError, refetch: refetchTotal } = useUsers({
    pageNumber: 1,
    pageSize: 1,
  });
  const { data: activeData } = useUsers({
    status: "Active",
    pageNumber: 1,
    pageSize: 1,
  });
  const { data: pendingData } = useUsers({
    status: "Pending",
    pageNumber: 1,
    pageSize: 1,
  });
  const { data: inactiveData } = useUsers({
    status: "Inactive",
    pageNumber: 1,
    pageSize: 1,
  });
  const [studentStats, mentorStats, coordinatorStats, hopeSchoolStats, adminStats] =
    useAdminRoleStats();

  const totalUsers = totalData?.totalCount;
  const activeUsers = activeData?.totalCount;
  const pendingUsers = pendingData?.totalCount;
  const inactiveUsers = inactiveData?.totalCount;
  const activeNote =
    typeof totalUsers === "number" &&
    totalUsers > 0 &&
    typeof activeUsers === "number"
      ? `${((activeUsers / totalUsers) * 100).toFixed(1)}% enabled`
      : "Live from server";

  const liveRoleMix = [
    { label: "Students", value: studentStats.data?.totalCount },
    { label: "Mentors", value: mentorStats.data?.totalCount },
    { label: "Coordinators", value: coordinatorStats.data?.totalCount },
    {
      label: "Hope School reps",
      value: hopeSchoolStats.data?.totalCount,
    },
    { label: "Administrators", value: adminStats.data?.totalCount },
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
        eyebrow="SYSTEM ADMINISTRATION · OVERVIEW"
        title={<>Keep every account </>}
        accent="secure and ready."
        description="A focused workspace for access control, account operations, and system oversight."
        image="/assets/roles/admin-dashboard.jpg"
        imageAlt="An administrator reviewing the HELIX workspace"
        meta={[
          { icon: Activity, label: "System monitoring" },
          { icon: Users, label: "Five managed roles" },
          { icon: Clock3, label: "Daily audit routine" },
        ]}
        actions={
          <>
            <Button
              icon={UserPlus}
              onClick={() => navigate("/admin/users/new")}
            >
              Create user
            </Button>
            <Button
              variant="light"
              icon={Users}
              onClick={() => navigate("/admin/users")}
            >
              Manage users
            </Button>
          </>
        }
        status={{
          short: "HX",
          title: "HELIX administration",
          detail: "Identity and access workspace",
          state: "Ready",
        }}
      />

      <MetricStrip
        items={[
          {
            label: "Total users",
            value: formatCount(totalUsers),
            note: "Across five roles",
          },
          {
            label: "Active accounts",
            value: formatCount(activeUsers),
            note: activeNote,
          },
          {
            label: "Awaiting review",
            value: formatCount(pendingUsers),
            note: "Needs attention",
            tone: "warning",
          },
          {
            label: "Restricted",
            value: formatCount(inactiveUsers),
            note: "Locked or disabled",
          },
        ]}
      />

      {totalError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-white px-4 py-3 text-xs text-ink-muted shadow-sm"
          role="alert"
        >
          <span>
            Live counters are temporarily unavailable. Showing the last known
            values where possible.
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void refetchTotal()}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(300px,0.6fr)] gap-5 max-lg:grid-cols-1">
        <Section
          title="Today's administration priorities"
          description="The most important checks for a clean and secure workspace."
          actions={
            <Button variant="ghost" onClick={() => navigate("/admin/audit")}>
              Open audit log <ArrowRight size={16} />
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
          title="Account mix"
          description="A compact view of the HELIX community."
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
