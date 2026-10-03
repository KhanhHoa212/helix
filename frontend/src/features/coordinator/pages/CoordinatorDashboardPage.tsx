import {
  type ComponentType,
  type ReactNode,
  type SVGProps,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Folder,
  Layers3,
  School,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge, Button } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";

type DashboardIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

function DashboardCard({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 pb-4">
        <div>
          <h2 className="text-[19px] font-extrabold text-brand-950">{title}</h2>
          <p className="mt-1 text-[13px] text-ink-muted">{description}</p>
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      <div className="flex-1 p-6 pt-0">{children}</div>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  note,
  tone = "neutral",
}: {
  icon: DashboardIcon;
  label: string;
  value: string;
  note: string;
  tone?: "neutral" | "warning";
}) {
  const warning = tone === "warning";

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-[20px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.03)] transition-transform hover:-translate-y-1 ${
        warning
          ? "border border-[#f4c8b3]/40 bg-[linear-gradient(135deg,#fffbf9,#fff1eb)]"
          : "border border-black/[0.03] bg-white"
      }`}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <span
          className={`text-[13px] font-bold uppercase tracking-wider ${
            warning ? "text-[#a84414]" : "text-ink-subtle"
          }`}
        >
          {label}
        </span>
        <div
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
            warning
              ? "bg-white text-[#d65518] shadow-sm"
              : "bg-brand-50 text-brand-700"
          }`}
        >
          <Icon size={20} />
        </div>
      </div>
      <div
        className={`mb-1 text-[36px] font-extrabold leading-none tracking-tight ${
          warning ? "text-[#a84414]" : "text-brand-950"
        }`}
      >
        {value}
      </div>
      <div
        className={`text-[12px] font-medium ${
          warning ? "text-[#c2602f]" : "text-ink-muted"
        }`}
      >
        {note}
      </div>
    </div>
  );
}

