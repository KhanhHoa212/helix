import { MonitoringQueueDrawer } from "./MonitoringQueueDrawer";
import { readMonitoringScope } from "../types";
import { useState } from "react";
import { useMonitoring } from "../context";
import { monitoringStudentsUrl } from "../navigation";
import type { InspectMonitoring } from "./MonitoringEvidenceDrawer";
import { useTranslation, getLocale } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CalendarCheck,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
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
import { MonitoringEntityLink as AcademicEntityLink } from "../context";
import { monitoringRoutes as coordinatorRoutes } from "../context";
import { WidgetState, Percent } from "./MonitoringStates";
import type { LiveResource } from "../types";
import {
  dateLabel,
  dateRangeLabels,
  percentage,
} from "@/features/monitoring/format";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorLearning,
} from "@/features/monitoring/types";
import {
  Avatar,
  ChartTip,
  KpiTile,
  Panel,
  ProgressBar,
  palette,
  tableClass,
} from "@/features/monitoring/components/MonitoringUi";
const axis = { fontSize: 11, fill: palette.axis };
function RateCell({ rate, detail }: { rate: number | null; detail: string }) {
  // Neutral brand colour: no unconfirmed threshold is implied for the bar.
  return (
    <div className="min-w-[96px]">
      <div className="flex items-baseline justify-between gap-2">
        <strong className="tabular-nums text-brand-950">
          <Percent value={rate} />
        </strong>
        <span className="text-xs text-ink-subtle">
          {rate !== null ? detail : ""}
        </span>
      </div>
      <ProgressBar value={rate} className="mt-1.5 !h-1.5" />
    </div>
  );
}
export function LiveLearning({
  resource,
  inspect,
}: {
  resource: LiveResource<CoordinatorLearning>;
  inspect: InspectMonitoring;
}) {
  const { t } = useTranslation();
  const { hope } = useMonitoring();
  const [chartsOpen, setChartsOpen] = useState(false);
  const [queue, setQueue] = useState<{
    mentorId?: number;
    state?: string;
    trigger: HTMLElement;
    scopeKey: string;
  } | null>(null);
  const [params, setParams] = useSearchParams();
  if (queue && queue.scopeKey !== params.toString()) setQueue(null);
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
      label: dateLabel(week.weekStart, true, getLocale()),
      attendanceRate: percentage(totals.attended, totals.recorded),
      coverage: percentage(totals.recorded, totals.expected),
      submissionRate: percentage(weekDue - week.assignments.missing, weekDue),
    };
  });
  const range = dateRangeLabels(value.fromDate, value.toDate, getLocale());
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
    <div className="space-y-5" aria-label={t("monitoring:learningAria")}>
      <details className="rounded-lg bg-brand-50/60 px-3 py-2 text-xs leading-relaxed text-brand-900">
        <summary className="cursor-pointer font-medium">
          {range.from} – {range.to} · {t("monitoring:periodTimeZone")}
          {value.context?.includesCurrentDay && (
            <> · {t("monitoring:currentPeriodOpen")}</>
          )}
        </summary>
        <p className="mt-2">
          {t(
            value.context?.includesCurrentDay
              ? "monitoring:periodLimit"
              : "monitoring:closedPeriod",
          )}
        </p>
      </details>

      {(value.attendance.needsReviewRecords ?? 0) > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t("monitoring:attendanceReviewHelp", {
            count: value.attendance.needsReviewRecords ?? 0,
          })}
        </p>
      )}
      {(value.attendance.unattributedRecords ?? 0) +
        (value.attendance.legacyRecords ?? 0) >
        0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-relaxed text-amber-900">
          {t("monitoring:attendanceAttributionHelp", {
            unattributed: value.attendance.unattributedRecords ?? 0,
            legacy: value.attendance.legacyRecords ?? 0,
          })}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={CalendarCheck}
          label={t("monitoring:attendanceRate")}
          value={<Percent value={attendanceRate} />}
          caption={
            attendance.recorded === 0
              ? t("monitoring:noRecordedAttendance")
              : t("monitoring:attendedSummary", {
                  attended: formatNumber(attendance.attended),
                  recorded: formatNumber(attendance.recorded),
                })
          }
        />
        <KpiTile
          icon={CheckCheck}
          label={t("monitoring:coverage")}
          value={<Percent value={coverageRate} />}
          caption={
            attendance.expected === 0
              ? t("monitoring:noAttendance")
              : t("monitoring:recordedSummary", {
                  recorded: formatNumber(attendance.recorded),
                  expected: formatNumber(attendance.expected),
                })
          }
          progress={coverageRate}
          tone={coverageRate === 100 ? "success" : "warning"}
        />
        <KpiTile
          icon={ClipboardCheck}
          label={t("monitoring:submittedWork")}
          value={<Percent value={submissionRate} />}
          caption={
            due === 0
              ? t("monitoring:noDueWork")
              : t("monitoring:dueSummary", {
                  submitted: formatNumber(submitted),
                  due: formatNumber(due),
                  missing: formatNumber(value.assignments.missing),
                })
          }
          tone="success"
        />
        <KpiTile
          icon={ClipboardList}
          label={t("monitoring:matchingClasses")}
          value={formatNumber(value.classes.totalCount)}
          caption={t("monitoring:matchingClassesHelp")}
        />
      </div>

      <div
        className={`grid grid-cols-1 items-start gap-5 ${value.queueAvailable !== false ? "2xl:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]" : ""}`}
      >
        <Panel
          icon={Table2}
          title={t("monitoring:classLearning")}
          description={t("monitoring:classLearningHelp")}
        >
          {!page.items.length ? (
            <WidgetState empty={t("monitoring:noClassEvidence")} />
          ) : (
            <div className="max-w-full overflow-x-auto">
              <table className={`${tableClass} min-w-[780px]`}>
                <caption className="sr-only">
                  {t("monitoring:classEvidenceCaption")}
                </caption>
                <thead>
                  <tr>
                    <th>{t("monitoring:class")}</th>
                    <th>{t("monitoring:currentMentor")}</th>
                    <th>{t("monitoring:attendance")}</th>
                    <th>{t("monitoring:recorded")}</th>
                    <th>{t("monitoring:submitted")}</th>
                    <th className="text-right">{t("monitoring:missing")}</th>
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
                          <button
                            className="mt-1 block text-xs font-semibold text-brand-700 hover:underline"
                            onClick={(event) =>
                              inspect(
                                {
                                  classId: item.classId,
                                  name: item.name,
                                  className: `${item.courseName} · ${item.programName}`,
                                },
                                event.currentTarget,
                              )
                            }
                          >
                            {t("monitoring:inspect")}
                          </button>
                          <Link
                            to={monitoringStudentsUrl(
                              hope,
                              params,
                              item.classId,
                            )}
                            className="mt-1 block text-xs font-semibold text-brand-700 hover:underline"
                          >
                            {t("monitoring:viewStudents")}
                          </Link>
                          <p className="mt-0.5 max-w-[220px] truncate text-xs text-ink-subtle">
                            {item.courseName} · {item.programName}
                          </p>
                        </td>
                        <td className="pr-4 text-xs text-ink-muted">
                          {item.currentMentorName ??
                            t("monitoring:problems.MissingMentor")}
                        </td>
                        <td className="pr-4">
                          <RateCell
                            rate={percentage(a.attended, a.recorded)}
                            detail={`${formatNumber(a.attended)}/${formatNumber(a.recorded)}`}
                          />
                        </td>
                        <td className="pr-4">
                          <RateCell
                            rate={percentage(a.recorded, a.expected)}
                            detail={t("monitoring:unknownCount", {
                              count: item.attendance.unrecorded,
                            })}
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
            </div>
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

        {value.queueAvailable !== false && (
          <Panel
            icon={ClipboardList}
            title={t("monitoring:gradingQueue")}
            description={t("monitoring:gradingQueueHelp")}
          >
            <div className="mb-5 grid grid-cols-2 gap-3">
              {(["AwaitingGrade", "Unreleased"] as const).map((state) => (
                <button
                  key={state}
                  onClick={(e) =>
                    setQueue({
                      state,
                      trigger: e.currentTarget,
                      scopeKey: params.toString(),
                    })
                  }
                  className="rounded-xl bg-brand-50 p-3 text-left hover:ring-1 hover:ring-brand-300"
                >
                  <strong className="text-2xl tabular-nums text-brand-950">
                    {state === "AwaitingGrade"
                      ? value.awaitingGrade
                      : value.unreleased}
                  </strong>
                  <span className="mt-1 block text-xs text-ink-muted">
                    {t(
                      state === "AwaitingGrade"
                        ? "monitoring:awaitingGrade"
                        : "monitoring:gradedUnreleased",
                    )}
                  </span>
                </button>
              ))}
            </div>
            {!value.mentorQueue.length ? (
              <WidgetState empty={t("monitoring:noQueue")} />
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
                          <button
                            onClick={(e) =>
                              setQueue({
                                mentorId: mentor.mentorId ?? undefined,
                                trigger: e.currentTarget,
                                scopeKey: params.toString(),
                              })
                            }
                            className="truncate text-left font-semibold text-brand-950 underline"
                          >
                            {mentor.name}
                          </button>
                          <span className="shrink-0 text-ink-muted">
                            {t("monitoring:queueCounts", {
                              awaiting: mentor.awaitingGrade,
                              unreleased: mentor.unreleased,
                            })}
                          </span>
                        </div>
                        <div
                          className="mt-2 flex h-2 overflow-hidden rounded-full bg-brand-50"
                          style={{ width: `${(size / maxQueue) * 100}%` }}
                          role="img"
                          aria-label={t("monitoring:queueAria", {
                            awaiting: mentor.awaitingGrade,
                            unreleased: mentor.unreleased,
                          })}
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
            <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
              {t("monitoring:queueLimit")}
            </p>
          </Panel>
        )}
      </div>

      <details
        open={chartsOpen}
        onToggle={(event) => setChartsOpen(event.currentTarget.open)}
        className="rounded-xl border border-line bg-white p-3"
      >
        <summary className="cursor-pointer text-sm font-semibold text-brand-800">
          {t("monitoring:additionalAnalysis")}
        </summary>
        <p className="my-2 text-xs text-ink-muted">
          {t("monitoring:trendSampleHelp")}
        </p>
        {chartsOpen && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Panel
              icon={TrendingUp}
              title={t("monitoring:attendanceTrend")}
              description={t("monitoring:attendanceTrendHelp")}
            >
              {attendance.expected > 0 && attendance.recorded === 0 && (
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#fed7aa] bg-[#fffaf5] px-3.5 py-2.5 text-xs text-[#9a3412]">
                  <span className="font-semibold">
                    {t("monitoring:notice")}
                  </span>{" "}
                  {t("monitoring:attendanceNotRecorded", {
                    count: attendance.expected,
                  })}
                </div>
              )}
              {data.filter((week) => week.coverage !== null).length < 2 ? (
                <WidgetState empty={t("monitoring:trendNeedsTwoPeriods")} />
              ) : (
                <div
                  className="h-64"
                  aria-label={t("monitoring:attendanceChart")}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={data}
                      margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                      accessibilityLayer
                    >
                      <defs>
                        <linearGradient
                          id="att-fill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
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
                        tickFormatter={(value: number) => formatNumber(value)}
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
                              title={t("monitoring:weekOf", {
                                date: point.label,
                              })}
                              rows={[
                                {
                                  label: t("monitoring:attendance"),
                                  value: (
                                    <Percent value={point.attendanceRate} />
                                  ),
                                  color: palette.brand,
                                },
                                {
                                  label: t("monitoring:attended"),
                                  value: `${formatNumber(point.attended)}/${formatNumber(point.recorded)}`,
                                },
                                {
                                  label: t("monitoring:unrecorded"),
                                  value: point.unrecorded,
                                },
                                {
                                  label: t("monitoring:coverage"),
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
                            ? t("monitoring:attendanceRate")
                            : t("monitoring:coverage")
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
                  <span>{t("monitoring:weeklyAttendance")}</span>
                </summary>
                <div className="max-w-full overflow-x-auto">
                  <table className={`${tableClass} mt-2 min-w-[480px]`}>
                    <caption className="sr-only">
                      {t("monitoring:countsCoverage")}
                    </caption>
                    <thead>
                      <tr>
                        <th>{t("monitoring:week")}</th>
                        <th>{t("monitoring:attendedRecorded")}</th>
                        <th>{t("monitoring:unknown")}</th>
                        <th>{t("monitoring:coverageShort")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((week) => (
                        <tr key={week.label}>
                          <td>{week.label}</td>
                          <td>
                            {formatNumber(week.attended)}/
                            {formatNumber(week.recorded)}
                          </td>
                          <td>{formatNumber(week.unrecorded)}</td>
                          <td>
                            <Percent value={week.coverage} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </Panel>

            <Panel
              icon={BarChart3}
              title={t("monitoring:assignmentEngagement")}
              description={t("monitoring:assignmentEngagementHelp")}
            >
              {data.filter((week) => week.submissionRate !== null).length <
              2 ? (
                <WidgetState empty={t("monitoring:trendNeedsTwoPeriods")} />
              ) : (
                <div
                  className="h-64"
                  aria-label={t("monitoring:assignmentChart")}
                >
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
                        tickFormatter={(value: number) => formatNumber(value)}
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
                              title={t("monitoring:weekOf", {
                                date: point.label,
                              })}
                              rows={[
                                {
                                  label: t("monitoring:returned"),
                                  value: point.returned,
                                  color: palette.success,
                                },
                                {
                                  label: t("monitoring:unreleased"),
                                  value: point.unreleased,
                                  color: palette.brandSoft,
                                },
                                {
                                  label: t("monitoring:awaitingGrade"),
                                  value: point.awaitingGrade,
                                  color: palette.brand,
                                },
                                {
                                  label: t("monitoring:missing"),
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
                        name={t("monitoring:returned")}
                        stackId="work"
                        fill={palette.success}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="unreleased"
                        name={t("monitoring:unreleased")}
                        stackId="work"
                        fill={palette.brandSoft}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="awaitingGrade"
                        name={t("monitoring:awaitingGrade")}
                        stackId="work"
                        fill={palette.brand}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="missing"
                        name={t("monitoring:missing")}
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
                  <span>{t("monitoring:assignmentCounts")}</span>
                </summary>
                <div className="max-w-full overflow-x-auto">
                  <table className={`${tableClass} mt-2 min-w-[480px]`}>
                    <caption className="sr-only">
                      {t("monitoring:assignmentStates")}
                    </caption>
                    <thead>
                      <tr>
                        <th>{t("monitoring:week")}</th>
                        <th>{t("monitoring:missing")}</th>
                        <th>{t("monitoring:awaiting")}</th>
                        <th>{t("monitoring:unreleased")}</th>
                        <th>{t("monitoring:returned")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((week) => (
                        <tr key={week.label}>
                          <td>{week.label}</td>
                          <td>{formatNumber(week.missing)}</td>
                          <td>{formatNumber(week.awaitingGrade)}</td>
                          <td>{formatNumber(week.unreleased)}</td>
                          <td>{formatNumber(week.returned)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </Panel>
          </div>
        )}
      </details>

      <details className="group rounded-2xl border border-line/70 bg-white px-4 py-2 text-xs leading-relaxed text-ink-muted">
        <summary className="flex cursor-pointer list-none items-center justify-between py-1.5 font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
          <span>{t("monitoring:eligibility")}</span>
          <ChevronDown
            size={14}
            className="shrink-0 text-ink-muted transition-transform group-open:rotate-180"
          />
        </summary>
        <p className="pb-2 text-ink-subtle">{t("monitoring:historyLimit")}</p>
      </details>
      {queue &&
        queue.scopeKey === params.toString() &&
        value.queueAvailable !== false && (
          <MonitoringQueueDrawer
            scope={readMonitoringScope(params)}
            mentorId={queue.mentorId}
            initialState={queue.state}
            trigger={queue.trigger}
            onClose={() => {
              setQueue(null);
              resource.retry?.();
            }}
          />
        )}
    </div>
  );
}
