import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { ChevronRight } from "lucide-react";
import {
  aggregateWeeks,
  comparisonRows,
  percentage,
  sampleSupport,
  type SampleClass,
} from "@/features/coordinator/dashboard-preview/sampleData";
import { Percent, PreviewPanel, type InspectSample } from "./PreviewPrimitives";

const tableClass =
  "w-full text-left text-xs [&_th]:pb-3 [&_th]:font-medium [&_th]:text-ink-subtle [&_td]:py-3.5 [&_td]:tabular-nums [&_tbody_tr]:border-t [&_tbody_tr]:border-line/70";

export function ComparisonWidget({
  classes,
  weeks,
  inspect,
}: {
  classes: SampleClass[];
  weeks: number;
  inspect: InspectSample;
}) {
  const [level, setLevel] = useState<"Class" | "Course" | "Program">("Class");
  const [sort, setSort] = useState("support");
  const rows = comparisonRows(classes, level, weeks).sort((a, b) =>
    sort === "support"
      ? b.priority - a.priority || a.name.localeCompare(b.name)
      : b.grading - a.grading || a.name.localeCompare(b.name),
  );
  return (
    <PreviewPanel
      title="Academic watchlist"
      description={`${weeks}-week weighted rates · latest-week grading queue · fictional cohort. Compare without losing scope.`}
      action={
        <div className="flex gap-3">
          <div
            className="flex rounded-lg bg-brand-50 p-1"
            aria-label="Comparison level"
          >
            {(["Class", "Course", "Program"] as const).map((item) => (
              <button
                key={item}
                aria-pressed={level === item}
                onClick={() => setLevel(item)}
                className={`rounded-md px-3 py-1 text-xs font-semibold focus-visible:outline-brand-600 ${level === item ? "bg-white text-brand-900 shadow-sm" : "text-ink-subtle"}`}
              >
                {item}
              </button>
            ))}
          </div>
          <select
            aria-label="Watchlist sort"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
            className="rounded-lg border border-line bg-white px-2 text-xs text-ink-muted"
          >
            <option value="support">Support first</option>
            <option value="grading">Grading backlog</option>
          </select>
        </div>
      }
    >
      <table className={tableClass}>
        <caption className="sr-only">
          Sample {level} comparison for selected cohort
        </caption>
        <thead>
          <tr>
            <th>{level}</th>
            <th>Enrollment</th>
            <th>Attendance</th>
            <th>Work submitted</th>
            <th>Awaiting grade</th>
            <th>Priority support</th>
            <th>
              <span className="sr-only">Inspect</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-brand-50/50">
              <td className="w-[27%] pr-3">
                <button
                  type="button"
                  className="text-left font-semibold text-brand-950 hover:text-brand-700 focus-visible:outline-brand-600"
                  onClick={(event) =>
                    inspect(
                      {
                        title: row.name,
                        description: `Sample ${level.toLowerCase()} · ${row.context}`,
                        facts: [
                          {
                            label: "Enrollment seats",
                            value: `${row.enrolled}/${row.capacity}`,
                          },
                          {
                            label: "Attendance",
                            value: `${row.attendance ?? "Unknown"}% · ${row.coverage ?? "Unknown"}% recorded`,
                          },
                          {
                            label: "Submitted work",
                            value: `${row.completion ?? "Unknown"}% of due opportunities`,
                          },
                          {
                            label: "Awaiting grade / unreleased",
                            value: `${row.grading} / ${row.unreleased}`,
                          },
                          {
                            label: "Priority support",
                            value: `${row.priority} fictional learners`,
                          },
                        ],
                        note: "Rates use summed numerators and denominators, not averages of class percentages. Support labels are illustrative; they are not an implemented risk model.",
                      },
                      event.currentTarget,
                    )
                  }
                >
                  {row.name}
                  <span className="mt-1 block text-[10px] font-normal text-ink-subtle">
                    {row.context}
                  </span>
                </button>
              </td>
              <td>
                {row.enrolled}
                <span className="text-ink-subtle">/{row.capacity}</span>
              </td>
              <td>
                <Percent value={row.attendance} />
                <span className="mt-1 block text-[10px] text-ink-subtle">
                  <Percent value={row.coverage} /> recorded
                </span>
              </td>
              <td>
                <Percent value={row.completion} />
              </td>
              <td>
                {row.grading}
                <span className="mt-1 block text-[10px] text-ink-subtle">
                  {row.unreleased} unreleased
                </span>
              </td>
              <td>
                <span className="rounded-full bg-[var(--yellow-100)] px-2 py-1 font-semibold text-[var(--yellow-800)]">
                  {row.priority} learners
                </span>
              </td>
              <td>
                <ChevronRight size={14} className="text-ink-subtle" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PreviewPanel>
  );
}