function MiniCalendar() {
  const navigate = useNavigate();
  const [viewDate, setViewDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const month = viewDate.toLocaleString("en-US", { month: "long" });
  const year = viewDate.getFullYear();
  const firstDay = new Date(year, viewDate.getMonth(), 1).getDay();
  const daysInMonth = new Date(year, viewDate.getMonth() + 1, 0).getDate();
  const blanks = Array.from({ length: firstDay }).map(() => null);
  const days = Array.from({ length: daysInMonth }).map((_, index) => index + 1);

  const previousMonth = () => {
    setViewDate(new Date(year, viewDate.getMonth() - 1, 1));
  };
  const nextMonth = () => {
    setViewDate(new Date(year, viewDate.getMonth() + 1, 1));
  };
  const selectDay = (day: number) => {
    setSelectedDate(new Date(year, viewDate.getMonth(), day));
    navigate(
      `${coordinatorRoutes.sessions}?week=${formatDate(new Date(year, viewDate.getMonth(), day), "YYYY-MM-DD")}`,
    );
  };
  const isSelected = (day: number) =>
    selectedDate.getFullYear() === year &&
    selectedDate.getMonth() === viewDate.getMonth() &&
    selectedDate.getDate() === day;

  return (
    <div className="flex flex-col overflow-hidden rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-[19px] font-extrabold text-brand-950">Calendar</h2>
        <span className="text-[13px] font-bold text-ink-muted">{year}</span>
      </div>
      <div className="mb-5 flex items-center justify-between px-1 text-[14px] font-bold text-brand-900">
        <button
          type="button"
          onClick={previousMonth}
          aria-label="Previous month"
          className="text-ink-subtle transition hover:text-brand-600"
        >
          &lt;
        </button>
        <span>
          {month} {year}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          aria-label="Next month"
          className="text-ink-subtle transition hover:text-brand-600"
        >
          &gt;
        </button>
      </div>
      <div className="mb-3 grid grid-cols-7 gap-1 text-center text-[10.5px] font-extrabold uppercase tracking-widest text-ink-muted">
        <span>Sun</span>
        <span>Mon</span>
        <span>Tue</span>
        <span>Wed</span>
        <span>Thu</span>
        <span>Fri</span>
        <span>Sat</span>
      </div>
      <div className="grid grid-cols-7 gap-y-2 text-center text-[13.5px] font-semibold text-brand-950">
        {[...blanks, ...days].map((day, index) =>
          day ? (
            <button
              type="button"
              onClick={() => selectDay(day)}
              aria-label={`View sessions for ${formatDate(new Date(year, viewDate.getMonth(), day), "DD MMM YYYY")}`}
              className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                isSelected(day)
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-ink hover:bg-brand-50 hover:text-brand-800"
              }`}
              key={index}
            >
              {day}
            </button>
          ) : (
            <span className="py-1" key={index} />
          ),
        )}
      </div>
    </div>
  );
}

function WeeklySessionChart({ overview }: { overview: CoordinatorOverview }) {
  const peak = Math.max(
    ...overview.weeklyActivity.map((day) => day.sessions),
    0,
  );
  const weeklySessionData = overview.weeklyActivity.map((day) => ({
    name: formatDate(day.date, "ddd"),
    sessions: day.sessions,
    peak: day.sessions > 0 && day.sessions === peak,
  }));
  return (
    <DashboardCard
      title="Weekly session activity"
      description={`${overview.sessionsThisWeek} non-cancelled sessions · ${formatDate(overview.weekStart)} – ${formatDate(overview.weekEnd)} (Vietnam time)`}
    >
      <div className="h-[220px] w-full pt-6">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={weeklySessionData}
            margin={{ top: 0, right: 0, left: -25, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#f1f5f9"
            />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#64748b", fontWeight: 600 }}
              dy={10}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: "#64748b", fontWeight: 600 }}
            />
            <Tooltip
              cursor={{ fill: "#f8fafc" }}
              contentStyle={{
                borderRadius: "16px",
                border: "none",
                boxShadow: "0 10px 25px rgba(0,0,0,0.06)",
                fontWeight: "bold",
              }}
            />
            <Bar dataKey="sessions" radius={[6, 6, 6, 6]} barSize={28}>
              {weeklySessionData.map((entry, index) => (
                <Cell
                  fill={entry.peak ? "#0ea5e9" : "#e0f2fe"}
                  className="transition-colors hover:fill-[#0284c7]"
                  key={`cell-${index}`}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </DashboardCard>
  );
}

function EnrollmentMixChart({ overview }: { overview: CoordinatorOverview }) {
  const colors = ["#0ea5e9", "#f59e0b", "#8b5cf6", "#64748b"];
  const enrollmentData = overview.enrollmentByProgram.map((group, index) => ({
    name: group.name,
    value: group.seats,
    color: colors[index % colors.length],
  }));
  return (
    <DashboardCard
      title="Enrollment mix"
      description="Active enrollment seats by program, not unique students."
    >
      {overview.activeEnrollmentSeats === 0 ? (
        <EmptyState
          title="No active enrollments"
          description="Enrollment distribution will appear once students are enrolled."
        />
      ) : (
        <>
          <div className="relative h-[220px] w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={enrollmentData}
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={85}
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {enrollmentData.map((entry, index) => (
                    <Cell
                      fill={entry.color}
                      className="outline-none transition-all hover:opacity-80"
                      key={`cell-${index}`}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: "16px",
                    border: "none",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.06)",
                    fontWeight: "bold",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2">
              <span className="text-[22px] font-black text-brand-950">
                {overview.activeEnrollmentSeats}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Seats
              </span>
            </div>
          </div>
          <ul className="mt-3 space-y-2 text-xs text-ink-muted">
            {enrollmentData.map((group, index) => (
              <li
                key={index}
                className="flex items-center justify-between gap-2"
              >
                <span className="min-w-0 truncate" title={group.name}>
                  <span
                    className="mr-2 inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: group.color }}
                  />
                  {group.name}
                </span>
                <strong>{group.value}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </DashboardCard>
  );
}

export default function CoordinatorDashboardPage() {
  const navigate = useNavigate();
  const resource = useApiResource(
    (signal) => dashboardApi.overview({ signal }),
    [],
    { queryKey: coordinatorQueryKeys.programs.overview },
  );
  if (resource.loading) return <SkeletonState rows={6} />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const overview = resource.data;
  if (!overview)
    return (
      <ErrorState
        error={{ message: "Overview is unavailable." }}
        onRetry={resource.reload}
      />
    );
  const programPulse = overview.programs.map((program) => ({
    ...program,
    detail: `${program.classes} classes · ${program.enrolled}/${program.capacity} enrollment seats`,
    utilization:
      program.capacity > 0
        ? Math.round((program.enrolled / program.capacity) * 100)
        : 0,
    bgColor: "bg-[#eaf7f5]",
    iconColor: "text-[#25a58f]",
  }));
  const attentionItems = overview.attention.map((issue) => ({
    id: issue.classId,
    icon: issue.missingMentor ? Users : CalendarDays,
    title: issue.className,
    detail: `${issue.courseName} · ${[issue.missingMentor && "Mentor not assigned", issue.missingPeriod && "Delivery period not set", issue.missingSchedule && "Weekly schedule not configured"].filter(Boolean).join(" · ")}`,
    action: issue.missingMentor
      ? "Assign mentor"
      : issue.missingPeriod
        ? "Set delivery period"
        : "Configure schedule",
    path: `${coordinatorRoutes.classSetup(issue.classId)}#${issue.missingMentor ? "mentor" : issue.missingPeriod ? "period" : "schedule"}`,
    tone: "warning",
  }));

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,3.5fr)] xl:grid-cols-[minmax(0,8fr)_minmax(0,3fr)]">
      <div className="grid gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={Layers3}
            label="Active programs"
            value={String(overview.activeProgramsCount)}
            note={`${overview.draftProgramsCount} draft programs`}
          />
          <MetricCard
            icon={School}
            label="Managed classes"
            value={String(overview.operationalClassesCount)}
            note={`${overview.assignedClassesCount} with mentors · Upcoming / In progress`}
          />
          <MetricCard
            icon={CalendarDays}
            label="Sessions this week"
            value={String(overview.sessionsThisWeek)}
            note={`${overview.sessionsToday} today · excludes cancelled sessions`}
          />
          <MetricCard
            icon={AlertTriangle}
            label="Needs attention"
            value={String(overview.classesNeedingSetupCount)}
            note="Classes missing mentor, period or schedule"
            tone="warning"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <WeeklySessionChart overview={overview} />
          </div>
          <div>
            <EnrollmentMixChart overview={overview} />
          </div>
        </div>

        <DashboardCard
          title="Program pulse"
          description="Enrollment utilization across active programs. Not learning progress."
          actions={
            <Button
              variant="ghost"
              className="text-brand-700 hover:bg-brand-50 hover:text-brand-800"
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
                key={program.id}
                onClick={() => navigate(coordinatorRoutes.program(program.id))}
                className="group flex flex-col gap-3 rounded-[20px] border border-transparent bg-[#f9fbfc] p-4 text-left transition-all hover:border-brand-600/20 hover:bg-white hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${program.bgColor} ${program.iconColor}`}
                    >
                      <Folder size={18} className="fill-current opacity-20" />
                      <Folder size={18} className="absolute" />
                    </div>
                    <div className="grid gap-0.5">
                      <strong className="text-[14px] font-bold text-brand-950 group-hover:text-brand-700">
                        {program.name}
                      </strong>
                      <span className="text-[12.5px] font-medium text-ink-muted">
                        {program.detail}
                      </span>
                    </div>
                  </div>
                  <strong className="text-[16px] font-black text-brand-900">
                    {program.capacity > 0
                      ? `${program.utilization}%`
                      : "No capacity"}
                  </strong>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e8ecef]">
                  <span
                    className="block h-full rounded-full bg-[#25a58f] transition-all duration-500"
                    style={{ width: `${Math.min(100, program.utilization)}%` }}
                  />
                </div>
              </button>
            ))}
            {programPulse.length === 0 && (
              <EmptyState
                title="No active programs"
                description="Open Programs to create or activate a program."
              />
            )}
          </div>
        </DashboardCard>
      </div>

      <div className="grid gap-6">
        <MiniCalendar />
        <DashboardCard
          title="Operational focus"
          description="Items to resolve before the next scheduling cycle."
        >
          <div className="grid gap-2.5">
            {attentionItems.map(({ icon: Icon, ...item }) => {
              const warning = item.tone === "warning";
              const iconBackground = warning ? "bg-[#fff7ed]" : "bg-[#fef2f2]";
              const accentColor = warning ? "text-[#ea580c]" : "text-[#dc2626]";

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => navigate(item.path)}
                  className={`group flex items-start gap-3.5 rounded-[18px] border border-transparent bg-white p-3.5 text-left transition-all hover:shadow-[0_4px_16px_rgba(0,0,0,0.03)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${
                    warning ? "hover:bg-[#fff7ed]" : "hover:bg-[#fef2f2]"
                  }`}
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${iconBackground} ${accentColor}`}
                  >
                    <Icon size={20} />
                  </div>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-[14.5px] font-bold text-ink group-hover:text-brand-900">
                        {item.title}
                      </strong>
                      <div className="shrink-0 pt-0.5">
                        <Badge tone="warning">Setup</Badge>
                      </div>
                    </div>
                    <span className="text-[13px] leading-snug text-ink-muted pr-2">
                      {item.detail}
                    </span>
                    <span
                      className={`mt-1 flex items-center gap-1 text-[11.5px] font-extrabold uppercase tracking-wide transition-colors ${accentColor}`}
                    >
                      {item.action} <ArrowRight size={13} />
                    </span>
                  </div>
                </button>
              );
            })}
            {attentionItems.length === 0 && (
              <p className="py-4 text-sm text-ink-muted">
                No missing mentor, delivery period or schedule found in
                operational classes. This is a setup check, not a
                delivery-quality score.
              </p>
            )}
            {overview.classesNeedingSetupCount > attentionItems.length && (
              <Button
                variant="ghost"
                onClick={() => navigate(coordinatorRoutes.classes)}
              >
                View all classes <ArrowRight size={14} />
              </Button>
            )}
          </div>
        </DashboardCard>
      </div>
    </div>
  );
}
