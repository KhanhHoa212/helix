import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Layers3,
  Plus,
  School,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { Button, MetricStrip, Section, StatusBadge } from "@/components/ui";

const programPulse = [
  {
    name: "English Foundations",
    detail: "8 classes · 184 learners",
    progress: "w-[72%]",
    value: "72%",
  },
  {
    name: "Communication Pathway",
    detail: "4 classes · 102 learners",
    progress: "w-[48%]",
    value: "48%",
  },
  {
    name: "Mentor Practice Track",
    detail: "2 classes · 36 learners",
    progress: "w-[31%]",
    value: "31%",
  },
];

const attentionItems = [
  {
    icon: Users,
    title: "Two classes need a mentor",
    detail: "Review mentor availability before scheduling sessions.",
    action: "Open classes",
    path: "/coordinator/classes",
  },
  {
    icon: CalendarDays,
    title: "Three schedules need review",
    detail: "Confirm recurring patterns before generating sessions.",
    action: "Review schedule",
    path: "/coordinator/classes",
  },
  {
    icon: AlertTriangle,
    title: "One class is near capacity",
    detail: "Check enrollment before placing additional students.",
    action: "View enrollment",
    path: "/coordinator/enrollment",
  },
];

export default function CoordinatorDashboardPage() {
  const navigate = useNavigate();

  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="coordinator"
        eyebrow="LEARNING OPERATIONS · OVERVIEW"
        title={<>Connect programs, classes </>}
        accent="and people."
        description="Balance academic structure, mentor capacity, and concrete sessions from one clear workspace."
        image="/assets/roles/coordinator-dashboard.jpg"
        imageAlt="A coordinator planning learning activities with colleagues"
        meta={[
          { icon: Layers3, label: "3 active programs" },
          { icon: School, label: "14 managed classes" },
          { icon: Users, label: "322 learners" },
        ]}
        actions={
          <>
            <Button
              icon={Plus}
              onClick={() => navigate("/coordinator/programs")}
            >
              Create program
            </Button>
            <Button
              variant="light"
              icon={CalendarDays}
              onClick={() => navigate("/coordinator/sessions")}
            >
              Session management
            </Button>
          </>
        }
        status={{
          short: "CO",
          title: "Current learning cycle",
          detail: "Programs, classes, and weekly sessions",
          state: "On track",
        }}
      />

      <MetricStrip
        items={[
          { label: "Active programs", value: "3", note: "One in planning" },
          { label: "Managed classes", value: "14", note: "12 with mentors" },
          { label: "Sessions this week", value: "28", note: "Six today" },
          {
            label: "Needs attention",
            value: "3",
            note: "Mentor or capacity",
            tone: "warning",
          },
        ]}
      />

      <div className="grid grid-cols-2 gap-5 max-lg:grid-cols-1">
        <Section
          title="Program pulse"
          description="A simple progress view across active learning tracks."
          actions={
            <Button
              variant="ghost"
              onClick={() => navigate("/coordinator/programs")}
            >
              All programs <ArrowRight size={16} />
            </Button>
          }
        >
          <div className="grid gap-3">
            {programPulse.map((program) => (
              <button
                type="button"
                key={program.name}
                onClick={() => navigate("/coordinator/programs")}
                className="grid gap-3 rounded-md border border-line bg-white p-4 text-left transition hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <span className="flex items-start justify-between gap-4">
                  <span className="grid gap-1">
                    <strong className="text-sm text-ink">{program.name}</strong>
                    <small className="text-xs text-ink-muted">
                      {program.detail}
                    </small>
                  </span>
                  <strong className="text-xs text-brand-800">
                    {program.value}
                  </strong>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-brand-50">
                  <span
                    className={`block h-full rounded-full bg-gradient-to-r from-[#1f796b] to-[#36aa92] ${program.progress}`}
                  />
                </span>
              </button>
            ))}
          </div>
        </Section>

        <Section
          title="Operational focus"
          description="Items to resolve before the next scheduling cycle."
        >
          <div className="grid gap-2">
            {attentionItems.map(({ icon: Icon, ...item }) => (
              <button
                type="button"
                key={item.title}
                onClick={() => navigate(item.path)}
                className="group grid min-h-[82px] grid-cols-[42px_minmax(0,1fr)] gap-3 rounded-md border border-line bg-white p-3.5 text-left transition hover:border-[#36aa92] hover:bg-[#f2fbf8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#36aa92]"
              >
                <span className="grid h-[42px] w-[42px] place-items-center rounded-md bg-[#e4f5f0] text-[#176957]">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="grid min-w-0 gap-1">
                  <span className="flex items-start justify-between gap-3">
                    <strong className="text-sm text-ink">{item.title}</strong>
                    <StatusBadge status="Upcoming" />
                  </span>
                  <small className="text-xs leading-5 text-ink-muted">
                    {item.detail}
                  </small>
                  <b className="mt-1 text-[11px] text-[#176957]">
                    {item.action} →
                  </b>
                </span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