export function HealthWidget({
  classes,
  weeks,
  inspect,
}: {
  classes: SampleClass[];
  weeks: number;
  inspect: InspectSample;
}) {
  const rows = [...classes].sort(
    (a, b) => (a.health ?? Infinity) - (b.health ?? Infinity),
  );
  return (
    <PreviewPanel
      title="Class health signals"
      description="Illustrative scores, not an implemented health formula. Lowest scores first; unknown stays unknown."
    >
      <div className="space-y-1">
        {rows.slice(0, 5).map((item) => {
          const aggregate = comparisonRows([item], "Class", weeks)[0];
          return (
            <button
              key={item.id}
              type="button"
              onClick={(event) =>
                inspect(
                  {
                    title: `${item.name} · health signals`,
                    description:
                      "Sample signal breakdown · no automatic intervention",
                    facts: [
                      {
                        label: "Illustrative health score",
                        value:
                          item.health === null
                            ? "Not enough evidence"
                            : `${item.health}/100`,
                      },
                      {
                        label: "Attendance",
                        value: `${aggregate.attendance}% of recorded opportunities`,
                      },
                      {
                        label: "Assignment submission",
                        value: `${aggregate.completion}% of due opportunities`,
                      },
                      {
                        label: "Latest grading queue",
                        value: `${aggregate.grading} awaiting grade`,
                      },
                      {
                        label: "Evidence coverage",
                        value: `${aggregate.coverage}% attendance recorded`,
                      },
                    ],
                    note: "The displayed score is a design fixture, not the average of these signals. A real model requires agreed thresholds, grade normalization and snapshot history.",
                  },
                  event.currentTarget,
                )
              }
              className="flex w-full items-center gap-3 rounded-xl py-3 text-left hover:bg-brand-50 focus-visible:outline-brand-600"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-sm font-bold tabular-nums text-brand-800">
                {item.health ?? "—"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-brand-950">
                  {item.name}
                </p>
                <p className="mt-1 text-[10px] text-ink-subtle">
                  Attendance <Percent value={aggregate.attendance} /> ·
                  submitted <Percent value={aggregate.completion} />
                </p>
              </div>
              <ChevronRight size={14} className="text-ink-subtle" />
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] text-ink-subtle">
        {Math.min(rows.length, 5)} of {rows.length} sample classes shown.{" "}
        {rows.filter((item) => item.health === null).length} unknown health
        scores. Inspect for evidence; no benchmark or pass threshold applied.
      </p>
    </PreviewPanel>
  );
}

export function SupportWidget({
  classes,
  inspect,
}: {
  classes: SampleClass[];
  inspect: InspectSample;
}) {
  const support = sampleSupport.filter((student) =>
    classes.some((item) => item.id === student.classId),
  );
  const risk = [
    { key: "supported" as const, label: "No flag", color: "#237a47" },
    { key: "watch" as const, label: "Watch", color: "#d18b00" },
    { key: "priority" as const, label: "Priority", color: "#b93632" },
    { key: "unknown" as const, label: "Unknown", color: "#c4d5df" },
  ].map((item) => ({
    ...item,
    value: classes.reduce((sum, cls) => sum + cls.risk[item.key], 0),
  }));
  const total = risk.reduce((sum, item) => sum + item.value, 0);
  return (
    <PreviewPanel
      title="Students needing support"
      description="Sample signals, not diagnoses. Named examples are a shortlist, not the full cohort."
    >
      <div className="grid grid-cols-[minmax(0,1fr)_200px] gap-6">
        <div className="divide-y divide-line/70">
          {support.length ? (
            support.map((student) => (
              <button
                key={student.name}
                type="button"
                className="block w-full rounded-lg py-3 text-left focus-visible:outline-brand-600"
                onClick={(event) =>
                  inspect(
                    {
                      title: student.name,
                      description: `Fictional learner · ${classes.find((item) => item.id === student.classId)?.name}`,
                      facts: [
                        { label: "Sample support label", value: student.level },
                        { label: "Reason", value: student.reason },
                        { label: "Evidence", value: student.evidence },
                      ],
                      note: "Coordinator would review evidence before contacting a mentor or representative. This preview does not generate risk flags or send any outreach.",
                    },
                    event.currentTarget,
                  )
                }
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-brand-950">
                    {student.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-1 text-[10px] font-semibold ${student.level === "Priority" ? "bg-[var(--red-100)] text-[var(--red-700)]" : student.level === "Unknown" ? "bg-brand-50 text-ink-muted" : "bg-[var(--yellow-100)] text-[var(--yellow-800)]"}`}
                  >
                    {student.level}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
                  {student.reason}
                </p>
                <span className="mt-1 inline-block text-[10px] font-semibold text-brand-700">
                  Review evidence →
                </span>
              </button>
            ))
          ) : (
            <p className="py-6 text-sm text-ink-muted">
              No named sample cases in this scope. This is not proof that every
              learner is healthy.
            </p>
          )}
        </div>
        <div className="border-l border-line pl-5">
          <div className="relative h-36">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart accessibilityLayer>
                <Pie
                  data={risk}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={43}
                  outerRadius={62}
                  paddingAngle={2}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {risk.map((item) => (
                    <Cell key={item.key} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, name) => [value, `Sample ${name}`]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <strong className="text-xl font-bold text-brand-950">
                {total}
              </strong>
              <span className="text-[10px] text-ink-subtle">
                sample learners
              </span>
            </div>
          </div>
          <dl className="space-y-2 text-xs">
            {risk.map((item) => (
              <div key={item.key} className="flex justify-between">
                <dt className="flex items-center gap-2 text-ink-muted">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: item.color }}
                  />
                  {item.label}
                </dt>
                <dd className="font-semibold tabular-nums text-brand-950">
                  {item.value}{" "}
                  <span className="font-normal text-ink-subtle">
                    (<Percent value={percentage(item.value, total)} />)
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </PreviewPanel>
  );
}

export function MentorWidget({
  classes,
  inspect,
  mode = "combined",
}: {
  classes: SampleClass[];
  inspect: InspectSample;
  mode?: "combined" | "teaching" | "grading";
}) {
  const mentors = [...new Set(classes.map((item) => item.mentor))]
    .map((name) => {
      const assigned = classes.filter((item) => item.mentor === name);
      const last = aggregateWeeks(assigned, 1)[0];
      return {
        name,
        assigned,
        seats: assigned.reduce((sum, item) => sum + item.enrolled, 0),
        pending: last.submitted,
        unreleased: last.graded,
      };
    })
    .sort(
      (a, b) =>
        (mode === "teaching"
          ? b.assigned.length - a.assigned.length
          : b.pending - a.pending) || a.name.localeCompare(b.name),
    );
  return (
    <PreviewPanel
      title={
        mode === "teaching"
          ? "Mentor teaching load"
          : mode === "grading"
            ? "Grading queue by mentor"
            : "Mentor workload & grading"
      }
      description={
        mode === "teaching"
          ? "Sample assigned classes and enrollment seats. This does not establish teaching hours or mentor availability."
          : "Sample current queue, not mentor availability. Latest attempts awaiting grade are separate from unreleased grades."
      }
    >
      <table className={tableClass}>
        <caption className="sr-only">Sample mentor workload</caption>
        <thead>
          <tr>
            <th>Mentor</th>
            <th>Classes</th>
            <th>Seats</th>
            {mode !== "teaching" && (
              <>
                <th>Awaiting grade</th>
                <th>Unreleased</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {mentors.map((mentor) => (
            <tr key={mentor.name}>
              <td>
                <button
                  type="button"
                  className="font-semibold text-brand-950 hover:text-brand-700 focus-visible:outline-brand-600"
                  onClick={(event) =>
                    inspect(
                      {
                        title: mentor.name,
                        description: "Fictional mentor · scoped workload",
                        facts: [
                          {
                            label: "Assigned classes",
                            value: mentor.assigned
                              .map((item) => item.name)
                              .join(", "),
                          },
                          {
                            label: "Enrollment seats",
                            value: String(mentor.seats),
                          },
                          {
                            label: "Awaiting grade",
                            value: String(mentor.pending),
                          },
                          {
                            label: "Unreleased grades",
                            value: String(mentor.unreleased),
                          },
                        ],
                        note: "Class counts do not establish available teaching hours. No workload limit, mentor schedule availability or automated reassignment is inferred.",
                      },
                      event.currentTarget,
                    )
                  }
                >
                  {mentor.name}
                </button>
              </td>
              <td>{mentor.assigned.length}</td>
              <td>{mentor.seats}</td>
              {mode !== "teaching" && (
                <>
                  <td className="font-semibold text-brand-800">
                    {mentor.pending}
                  </td>
                  <td>{mentor.unreleased}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </PreviewPanel>
  );
}
