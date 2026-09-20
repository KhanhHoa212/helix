import {
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  ExternalLink,
  FolderOpen,
  Sparkles,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import RoleDashboardHero from "@/components/common/RoleDashboardHero";
import { Button, MetricStrip, Section, StatusBadge } from "@/components/ui";

const teachingPlan = [
  {
    time: "19:00",
    title: "Speaking · Giving directions",
    detail: "Class A2-01 · 24 learners",
    active: true,
  },
  {
    time: "Tomorrow",
    title: "Grammar · Past experiences",
    detail: "Class B1-02 · 18 learners",
    active: false,
  },
  {
    time: "Friday",
    title: "Listening · Everyday conversations",
    detail: "Class A2-03 · 22 learners",
    active: false,
  },
];

const quickActions = [
  {
    icon: ClipboardCheck,
    title: "Take attendance",
    detail: "Record attendance for today's session.",
    path: "/mentor/attendance",
  },
  {
    icon: BookOpenCheck,
    title: "Open assignments",
    detail: "Prepare, open, or close class assignments.",
    path: "/mentor/assignments",
  },
  {
    icon: FolderOpen,
    title: "Material library",
    detail: "Reuse your teaching materials across sessions.",
    path: "/mentor/materials",
  },
];

export default function MentorDashboardPage() {
  const navigate = useNavigate();

  return (
    <div className="grid gap-5">
      <RoleDashboardHero
        role="mentor"
        eyebrow="TEACHING WORKSPACE · OVERVIEW"
        title={<>Lead every lesson </>}
        accent="with clarity."
        description="Prepare the next session, support learners, and keep teaching work moving in one focused flow."
        image="/assets/roles/mentor-dashboard.jpg"
        imageAlt="An English mentor guiding learners during a lesson"
        meta={[
          { icon: CalendarDays, label: "Next session at 19:00" },
          { icon: Users, label: "24 learners" },
          { icon: Sparkles, label: "Unit 6 · Speaking" },
        ]}
        actions={
          <>
            <Button onClick={() => navigate("/mentor/session")}>
              Prepare session <ArrowRight size={16} />
            </Button>
            <Button variant="light" onClick={() => navigate("/mentor/classes")}>
              View my classes
            </Button>
          </>
        }
        status={{
          short: "A2",
          title: "Giving directions",
          detail: "Online session · 90 minutes",
          state: "Ready",
        }}
      />

      <MetricStrip
        items={[
          { label: "Assigned classes", value: "3", note: "68 learners" },
          { label: "Sessions this week", value: "6", note: "One today" },
          {
            label: "Pending grading",
            value: "31",
            note: "12 due soon",
            tone: "warning",
          },
          { label: "Attendance rate", value: "94%", note: "Current month" },
        ]}
      />

      <Section
        title="Today's session"
        description="Everything needed for the next teaching block."
      >
        <div className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-6 rounded-lg border border-brand-100 bg-gradient-to-r from-brand-50 via-white to-[#fff8f4] p-5 max-md:grid-cols-[88px_minmax(0,1fr)] max-sm:grid-cols-1">
          <div className="grid min-h-[112px] place-content-center rounded-md bg-brand-900 text-center text-white shadow-md max-sm:min-h-[82px] max-sm:grid-flow-col max-sm:items-center max-sm:gap-3">
            <span className="text-[10px] font-bold tracking-[0.16em] text-white/60">
              TODAY
            </span>
            <strong className="text-4xl leading-none max-sm:text-2xl">
              15
            </strong>
            <small className="text-[10px] font-bold text-white/70">SEP</small>
          </div>
          <div className="grid min-w-0 gap-2">
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge status="Upcoming" />
              <small className="font-semibold text-brand-800">A2-01</small>
            </span>
            <h2 className="m-0 text-xl font-extrabold text-ink">
              Unit 6 · Giving directions
            </h2>
            <p className="m-0 text-sm text-ink-muted">
              Everyday English A2 · Speaking and interaction
            </p>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock3 size={15} /> 19:00–20:30
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users size={15} /> 24 learners
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} /> Online
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2 max-md:col-span-2 max-md:flex-row max-sm:col-auto max-sm:flex-col">
            <Button
              variant="secondary"
              onClick={() => navigate("/mentor/session")}
            >
              Session details
            </Button>
            <Button
              icon={ExternalLink}
              onClick={() => navigate("/mentor/session")}
            >
              Open meeting
            </Button>
          </div>
        </div>
      </Section>

      <div className="grid grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)] gap-5 max-lg:grid-cols-1">
        <Section
          title="Teaching plan"
          description="Your next three scheduled learning blocks."
        >
          <div className="grid gap-2">
            {teachingPlan.map((item) => (
              <button
                type="button"
                key={`${item.time}-${item.title}`}
                onClick={() => navigate("/mentor/timetable")}
                className="grid grid-cols-[82px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-white p-3 text-left transition hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 max-sm:grid-cols-[70px_minmax(0,1fr)]"
              >
                <strong
                  className={
                    item.active
                      ? "text-xs text-accent-700"
                      : "text-xs text-brand-800"
                  }
                >
                  {item.time}
                </strong>
                <span className="grid min-w-0 gap-1">
                  <strong className="truncate text-sm text-ink">
                    {item.title}
                  </strong>
                  <small className="text-xs text-ink-muted">
                    {item.detail}
                  </small>
                </span>
                <ArrowRight
                  className="text-ink-subtle max-sm:hidden"
                  size={16}
                />
              </button>
            ))}
          </div>
        </Section>

        <Section
          title="Quick actions"
          description="Continue common teaching work."
        >
          <div className="grid gap-2">
            {quickActions.map(({ icon: Icon, ...item }) => (
              <button
                type="button"
                key={item.title}
                onClick={() => navigate(item.path)}
                className="group grid grid-cols-[42px_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-white p-3 text-left transition hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <span className="grid h-[42px] w-[42px] place-items-center rounded-md bg-brand-50 text-brand-700 group-hover:bg-white">
                  <Icon size={18} />
                </span>
                <span className="grid min-w-0 gap-1">
                  <strong className="text-sm text-ink">{item.title}</strong>
                  <small className="text-xs text-ink-muted">
                    {item.detail}
                  </small>
                </span>
                <ArrowRight size={16} className="text-ink-subtle" />
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
