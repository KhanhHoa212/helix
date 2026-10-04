import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CalendarCheck,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Info,
  Table2,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Pagination from "@/components/common/Pagination";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  WidgetState,
  Percent,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import type { LiveResource } from "@/features/coordinator/components/dashboard-preview/OperationsWidgets";
import {
  dateLabel,
  percentage,
} from "@/features/coordinator/dashboard-preview/sampleData";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorLearning,
} from "@/features/coordinator/types/monitoring";
import {
  Avatar,
  ChartTip,
  KpiTile,
  Panel,
  ProgressBar,
  palette,
  tableClass,
} from "@/features/coordinator/components/monitoring/MonitoringUi";

const axis = { fontSize: 11, fill: palette.axis };

function RateCell({ rate, detail }: { rate: number | null; detail: string }) {
  // Neutral brand colour: no unconfirmed threshold is implied for the bar.
  return (
    <div className="min-w-[96px]">
      <div className="flex items-baseline justify-between gap-2">
        <strong className="tabular-nums text-brand-950">
          <Percent value={rate} />
        </strong>
        <span className="text-[11px] text-ink-subtle">{detail}</span>
      </div>
      <ProgressBar value={rate} className="mt-1.5 !h-1.5" />
    </div>
  );
}

export function LiveLearning({
  resource,
  demo = false,
}: {
  resource: LiveResource<CoordinatorLearning>;
  demo?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return (
      <WidgetState
        loading={resource.loading}
        error={resource.error || !resource.loading}
        retry={resource.retry}
      />
    );
  const attendance = attendanceTotals(value.attendance);
  const due = assignmentTotal(value.assignments);
  const submitted = due - value.assignments.missing;
  const attendanceRate = percentage(attendance.attended, attendance.recorded);
  const coverageRate = percentage(attendance.recorded, attendance.expected);
  const submissionRate = percentage(submitted, due);
  const data = value.trend.map((week) => {
    const totals = attendanceTotals(week.attendance);
    const weekDue = assignmentTotal(week.assignments);
    return {
      ...week.assignments,
      ...totals,
      unrecorded: week.attendance.unrecorded,
      label: dateLabel(week.weekStart, true),
      attendanceRate: percentage(totals.attended, totals.recorded),
      coverage: percentage(totals.recorded, totals.expected),
      submissionRate: percentage(weekDue - week.assignments.missing, weekDue),
    };
  });
  const page = value.classes;
  const changePage = (number: number, size = page.pageSize) => {
    const next = new URLSearchParams(params);
    next.set("page", String(number));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
  const maxQueue = Math.max(
    ...value.mentorQueue.map((m) => m.awaitingGrade + m.unreleased),
    1,
  );
  const summaryButton =
    "flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden";
  return (
    <div className="space-y-5" aria-label="Learning monitoring">
      <p className="flex items-start gap-2.5 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-xs leading-relaxed text-brand-900">
        <Info size={15} className="mt-px shrink-0" aria-hidden="true" />
        <span>
          <strong>
            {dateLabel(value.fromDate, true)} – {dateLabel(value.toDate, true)}
          </strong>{" "}
          · Includes historical classes with activity in the period. The current
          week is partial. Outcomes are grouped by session date / assignment
          deadline, not immutable snapshots.
        </span>
      </p>

      <div className="grid grid-cols-4 gap-4">
        <KpiTile
          icon={CalendarCheck}
          label="Attendance rate"
          value={<Percent value={attendanceRate} />}
          caption={`${attendance.attended}/${attendance.recorded} present or late`}
          trend={data.map((week) => week.attendanceRate)}
        />
        <KpiTile
          icon={CheckCheck}
          label="Recording coverage"
          value={<Percent value={coverageRate} />}
          caption={`${attendance.recorded}/${attendance.expected} ended-session records submitted`}
          progress={coverageRate}
          tone={coverageRate === 100 ? "success" : "warning"}
        />
        <KpiTile
          icon={ClipboardCheck}
          label="Work submitted"
          value={<Percent value={submissionRate} />}
          caption={`${submitted}/${due} due · ${value.assignments.missing} missing`}
          trend={data.map((week) => week.submissionRate)}
          tone="success"
        />
        <KpiTile
          icon={ClipboardList}
          label="Awaiting grade"
          value={value.awaitingGrade}
          caption={`${value.unreleased} graded, not yet released`}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-2 gap-5">
        <Panel
          icon={TrendingUp}
          demo={demo}
          title="Attendance trend"
          description="Present + Late / recorded. Unknown is not absence; recording coverage is shown separately."
        >
          {attendance.expected > 0 && attendance.recorded === 0 && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#fed7aa] bg-[#fffaf5] px-3.5 py-2.5 text-xs text-[#9a3412]">
              <span className="font-semibold">Notice:</span>{" "}
              {attendance.expected}{" "}
              {attendance.expected === 1 ? "session has" : "sessions have"}{" "}
              ended in this period, but attendance has not been submitted by
              mentors yet.
            </div>
          )}
          {!attendance.expected ? (
            <WidgetState empty="No ended-session attendance opportunities in this period." />
          ) : (
            <div className="h-64" aria-label="Attendance chart">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data}
                  margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                  accessibilityLayer
                >
                  <defs>
                    <linearGradient id="att-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={palette.brand}
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="100%"
                        stopColor={palette.brand}
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke={palette.grid}
                    strokeDasharray="3 4"
                  />
                  <XAxis
                    dataKey="label"
                    tick={axis}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={axis}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip
                    cursor={{
                      stroke: palette.brandSoft,
                      strokeDasharray: "3 3",
                    }}
                    content={({ active, payload }) => {
                      const point = payload?.[0]?.payload as
                        | (typeof data)[number]
                        | undefined;
                      return active && point ? (
                        <ChartTip
                          title={`Week of ${point.label}`}
                          rows={[
                            {
                              label: "Attendance",
                              value: <Percent value={point.attendanceRate} />,
                              color: palette.brand,
                            },
                            {
                              label: "Attended",
                              value: `${point.attended}/${point.recorded}`,
                            },
                            { label: "Unrecorded", value: point.unrecorded },
                            {
                              label: "Recording coverage",
                              value: <Percent value={point.coverage} />,
                              color: palette.warning,
                            },
                          ]}
                        />
                      ) : null;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="attendanceRate"
                    stroke={palette.brand}
                    strokeWidth={3}
                    fill="url(#att-fill)"
                    dot={{
                      r: 3.5,
                      fill: "#fff",
                      stroke: palette.brand,
                      strokeWidth: 2,
                    }}
                    activeDot={{ r: 5.5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="coverage"
                    stroke={palette.warning}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Legend
                    verticalAlign="bottom"
                    iconType="plainline"
                    wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                    formatter={(name) =>
                      name === "attendanceRate"
                        ? "Attendance rate"
                        : "Recording coverage"
                    }
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
          <details className="group mt-3">
            <summary className={summaryButton}>
              <ChevronRight
                size={13}
                className="shrink-0 transition-transform group-open:rotate-90"
              />
              <span>Weekly attendance evidence</span>
            </summary>
            <table className={`${tableClass} mt-2`}>
              <caption className="sr-only">
                Attendance counts and coverage
              </caption>
              <thead>
                <tr>
                  <th>Week</th>
                  <th>Attended / recorded</th>
                  <th>Unknown</th>
                  <th>Coverage</th>
                </tr>
              </thead>
              <tbody>
                {data.map((week) => (
                  <tr key={week.label}>
                    <td>{week.label}</td>
                    <td>
                      {week.attended}/{week.recorded}
                    </td>
                    <td>{week.unrecorded}</td>
                    <td>
                      <Percent value={week.coverage} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Panel>

        <Panel
          icon={BarChart3}
          demo={demo}
          title="Assignment engagement"
          description="Due eligible student × assignment opportunities; latest valid submission only. Draft assignments are excluded."
        >
          {!due ? (
            <WidgetState empty="No due assignment opportunities in this period." />
          ) : (
            <div className="h-64" aria-label="Assignment chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                  barCategoryGap="28%"
                  accessibilityLayer
                >
                  <CartesianGrid
                    vertical={false}
                    stroke={palette.grid}
                    strokeDasharray="3 4"
                  />
                  <XAxis
                    dataKey="label"
                    tick={axis}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={axis}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(13,102,173,0.05)" }}
                    content={({ active, payload }) => {
                      const point = payload?.[0]?.payload as
                        | (typeof data)[number]
                        | undefined;
                      return active && point ? (
                        <ChartTip
                          title={`Week of ${point.label}`}
                          rows={[
                            {
                              label: "Returned",
                              value: point.returned,
                              color: palette.success,
                            },
                            {
                              label: "Unreleased",
                              value: point.unreleased,
                              color: palette.brandSoft,
                            },
                            {
                              label: "Awaiting grade",
                              value: point.awaitingGrade,
                              color: palette.brand,
                            },
                            {
                              label: "Missing",
                              value: point.missing,
                              color: palette.danger,
                            },
                          ]}
                        />
                      ) : null;
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                    iconType="circle"
                    iconSize={8}
                  />
                  <Bar
                    dataKey="returned"
                    name="Returned"
                    stackId="work"
                    fill={palette.success}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="unreleased"
                    name="Unreleased"
                    stackId="work"
                    fill={palette.brandSoft}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="awaitingGrade"
                    name="Awaiting grade"
                    stackId="work"
                    fill={palette.brand}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="missing"
                    name="Missing"
                    stackId="work"
                    fill={palette.danger}
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <details className="group mt-3">
            <summary className={summaryButton}>
              <ChevronRight
                size={13}
                className="shrink-0 transition-transform group-open:rotate-90"
              />
              <span>Assignment counts</span>
            </summary>
            <table className={`${tableClass} mt-2`}>
              <caption className="sr-only">
                Assignment opportunity states
              </caption>
              <thead>
                <tr>
                  <th>Week</th>
                  <th>Missing</th>
                  <th>Awaiting</th>
                  <th>Unreleased</th>
                  <th>Returned</th>
                </tr>
              </thead>
              <tbody>
                {data.map((week) => (
                  <tr key={week.label}>
                    <td>{week.label}</td>
                    <td>{week.missing}</td>
                    <td>{week.awaitingGrade}</td>
                    <td>{week.unreleased}</td>
                    <td>{week.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Panel>
      </div>

      <div className="grid grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start gap-5">
        <Panel
          icon={Table2}
          demo={demo}
          title="Class learning evidence"
          description="Compare rates with denominators. Alphabetical server pages include only classes with opportunities in the period."
        >
          {!page.items.length ? (
            <WidgetState empty="No class evidence in this scope." />
          ) : (
            <table className={tableClass}>
              <caption className="sr-only">
                Recorded class attendance and assignment completion
              </caption>
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Attendance</th>
                  <th>Recorded</th>
                  <th>Submitted</th>
                  <th className="text-right">Missing</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => {
                  const a = attendanceTotals(item.attendance);
                  const work = assignmentTotal(item.assignments);
                  return (
                    <tr key={item.classId}>
                      <td className="pr-4">
                        <AcademicEntityLink
                          to={coordinatorRoutes.class(item.classId)}
                          className="inline-flex items-center gap-1 text-sm font-bold text-brand-950 hover:text-brand-700 hover:underline"
                        >
                          <span>{item.name}</span>
                          <ArrowRight size={13} className="text-ink-muted" />
                        </AcademicEntityLink>
                        <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-ink-subtle">
                          {item.courseName} · {item.programName}
                        </p>
                      </td>
                      <td className="pr-4">
                        <RateCell
                          rate={percentage(a.attended, a.recorded)}
                          detail={`${a.attended}/${a.recorded}`}
                        />
                      </td>
                      <td className="pr-4">
                        <RateCell
                          rate={percentage(a.recorded, a.expected)}
                          detail={`${item.attendance.unrecorded} unknown`}
                        />
                      </td>
                      <td className="pr-4">
                        <RateCell
                          rate={percentage(
                            work - item.assignments.missing,
                            work,
                          )}
                          detail={`${work - item.assignments.missing}/${work}`}
                        />
                      </td>
                      <td className="text-right">
                        {item.assignments.missing > 0 ? (
                          <span className="inline-grid h-7 min-w-7 place-items-center rounded-full bg-[#fde9e0] px-2 text-xs font-bold text-[#c2481c]">
                            {item.assignments.missing}
                          </span>
                        ) : (
                          <span className="text-ink-subtle">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Pagination
            page={page.pageNumber}
            pageSize={page.pageSize}
            totalPages={page.totalPages}
            totalCount={page.totalCount}
            onChange={changePage}
            onPageSizeChange={(size) => changePage(1, size)}
          />
        </Panel>

        <Panel
          icon={ClipboardList}
          demo={demo}
          title="Current grading queue"
          description="Latest actionable submissions after deadline, across all dates in this scope. No overdue SLA is assumed."
        >
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-brand-50 p-3.5">
              <strong className="text-2xl tabular-nums text-brand-950">
                {value.awaitingGrade}
              </strong>
              <p className="mt-0.5 text-xs text-ink-muted">Awaiting grade</p>
            </div>
            <div className="rounded-2xl bg-surface-muted p-3.5">
              <strong className="text-2xl tabular-nums text-brand-950">
                {value.unreleased}
              </strong>
              <p className="mt-0.5 text-xs text-ink-muted">
                Graded, unreleased
              </p>
            </div>
          </div>
          {!value.mentorQueue.length ? (
            <WidgetState empty="No actionable grading queue." />
          ) : (
            <ul className="space-y-4">
              {value.mentorQueue.map((mentor) => {
                const size = mentor.awaitingGrade + mentor.unreleased;
                return (
                  <li
                    key={mentor.mentorId ?? "unassigned"}
                    className="flex items-center gap-3"
                  >
                    <Avatar name={mentor.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <strong className="truncate text-brand-950">
                          {mentor.name}
                        </strong>
                        <span className="shrink-0 text-ink-muted">
                          {mentor.awaitingGrade} awaiting · {mentor.unreleased}{" "}
                          unreleased
                        </span>
                      </div>
                      <div
                        className="mt-2 flex h-2 overflow-hidden rounded-full bg-brand-50"
                        style={{ width: `${(size / maxQueue) * 100}%` }}
                        role="img"
                        aria-label={`${mentor.awaitingGrade} awaiting, ${mentor.unreleased} unreleased`}
                      >
                        <span
                          className="bg-brand-600"
                          style={{ flexGrow: mentor.awaitingGrade }}
                        />
                        <span
                          className="bg-[#8db5d4]"
                          style={{ flexGrow: mentor.unreleased }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 text-[11px] leading-relaxed text-ink-subtle">
            Top 5 current class mentors by queue size. Coordinator has read-only
            oversight; grading remains the Mentor workflow.
          </p>
        </Panel>
      </div>

      <details className="group rounded-2xl border border-line/70 bg-white px-4 py-2 text-xs leading-relaxed text-ink-muted">
        <summary className="flex cursor-pointer list-none items-center justify-between py-1.5 font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
          <span>Data eligibility &amp; limitations</span>
          <ChevronDown
            size={14}
            className="shrink-0 text-ink-muted transition-transform group-open:rotate-180"
          />
        </summary>
        <p className="pb-2 text-ink-subtle">{value.eligibilityNote}</p>
      </details>
    </div>
  );
}
