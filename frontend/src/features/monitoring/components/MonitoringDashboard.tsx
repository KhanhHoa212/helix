import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CalendarCheck,
  ClipboardCheck,
  GraduationCap,
  Users,
  ArrowUpRight,
  ClipboardList,
  TrendingUp,
  BarChart3,
  Table2,
} from "lucide-react";
import {
  Area,
  Line,
  ComposedChart,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useTranslation, getLocale } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorLearning,
  type MonitoringParams,
  type MonitoringInsightKind,
} from "../types";
import { useMonitoring } from "../context";
import { dateLabel, percentage } from "../format";
import { Panel, Avatar, palette } from "./MonitoringUi";
import { Percent, WidgetState } from "./MonitoringStates";
import { MonitoringQueueDrawer } from "./MonitoringQueueDrawer";
import {
  MonitoringInsightDrawer,
  type MonitoringInsightSelection,
} from "./MonitoringInsightDrawer";
import { MonitoringMetricCard } from "./MonitoringMetricCard";
import type { InspectMonitoring } from "./MonitoringEvidenceDrawer";
import Pagination from "@/components/common/Pagination";

export function MonitoringDashboard({
  resource,
  inspect,
  scope,
}: {
  resource: {
    data: CoordinatorLearning | null | undefined;
    loading: boolean;
    error: unknown;
    reload: () => void;
  };
  inspect: InspectMonitoring;
  scope: MonitoringParams;
}) {
  const { t } = useTranslation();
  const { hope } = useMonitoring();
  const [params, setParams] = useSearchParams();
  const [queue, setQueue] = useState<{
    trigger: HTMLElement;
    scopeKey: string;
  } | null>(null);
  const [detail, setDetail] = useState<
    (MonitoringInsightSelection & { scopeKey: string }) | null
  >(null);
  const scopeKey = JSON.stringify(scope);
  // Only the table search changes; headline totals continue to use the shared scope.
  const changeTable = (key: string, value: string) => {
    const q = new URLSearchParams(params);
    if (value) q.set(key, value);
    else q.delete(key);
    q.delete("page");
    setParams(q, { replace: true, preventScrollReset: true });
  };
  const base = hope ? "/hope-school-rep/monitoring" : "/coordinator/monitoring";
  const url = (view: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(params);
    q.set("weeks", String(scope.weeks));
    ["page", "problem", "sort", "search", "report"].forEach((k) => q.delete(k));
    Object.entries(extra).forEach(([k, v]) => q.set(k, v));
    return `${base}/${view}?${q}`;
  };
  const v = resource.data;
  if (resource.loading || resource.error || !v)
    return (
      <WidgetState
        loading={resource.loading}
        error={Boolean(resource.error)}
        retry={resource.reload}
      />
    );
  const d = v.dashboard;
  if (!d) return <WidgetState error retry={resource.reload} />;
  const a = attendanceTotals(v.attendance),
    due = assignmentTotal(v.assignments),
    submitted = due - v.assignments.missing;
  const review = v.attendance.needsReviewRecords ?? 0,
    unrecorded = Math.max(0, v.attendance.unrecorded - review);
  const open = (
    kind: MonitoringInsightKind,
    trigger: HTMLElement | null,
    extra: Partial<MonitoringInsightSelection> = {},
  ) => setDetail({ kind, trigger, scopeKey, ...extra });
  const openWeek = (
    kind: MonitoringInsightKind,
    index: number,
    problem?: string,
  ) => {
    const week = v.trend[index];
    if (!week) return;
    const end = new Date(`${week.weekStart}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    open(
      kind,
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null,
      {
        fromDate: week.weekStart < v.fromDate ? v.fromDate : week.weekStart,
        toDate:
          end.toISOString().slice(0, 10) > v.toDate
            ? v.toDate
            : end.toISOString().slice(0, 10),
        problem,
      },
    );
  };
  const series = v.trend.map((w) => {
    const n = attendanceTotals(w.attendance);
    return {
      ...w.assignments,
      label: dateLabel(w.weekStart, true, getLocale()),
      attendance: percentage(n.attended, n.recorded),
      coverage: percentage(n.recorded, n.expected),
    };
  });
  const classLink = (
    r: CoordinatorLearning["classes"]["items"][number],
    trigger: HTMLElement,
  ) =>
    inspect({ classId: r.classId, className: r.name, name: r.name }, trigger);
  return (
    <div className="space-y-4" aria-label={t("monitoring:dashboard.label")}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          {t("monitoring:dashboard.scope", {
            classes: d.scopeClasses,
            students: d.uniqueStudents,
            withEvidence: d.studentsWithEvidence,
          })}
        </span>
        <span>
          {dateLabel(v.fromDate, true, getLocale())} –{" "}
          {dateLabel(v.toDate, false, getLocale())} · UTC+7
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MonitoringMetricCard
          icon={CalendarCheck}
          label={t("monitoring:attendanceRate")}
          value={<Percent value={percentage(a.attended, a.recorded)} />}
          caption={
            a.recorded
              ? t("monitoring:attendedSummary", {
                  attended: formatNumber(a.attended),
                  recorded: formatNumber(a.recorded),
                })
              : t("monitoring:noRecordedAttendance")
          }
          footer={
            <span>
              {t("monitoring:dashboard.confirmed")}{" "}
              <Percent value={percentage(a.recorded, a.expected)} />
            </span>
          }
          onClick={(trigger) => open("attendance", trigger)}
        />
        <MonitoringMetricCard
          tone="green"
          icon={ClipboardCheck}
          label={t("monitoring:submittedWork")}
          value={<Percent value={percentage(submitted, due)} />}
          caption={
            due
              ? t("monitoring:dueSummary", {
                  submitted: formatNumber(submitted),
                  due: formatNumber(due),
                  missing: formatNumber(v.assignments.missing),
                })
              : t("monitoring:noDueWork")
          }
          footer={t("monitoring:detail.openAssignments")}
          onClick={(trigger) => open("assignments", trigger)}
        />
        <MonitoringMetricCard
          tone="purple"
          icon={GraduationCap}
          label={t("monitoring:dashboard.grades")}
          value={<Percent value={d.meanPercent} />}
          caption={
            d.gradeSamples
              ? t("monitoring:dashboard.gradeSample", {
                  count: d.gradeSamples,
                  students: d.gradedStudents,
                })
              : t("monitoring:dashboard.noGrades")
          }
          footer={t("monitoring:detail.openGrades")}
          onClick={(trigger) => open("grades", trigger)}
        />
        <MonitoringMetricCard
          tone="amber"
          icon={Users}
          label={t("monitoring:dashboard.attention")}
          value={formatNumber(d.attentionStudents)}
          caption={t("monitoring:dashboard.attentionRule")}
          footer={t("monitoring:dashboard.viewReasons")}
          onClick={(trigger) => open("attention", trigger)}
        />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Panel
          icon={Users}
          title={t("monitoring:dashboard.attention")}
          description={t("monitoring:dashboard.criteria")}
        >
          <div
            id="monitoring-attention"
            className="scroll-mt-20 divide-y divide-line"
          >
            {d.attention.length ? (
              d.attention.map((r) => (
                <div
                  key={`${r.classId}:${r.studentId}`}
                  className="flex items-start gap-3 py-3"
                >
                  <Avatar name={r.name} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-brand-950">{r.name}</p>
                    <p className="text-xs text-ink-muted">
                      {r.className} · {r.courseName}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                      {r.missingAssignments > 0 && (
                        <span className="rounded bg-amber-50 px-2 py-1 text-amber-800">
                          {t("monitoring:dashboard.missingReason", {
                            count: r.missingAssignments,
                          })}
                        </span>
                      )}
                      {r.lowResults >= 2 && (
                        <span className="rounded bg-rose-50 px-2 py-1 text-rose-700">
                          {t("monitoring:dashboard.lowReason", {
                            count: r.lowResults,
                          })}
                        </span>
                      )}
                      {r.absenceLimit !== null &&
                        r.absences > 0 &&
                        r.absences >= r.absenceLimit && (
                          <span className="rounded bg-rose-50 px-2 py-1 text-rose-700">
                            {t("monitoring:dashboard.absentReason", {
                              count: r.absences,
                              limit: r.absenceLimit,
                            })}
                          </span>
                        )}
                    </div>
                  </div>
                  <button
                    className="shrink-0 rounded-lg p-2 text-brand-700 hover:bg-brand-50"
                    aria-label={t("monitoring:dashboard.inspectStudent", {
                      name: r.name,
                    })}
                    onClick={(e) =>
                      inspect(
                        {
                          studentId: r.studentId,
                          classId: r.classId,
                          className: r.className,
                          name: r.name,
                        },
                        e.currentTarget,
                      )
                    }
                  >
                    <ArrowUpRight size={18} />
                  </button>
                </div>
              ))
            ) : (
              <p className="py-4 text-sm text-ink-muted">
                {t("monitoring:dashboard.noAttention")}
              </p>
            )}
          </div>
          <p className="mt-3 text-xs text-ink-muted">
            {t("monitoring:dashboard.previewCount", {
              shown: d.attention.length,
              total: d.attentionRows,
            })}
          </p>
          <Link
            className="mt-3 inline-block text-sm font-semibold text-brand-700"
            to={url("students", { problem: "Attention" })}
          >
            {t("monitoring:dashboard.allStudents")}
          </Link>
        </Panel>
        <Panel
          icon={ClipboardList}
          title={t("monitoring:dashboard.teaching")}
          description={t("monitoring:dashboard.teachingHelp")}
        >
          <div className="divide-y divide-line">
            {!hope && v.queueAvailable !== false && (
              <button
                className="w-full rounded-lg py-3 text-left hover:bg-brand-50"
                onClick={(e) =>
                  setQueue({ trigger: e.currentTarget, scopeKey })
                }
              >
                <strong className="block text-brand-950">
                  {t("monitoring:dashboard.queue", { count: v.awaitingGrade })}
                </strong>
                <span className="mt-1 block text-xs text-ink-muted">
                  {t("monitoring:dashboard.unreleased", {
                    count: v.unreleased,
                  })}
                </span>
              </button>
            )}
            <button
              className="block w-full py-3 text-left hover:bg-brand-50"
              onClick={(e) =>
                open("attendance", e.currentTarget, { problem: "Unrecorded" })
              }
            >
              <strong
                className={
                  review + unrecorded ? "text-amber-800" : "text-brand-950"
                }
              >
                {t("monitoring:dashboard.review", {
                  count: review + unrecorded,
                })}
              </strong>
              <span className="mt-1 block text-xs text-ink-muted">
                {t("monitoring:dashboard.reviewDetail", {
                  review,
                  missing: unrecorded,
                })}
              </span>
            </button>
            <button
              className="block w-full py-3 text-left hover:bg-brand-50"
              onClick={(e) => open("teaching", e.currentTarget)}
            >
              <strong className="text-brand-950">
                {t("monitoring:dashboard.sessions", {
                  done: d.confirmedSessions,
                  total: d.endedSessions,
                })}
              </strong>
              <span className="mt-1 block text-xs text-brand-700">
                {t("monitoring:detail.openTeaching")}
              </span>
            </button>
          </div>
          {!hope && (
            <Link
              className="mt-2 inline-block text-sm font-semibold text-brand-700"
              to={url("operations")}
            >
              {t("monitoring:dashboard.operations")}
            </Link>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          icon={TrendingUp}
          title={t("monitoring:attendanceTrend")}
          description={t("monitoring:dashboard.attendanceHelp")}
        >
          {a.expected ? (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={series}
                    margin={{ left: -15, right: 10, top: 10 }}
                    accessibilityLayer
                    onClick={(state) => {
                      if (!state) return;
                      const index = Number(
                        (state as unknown as { activeIndex?: string | number })
                          .activeIndex,
                      );
                      if (Number.isInteger(index))
                        openWeek("attendance", index);
                    }}
                  >
                    <CartesianGrid stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11 }}
                      minTickGap={20}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(n) => `${n}%`}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip formatter={(n) => `${formatNumber(Number(n))}%`} />
                    <Legend />
                    <Area
                      type="linear"
                      dataKey="attendance"
                      name={t("monitoring:attendanceRate")}
                      stroke={palette.brand}
                      fill={palette.brand}
                      fillOpacity={0.07}
                      connectNulls={false}
                    />
                    <Line
                      type="linear"
                      dataKey="coverage"
                      name={t("monitoring:dashboard.confirmed")}
                      stroke={palette.neutral}
                      strokeDasharray="4 4"
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <WeekLinks
                weeks={v.trend.map((w) => w.weekStart)}
                onSelect={(index) => openWeek("attendance", index)}
              />
            </>
          ) : (
            <WidgetState empty={t("monitoring:noAttendance")} />
          )}
        </Panel>
        <Panel
          icon={BarChart3}
          title={t("monitoring:assignmentStates")}
          description={t("monitoring:dashboard.workHelp")}
        >
          {due ? (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={series}
                    margin={{ left: -15, right: 10, top: 10 }}
                    accessibilityLayer
                  >
                    <CartesianGrid stroke={palette.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11 }}
                      minTickGap={20}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    {(
                      [
                        [
                          "returned",
                          "monitoring:dashboard.returned",
                          palette.success,
                          "Returned",
                        ],
                        [
                          "awaitingGrade",
                          "monitoring:awaitingGrade",
                          palette.brand,
                          "AwaitingGrade",
                        ],
                        [
                          "unreleased",
                          "monitoring:gradedUnreleased",
                          "#9275cd",
                          "Unreleased",
                        ],
                        [
                          "missing",
                          "monitoring:dashboard.notSubmitted",
                          palette.warning,
                          "MissingWork",
                        ],
                      ] as const
                    ).map(([key, label, color, problem]) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        name={t(label)}
                        stackId="work"
                        fill={color}
                        maxBarSize={34}
                        onClick={(_entry, index) =>
                          openWeek("assignments", index, problem)
                        }
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <WeekLinks
                weeks={v.trend.map((w) => w.weekStart)}
                onSelect={(index) => openWeek("assignments", index)}
              />
            </>
          ) : (
            <WidgetState empty={t("monitoring:noDueWork")} />
          )}
        </Panel>
      </div>
      <Panel
        icon={Table2}
        title={t("monitoring:dashboard.classes")}
        description={t("monitoring:dashboard.classesHelp")}
      >
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <MonitoringTableSearch
            key={scope.search ?? ""}
            initial={scope.search ?? ""}
            onSubmit={(value) => changeTable("search", value)}
          />
          <label className="ml-auto text-xs text-ink-muted">
            {t("monitoring:sortResults")}
            <select
              className="ml-2 h-10 max-w-full rounded-lg border border-line bg-white px-3 text-sm"
              value={scope.sort ?? "name"}
              onChange={(e) => changeTable("sort", e.target.value)}
            >
              <option value="name">{t("monitoring:detail.sortName")}</option>
              <option value="priority">
                {t("monitoring:detail.sortAttention")}
              </option>
              <option value="score">{t("monitoring:detail.sortScore")}</option>
            </select>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line bg-slate-50 text-xs text-ink-muted">
              <tr>
                {(
                  [
                    "class",
                    "seats",
                    "attendance",
                    "submitted",
                    "grades",
                    "attention",
                  ] as const
                ).map((k) => (
                  <th key={k} className="px-3 py-3">
                    {t(`monitoring:dashboard.columns.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {v.classes.items.map((r) => {
                const n = attendanceTotals(r.attendance),
                  due = assignmentTotal(r.assignments),
                  grade = d.classGrades.find((g) => g.classId === r.classId);
                return (
                  <tr key={r.classId} className="hover:bg-brand-50/40">
                    <td className="px-3 py-3">
                      <button
                        className="font-semibold text-brand-700 hover:underline"
                        onClick={(e) => classLink(r, e.currentTarget)}
                      >
                        {r.name}
                      </button>
                      <p
                        className="max-w-56 truncate text-xs text-ink-muted"
                        title={`${r.courseName} · ${r.programName}`}
                      >
                        {r.courseName} · {r.programName}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">
                        {r.currentMentorName ??
                          t("monitoring:problems.MissingMentor")}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {r.enrollmentSeats ?? 0}/{r.capacity ?? 0}
                    </td>
                    <td className="px-3 py-3">
                      <Percent value={percentage(n.attended, n.recorded)} />
                      {n.expected > 0 && (
                        <p className="mt-1 text-xs text-ink-muted">
                          {t("monitoring:detail.confirmedCoverage", {
                            recorded: n.recorded,
                            total: n.expected,
                          })}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {due ? (
                        <>
                          <Percent
                            value={percentage(due - r.assignments.missing, due)}
                          />
                          <p className="text-xs text-ink-muted">
                            {due - r.assignments.missing}/{due}
                          </p>
                        </>
                      ) : (
                        <span className="text-xs text-ink-muted">
                          {t("monitoring:noDueWork")}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Percent value={grade?.meanPercent ?? null} />
                      <p className="text-xs text-ink-muted">
                        {t("monitoring:dashboard.samples", {
                          count: grade?.samples ?? 0,
                        })}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {(r.attentionStudents ?? 0) > 0 ? (
                        <Link
                          className="rounded-md bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800"
                          to={url("students", {
                            classId: String(r.classId),
                            problem: "Attention",
                          })}
                        >
                          {t("monitoring:detail.studentsCount", {
                            count: r.attentionStudents,
                          })}
                        </Link>
                      ) : (
                        <span className="text-xs text-ink-muted">
                          {t(
                            n.expected + due === 0
                              ? "monitoring:detail.noEvidenceClass"
                              : "monitoring:detail.noClassAlert",
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!v.classes.items.length && (
          <WidgetState
            empty={t(
              scope.search
                ? "monitoring:dashboard.noSearchResults"
                : "monitoring:dashboard.noClassEvidence",
            )}
          />
        )}
        <Pagination
          page={v.classes.pageNumber}
          pageSize={v.classes.pageSize}
          totalPages={v.classes.totalPages}
          totalCount={v.classes.totalCount}
          onChange={(page) => {
            const q = new URLSearchParams(params);
            q.set("page", String(page));
            setParams(q, { replace: true, preventScrollReset: true });
          }}
          onPageSizeChange={(size) => changeTable("pageSize", String(size))}
        />
        <Link
          className="mt-3 inline-block text-sm font-semibold text-brand-700"
          to={url("students", { problem: "NoEvidence" })}
        >
          {t("monitoring:dashboard.noEvidenceLink")}
        </Link>
      </Panel>
      {detail && detail.scopeKey === scopeKey && (
        <MonitoringInsightDrawer
          key={`${detail.kind}:${detail.fromDate}:${detail.problem}`}
          selection={detail}
          scope={scope}
          onClose={() => setDetail(null)}
          inspect={(selection, trigger) => {
            setDetail(null);
            inspect(selection, detail.trigger ?? trigger);
          }}
        />
      )}
      {queue && queue.scopeKey === scopeKey && (
        <MonitoringQueueDrawer
          scope={scope}
          trigger={queue.trigger}
          onClose={() => {
            setQueue(null);
            resource.reload();
          }}
        />
      )}
    </div>
  );
}
function WeekLinks({
  weeks,
  onSelect,
}: {
  weeks: string[];
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <details className="mt-3 border-t border-line pt-2 text-xs text-ink-muted">
      <summary className="cursor-pointer font-semibold text-brand-700">
        {t("monitoring:detail.weekly")}
      </summary>
      <div className="mt-2 flex flex-wrap gap-2">
        {weeks.map((week, index) => (
          <button
            key={week}
            className="rounded-md border border-line px-2 py-1 hover:bg-brand-50"
            onClick={() => onSelect(index)}
          >
            {dateLabel(week, true, getLocale())}
          </button>
        ))}
      </div>
    </details>
  );
}

function MonitoringTableSearch({
  initial,
  onSubmit,
}: {
  initial: string;
  onSubmit: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  return (
    <form
      className="flex w-full items-end gap-3 sm:w-auto"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(draft.trim());
      }}
    >
      <label className="min-w-0 flex-1 text-xs text-ink-muted sm:w-72">
        {t("monitoring:dashboard.tableSearch")}
        <input
          className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <button
        type="submit"
        className="h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold text-brand-700"
      >
        {t("monitoring:detail.search")}
      </button>
    </form>
  );
}
