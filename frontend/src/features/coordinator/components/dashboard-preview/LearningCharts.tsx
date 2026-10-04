import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import {
  aggregateWeeks,
  comparisonRows,
  dateLabel,
  percentage,
  type SampleClass,
} from "@/features/coordinator/dashboard-preview/sampleData";
import type { LiveResource } from "./OperationsWidgets";
import {
  Percent,
  PreviewPanel,
  WidgetState,
  type InspectSample,
} from "./PreviewPrimitives";

const axis = { fontSize: 11, fill: "#708695" };
const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid #d8e5ed",
  fontSize: 12,
  boxShadow: "0 8px 24px rgb(6,43,74,0.08)",
};
const tableClass =
  "w-full text-left text-xs [&_th]:pb-2 [&_th]:font-semibold [&_th]:text-ink-muted [&_td]:py-2 [&_td]:tabular-nums [&_tr]:border-b [&_tr]:border-line/60";

export function LearningCharts({
  classes,
  weeks,
}: {
  classes: SampleClass[];
  weeks: number;
}) {
  const data = aggregateWeeks(classes, weeks).map((item) => ({
    ...item,
    label: dateLabel(item.week, true),
  }));
  const recorded = data.reduce(
    (sum, item) => sum + item.present + item.late + item.absent + item.excused,
    0,
  );
  const attended = data.reduce(
    (sum, item) => sum + item.present + item.late,
    0,
  );
  const opportunities =
    recorded + data.reduce((sum, item) => sum + item.unrecorded, 0);
  const due = data.reduce((sum, item) => sum + item.due, 0);
  const completed = due - data.reduce((sum, item) => sum + item.missing, 0);
  return (
    <div className="grid grid-cols-2 gap-5">
      <PreviewPanel
        title="Attendance trend"
        description="Sample weekly attendance · present + late / recorded attendance. Unknown is excluded, not absent."
      >
        <div className="mb-4 flex items-baseline gap-3">
          <strong className="text-[28px] font-bold tracking-tight text-brand-950">
            <Percent value={percentage(attended, recorded)} />
          </strong>
          <span className="text-xs text-ink-subtle">
            {attended}/{recorded} attended ·{" "}
            <Percent value={percentage(recorded, opportunities)} /> recording
            coverage
          </span>
        </div>
        <div className="h-56" aria-label="Sample attendance line chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 10, right: 15, left: -20, bottom: 0 }}
              accessibilityLayer
            >
              <CartesianGrid
                vertical={false}
                stroke="#e8eff4"
                strokeDasharray="3 4"
              />
              <XAxis
                dataKey="label"
                tick={axis}
                axisLine={false}
                tickLine={false}
                minTickGap={10}
              />
              <YAxis
                domain={[0, 100]}
                tick={axis}
                axisLine={false}
                tickLine={false}
                unit="%"
              />
              <Tooltip
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as
                    | (typeof data)[number]
                    | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-xl border border-line bg-white p-3 text-xs shadow-md">
                      <strong>Sample · week of {point.label}</strong>
                      <p className="mt-2">
                        Attendance: <Percent value={point.attendance} />
                      </p>
                      <p>
                        {point.present + point.late}/
                        {point.present +
                          point.late +
                          point.absent +
                          point.excused}{" "}
                        recorded opportunities
                      </p>
                      <p>
                        {point.unrecorded} unrecorded · coverage{" "}
                        <Percent value={point.coverage} />
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="attendance"
                stroke="#0d66ad"
                strokeWidth={3}
                dot={{ r: 3, fill: "#fff", strokeWidth: 2 }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-3 text-xs text-ink-muted">
          <summary className="cursor-pointer font-semibold text-brand-700">
            Weekly evidence & chart data
          </summary>
          <table className={`${tableClass} mt-3`}>
            <caption className="sr-only">
              Sample attendance denominators
            </caption>
            <thead>
              <tr>
                <th>Week of</th>
                <th>Attended / recorded</th>
                <th>Unrecorded</th>
                <th>Rate</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.week}>
                  <td>{item.label}</td>
                  <td>
                    {item.present + item.late}/
                    {item.present + item.late + item.absent + item.excused}
                  </td>
                  <td>{item.unrecorded}</td>
                  <td>
                    <Percent value={item.attendance} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </PreviewPanel>
      <PreviewPanel
        title="Assignment engagement"
        description="Sample due opportunities · latest attempt only. Each opportunity occupies exactly one state."
      >
        <div className="mb-4 flex items-baseline gap-3">
          <strong className="text-[28px] font-bold tracking-tight text-brand-950">
            <Percent value={percentage(completed, due)} />
          </strong>
          <span className="text-xs text-ink-subtle">
            {completed}/{due} submitted · not a grade or pass rate
          </span>
        </div>
        <div
          className="h-56"
          aria-label="Sample assignment status stacked chart"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              stackOffset="expand"
              margin={{ top: 10, right: 15, left: -20, bottom: 0 }}
              accessibilityLayer
            >
              <CartesianGrid vertical={false} stroke="#e8eff4" />
              <XAxis
                dataKey="label"
                tick={axis}
                axisLine={false}
                tickLine={false}
                minTickGap={10}
              />
              <YAxis
                tick={axis}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) => `${Math.round(value * 100)}%`}
              />
              <Tooltip
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as
                    | (typeof data)[number]
                    | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-xl border border-line bg-white p-3 text-xs shadow-md">
                      <strong>Sample · week of {point.label}</strong>
                      <p className="mb-2 mt-1">{point.due} due opportunities</p>
                      {payload?.map((entry) => (
                        <p key={String(entry.dataKey)}>
                          {entry.name}: {String(entry.value)} (
                          <Percent
                            value={percentage(Number(entry.value), point.due)}
                          />
                          )
                        </p>
                      ))}
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 10, paddingTop: 12 }}
                iconType="circle"
                iconSize={7}
              />
              <Bar
                name="Missing"
                dataKey="missing"
                stackId="work"
                fill="#f3703f"
                isAnimationActive={false}
              />
              <Bar
                name="Awaiting grade"
                dataKey="submitted"
                stackId="work"
                fill="#1683d2"
                isAnimationActive={false}
              />
              <Bar
                name="Unreleased"
                dataKey="graded"
                stackId="work"
                fill="#8db5d4"
                isAnimationActive={false}
              />
              <Bar
                name="Returned"
                dataKey="returned"
                stackId="work"
                fill="#237a47"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-3 text-xs text-ink-muted">
          <summary className="cursor-pointer font-semibold text-brand-700">
            Counts behind the percentages
          </summary>
          <table className={`${tableClass} mt-3`}>
            <caption className="sr-only">Sample assignment states</caption>
            <thead>
              <tr>
                <th>Week</th>
                <th>Missing</th>
                <th>Awaiting grade</th>
                <th>Unreleased</th>
                <th>Returned</th>
                <th>Due</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.week}>
                  <td>{item.label}</td>
                  <td>{item.missing}</td>
                  <td>{item.submitted}</td>
                  <td>{item.graded}</td>
                  <td>{item.returned}</td>
                  <td>{item.due}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </PreviewPanel>
    </div>
  );
}

