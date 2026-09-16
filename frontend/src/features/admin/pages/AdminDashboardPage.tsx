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

const roleMix = [
  { label: "Students", value: "346", width: "w-[82%]" },
  { label: "Mentors", value: "46", width: "w-[46%]" },
  { label: "Coordinators", value: "28", width: "w-[31%]" },
  { label: "Administrators", value: "8", width: "w-[16%]" },
];

export default function AdminDashboardPage() {
  const navigate = useNavigate();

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
          { label: "Total users", value: "428", note: "Across five roles" },
          { label: "Active accounts", value: "397", note: "92.8% enabled" },
          {
            label: "Awaiting review",
            value: "21",
            note: "Needs attention",
            tone: "warning",
          },
          { label: "Restricted", value: "10", note: "Locked or disabled" },
        ]}
      />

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
            {roleMix.map((item) => (
              <div className="grid gap-2" key={item.label}>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-ink-muted">
                    {item.label}
                  </span>
                  <strong className="text-ink">{item.value}</strong>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-brand-50">
                  <span
                    className={`block h-full rounded-full bg-gradient-to-r from-brand-700 to-brand-600 ${item.width}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
