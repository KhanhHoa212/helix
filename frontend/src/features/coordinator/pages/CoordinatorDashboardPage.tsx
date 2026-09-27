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

import { Button, StatusBadge } from "@/components/ui";

const programPulse = [
  {
    name: "English Foundations",
    detail: "8 classes · 184 learners",
    progress: "w-[72%]",
    value: "72%",
    color: "from-[#4bc9b4] to-[#25a58f]",
    bgColor: "bg-[#eaf7f5]",
    iconColor: "text-[#25a58f]",
  },
  {
    name: "Communication Pathway",
    detail: "4 classes · 102 learners",
    progress: "w-[48%]",
    value: "48%",
    color: "from-[#80c6ff] to-[#3699e6]",
    bgColor: "bg-[#f0f8ff]",
    iconColor: "text-[#3699e6]",
  },
  {
    name: "Mentor Practice Track",
    detail: "2 classes · 36 learners",
    progress: "w-[31%]",
    value: "31%",
    color: "from-[#ffb47a] to-[#f47c20]",
    bgColor: "bg-[#fff6ef]",
    iconColor: "text-[#f47c20]",
  },
];

const attentionItems = [
  {
    icon: Users,
    title: "Two classes need a mentor",
    detail: "Review mentor availability before scheduling sessions.",
    action: "Open classes",
    path: "/coordinator/classes",
    tone: "warning",
  },
  {
    icon: CalendarDays,
    title: "Three schedules need review",
    detail: "Confirm recurring patterns before generating sessions.",
    action: "Review schedule",
    path: "/coordinator/classes",
    tone: "warning",
  },
  {
    icon: AlertTriangle,
    title: "One class is near capacity",
    detail: "Check enrollment before placing additional students.",
    action: "View enrollment",
    path: "/coordinator/enrollment",
    tone: "danger",
  },
];

type DashboardIcon = ComponentType<
  SVGProps<SVGSVGElement> & { size?: number }
>;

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
          <h2 className="text-[19px] font-extrabold text-brand-950">
            {title}
          </h2>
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
  };
  const isSelected = (day: number) =>
    selectedDate.getFullYear() === year &&
    selectedDate.getMonth() === viewDate.getMonth() &&
    selectedDate.getDate() === day;

  return (
    <div className="flex flex-col overflow-hidden rounded-[24px] border border-black/[0.04] bg-white p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-[19px] font-extrabold text-brand-950">Calendar</h2>
        <button
          type="button"
          className="text-[13px] font-bold text-ink-muted hover:text-brand-600"
        >
          {year} ▾
        </button>
      </div>
      <div className="mb-5 flex items-center justify-between px-1 text-[14px] font-bold text-brand-900">
        <button
          type="button"
          onClick={previousMonth}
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

const weeklySessionData = [
  { name: "Mon", sessions: 4 },
  { name: "Tue", sessions: 6 },
  { name: "Wed", sessions: 8, peak: true },
  { name: "Thu", sessions: 5 },
  { name: "Fri", sessions: 3 },
  { name: "Sat", sessions: 2 },
  { name: "Sun", sessions: 0 },
];

function WeeklySessionChart() {
  return (
    <DashboardCard
      title="Weekly session activity"
      description="Total 28 sessions this week"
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

const enrollmentData = [
  { name: "Foundations", value: 184, color: "#0ea5e9" },
  { name: "Communication", value: 102, color: "#f59e0b" },
  { name: "Practice", value: 36, color: "#8b5cf6" },
];

function EnrollmentMixChart() {
  return (
    <DashboardCard
      title="Enrollment mix"
      description="Distribution of 322 learners"
    >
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
          <span className="text-[22px] font-black text-brand-950">322</span>
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Learners
          </span>
        </div>
      </div>
    </DashboardCard>
  );
}

export default function CoordinatorDashboardPage() {
  const navigate = useNavigate();

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,3.5fr)] xl:grid-cols-[minmax(0,8fr)_minmax(0,3fr)]">
      <div className="grid gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={Layers3}
            label="Active programs"
            value="3"
            note="One in planning phase"
          />
          <MetricCard
            icon={School}
            label="Managed classes"
            value="14"
            note="12 fully assigned"
          />
          <MetricCard
            icon={CalendarDays}
            label="Sessions this week"
            value="28"
            note="Six scheduled for today"
          />
          <MetricCard
            icon={AlertTriangle}
            label="Needs attention"
            value="3"
            note="Capacity or mentor issues"
            tone="warning"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <WeeklySessionChart />
          </div>
          <div>
            <EnrollmentMixChart />
          </div>
        </div>

        <DashboardCard
          title="Program pulse"
          description="A simple progress view across active learning tracks."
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
                key={program.name}
                onClick={() => navigate("/coordinator/programs")}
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
                    {program.value}
                  </strong>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e8ecef]">
                  <span
                    className={`block h-full rounded-full bg-gradient-to-r ${program.color} transition-all duration-500 ${program.progress}`}
                  />
                </div>
              </button>
            ))}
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
                  key={item.title}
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
                        <StatusBadge status="Upcoming" />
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
          </div>
        </DashboardCard>
      </div>
    </div>
  );
}