export function WeeklySessions({
  resource,
}: {
  resource: LiveResource<CoordinatorOverview>;
}) {
  const value = resource.data;
  const data = value?.weeklyActivity.map((item) => ({
    ...item,
    label: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      timeZone: "UTC",
    }).format(new Date(`${item.date}T00:00:00Z`)),
  }));
  return (
    <PreviewPanel
      title="Sessions this week"
      description={
        value
          ? `${dateLabel(value.weekStart, true)} – ${dateLabel(value.weekEnd, true)} · non-cancelled sessions, not delivery completion.`
          : "Live systemwide weekly session load."
      }
      live
    >
      {resource.loading || resource.error || !value ? (
        <WidgetState
          loading={resource.loading}
          error={resource.error || !resource.loading}
          retry={resource.retry}
        />
      ) : (
        <>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} stroke="#e8eff4" />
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
                  contentStyle={tooltipStyle}
                  formatter={(count) => [count, "Live non-cancelled sessions"]}
                />
                <Bar
                  dataKey="sessions"
                  fill="#1683d2"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={30}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-ink-subtle">
            {value.sessionsThisWeek} sessions · status breakdown is not provided
            by this API.
          </p>
          <details className="mt-3 text-xs text-brand-700">
            <summary className="cursor-pointer font-semibold">
              View daily counts
            </summary>
            <ul className="mt-2 grid grid-cols-7 gap-1 text-center text-ink-muted">
              {data?.map((item) => (
                <li key={item.date}>
                  {item.label}
                  <strong className="block text-brand-950">
                    {item.sessions}
                  </strong>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </PreviewPanel>
  );
}

export function CapacityChart({
  classes,
  inspect,
}: {
  classes: SampleClass[];
  inspect: InspectSample;
}) {
  const rows = comparisonRows(classes, "Course", 4);
  return (
    <PreviewPanel
      title="Enrollment & capacity"
      description="Sample active enrollment seats by course. Multiple enrollments are not unique learners."
    >
      <div className="space-y-5">
        {rows.map((row) => (
          <button
            type="button"
            key={row.id}
            className="block w-full rounded-lg text-left focus-visible:outline-brand-600"
            onClick={(event) =>
              inspect(
                {
                  title: row.name,
                  description: "Sample course capacity · current snapshot",
                  facts: [
                    {
                      label: "Enrollment seats",
                      value: `${row.enrolled}/${row.capacity}`,
                    },
                    {
                      label: "Available capacity",
                      value: `${row.capacity - row.enrolled} seats`,
                    },
                    { label: "Classes", value: String(row.group.length) },
                  ],
                  note: "Capacity is a planning signal. No near-full threshold or enrollment rule is introduced in this preview.",
                },
                event.currentTarget,
              )
            }
          >
            <div className="mb-2 flex justify-between text-xs">
              <span className="font-semibold text-brand-950">{row.name}</span>
              <span className="text-ink-muted">
                {row.enrolled}/{row.capacity} ·{" "}
                <Percent value={row.utilization} />
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-brand-50">
              <div
                className="h-full rounded-full bg-brand-600"
                style={{ width: `${Math.min(row.utilization ?? 0, 100)}%` }}
              />
            </div>
          </button>
        ))}
      </div>
      <p className="mt-5 text-[11px] text-ink-subtle">
        Click a course for its planning breakdown. Sample scope follows the
        filters above.
      </p>
    </PreviewPanel>
  );
}
