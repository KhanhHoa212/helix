import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronDown,
  ClipboardList,
  ClipboardPen,
  ClipboardX,
  GraduationCap,
} from "lucide-react";
import {
  ArcGauge,
  BentoSwitch,
  CardTitle,
  ChartLegend,
  FilterChip,
  FilterTabs,
  Insight,
  LinkedDonut,
  MiniKpi,
  SpecList,
  TONE,
  TelemetryChart,
  bentoCard,
  dayLabels,
  insetPanel,
  type DonutPart,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import {
  Percent,
  WidgetState,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import {
  AMBER,
  BRAND,
  CardPagination,
  CountBadge,
  CountsDetails,
  EmptyRow,
  GREEN,
  LiveFallback,
  MeterCell,
  TableCard,
  UpdatedAt,
  initials,
  number,
  rise,
  rowAction,
  rowBase,
  rowIcon,
  tableBase,
  tdBase,
  thBase,
  theadBase,
  usePaging,
  useScopedLink,
  whole,
} from "@/features/coordinator/components/monitoring/LiveBento";
import {
  AUDIENCE_LINKS,
  type MonitoringAudience,
} from "@/features/coordinator/components/monitoring/monitoringAudience";
import {
  dateLabel,
  percentage,
} from "@/features/coordinator/dashboard-preview/sampleData";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { LiveResource } from "@/features/coordinator/types";
import {
  assignmentTotal,
  attendanceTotals,
  type AssignmentCounts,
  type CoordinatorLearning,
} from "@/features/coordinator/types/monitoring";
import { getLocale, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

type Flow = "attendance" | "recording" | "assignments";
type ClassTab = "all" | "followUp" | "upToDate";
type WorkState = keyof AssignmentCounts;

const TABLE_ID = "monitoring-class-learning";

const STATE_COLOR: Record<WorkState, string> = {
  missing: AMBER,
  awaitingGrade: BRAND,
  unreleased: "rgba(13, 121, 199, 0.38)",
  returned: GREEN,
};

const STATE_LABEL = {
  missing: "monitoring:missing",
  awaitingGrade: "monitoring:awaitingGrade",
  unreleased: "monitoring:unreleased",
  returned: "monitoring:returned",
} as const;

const rate = (a: number, b: number) =>
  a + b === 0 ? null : `${Math.round((a / (a + b)) * 100)}%`;

/** Bring the filtered table into view so the click visibly lands on its numbers. */
const showTable = () =>
  document
    .getElementById(TABLE_ID)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * Learning evidence of the reader's classes: attendance and submissions over the chosen weeks, per class, and the
 * work waiting for a grade. A coordinator also sees which mentors hold the queue; a mentor gets the grading page.
 */
export function LiveLearning({
  resource,
  audience = "coordinator",
}: {
  resource: LiveResource<CoordinatorLearning>;
  audience?: MonitoringAudience;
}) {
  const links = AUDIENCE_LINKS[audience];
  const { t, i18n } = useTranslation();
  const changePage = usePaging();
  const scoped = useScopedLink();
  const [flow, setFlow] = useState<Flow>("attendance");
  const [tab, setTab] = useState<ClassTab>("all");
  const [state, setState] = useState<WorkState | null>(null);
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return <LiveFallback loading={resource.loading} retry={resource.retry} />;

  const locale = getLocale();
  const from = dateLabel(value.fromDate, true, locale);
  const to = dateLabel(value.toDate, true, locale);
  const attendance = attendanceTotals(value.attendance);
  const due = assignmentTotal(value.assignments);
  const submitted = due - value.assignments.missing;
  const attendanceRate = percentage(attendance.attended, attendance.recorded);
  const coverageRate = percentage(attendance.recorded, attendance.expected);
  const submissionRate = percentage(submitted, due);
  const weeks = value.trend.map((week) => {
    const totals = attendanceTotals(week.attendance);
    const weekDue = assignmentTotal(week.assignments);
    return {
      ...week.assignments,
      ...totals,
      absentOrExcused: week.attendance.absent + week.attendance.excused,
      unrecorded: week.attendance.unrecorded,
      submitted: weekDue - week.assignments.missing,
      short: dayLabels(week.weekStart, i18n.language).short,
      label: dateLabel(week.weekStart, true, locale),
      attendanceRate: percentage(totals.attended, totals.recorded),
      coverage: percentage(totals.recorded, totals.expected),
    };
  });

  const series = {
    attendance: {
      a: t("monitoring:attendedLabel"),
      b: t("monitoring:absentOrExcused"),
      av: weeks.map((week) => week.attended),
      bv: weeks.map((week) => week.absentOrExcused),
      compare: t("monitoring:attendanceRate"),
      help: t("monitoring:attendanceTrendHelp"),
      empty: !attendance.expected ? t("monitoring:noAttendance") : null,
      summary: t("monitoring:attendanceInsight", {
        weeks: weeks.length,
        attended: number(attendance.attended),
        absent: number(value.attendance.absent),
        excused: number(value.attendance.excused),
      }),
    },
    recording: {
      a: t("monitoring:recorded"),
      b: t("monitoring:unrecorded"),
      av: weeks.map((week) => week.recorded),
      bv: weeks.map((week) => week.unrecorded),
      compare: t("monitoring:coverageShort"),
      help: t("monitoring:recordingHelp"),
      empty: !attendance.expected ? t("monitoring:noAttendance") : null,
      summary: t("monitoring:recordingInsight", {
        recorded: number(attendance.recorded),
        expected: number(attendance.expected),
        unrecorded: number(value.attendance.unrecorded),
      }),
    },
    assignments: {
      a: t("monitoring:submitted"),
      b: t("monitoring:missing"),
      av: weeks.map((week) => week.submitted),
      bv: weeks.map((week) => week.missing),
      compare: t("monitoring:submittedWork"),
      help: t("monitoring:assignmentEngagementHelp"),
      empty: !due ? t("monitoring:noDueWork") : null,
      summary: t("monitoring:assignmentInsight", {
        submitted: number(submitted),
        due: number(due),
        awaiting: number(value.assignments.awaitingGrade),
        unreleased: number(value.assignments.unreleased),
        returned: number(value.assignments.returned),
      }),
    },
  }[flow];
  const lastActive = series.av.reduce(
    (found, a, index) => (a || series.bv[index] ? index : found),
    -1,
  );

  const page = value.classes;
  const rows = page.items.filter((item) => {
    if (state && item.assignments[state] <= 0) return false;
    const open =
      item.assignments.missing > 0 ||
      item.assignments.awaitingGrade > 0 ||
      item.attendance.unrecorded > 0;
    if (tab === "followUp") return open;
    if (tab === "upToDate") return !open;
    return true;
  });
  const stateLabel = state ? t(STATE_LABEL[state]) : null;
  const attendanceCaption =
    attendanceRate === null
      ? t("monitoring:notEnough")
      : t("monitoring:attendedShort", {
          attended: number(attendance.attended),
          recorded: number(attendance.recorded),
        });
  const maxQueue = Math.max(
    ...value.mentorQueue.map((m) => m.awaitingGrade + m.unreleased),
    1,
  );
  // Classes of this page with work to grade or release, most first (counts of work due in the period).
  const classQueue = page.items
    .map((item) => ({
      ...item,
      size: item.assignments.awaitingGrade + item.assignments.unreleased,
    }))
    .filter((item) => item.size > 0)
    .sort((a, b) => b.size - a.size)
    .slice(0, 2);
  const maxClassQueue = Math.max(...classQueue.map((item) => item.size), 1);

  return (
    <div
      className="grid min-w-0 gap-4"
      aria-label={t("monitoring:learningAria")}
    >
      <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-12">
        <section
          className={cn(
            bentoCard,
            "bento-rise flex flex-col justify-between gap-4 p-5 lg:col-span-5",
          )}
          style={rise(0)}
        >
          <CardTitle
            title={t("monitoring:learningHealth")}
            description={t("monitoring:periodRange", { from, to })}
            aside={<UpdatedAt iso={value.asOfUtc} />}
          />
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                [
                  "awaitingGrade",
                  ClipboardList,
                  value.assignments.awaitingGrade,
                ],
                ["unreleased", ClipboardPen, value.assignments.unreleased],
                ["missing", ClipboardX, value.assignments.missing],
              ] as const
            ).map(([key, icon, count]) => (
              <MiniKpi
                key={key}
                icon={icon}
                iconColor={count > 0 ? TONE.Warning.fill : "#94a3b8"}
                value={number(count)}
                label={t(
                  key === "awaitingGrade"
                    ? "monitoring:awaiting"
                    : STATE_LABEL[key],
                )}
                active={state === key}
                title={t("monitoring:filterPage")}
                onClick={() => {
                  setState(state === key ? null : key);
                  if (state !== key) showTable();
                }}
              />
            ))}
          </div>
          <ArcGauge
            value={whole(attendanceRate)}
            caption={attendanceCaption}
            label={`${t("monitoring:attendanceRate")}: ${attendanceRate === null ? attendanceCaption : t("monitoring:attendedSummary", { attended: number(attendance.attended), recorded: number(attendance.recorded) })}`}
          />
          <SpecList
            items={[
              {
                label: t("monitoring:coverage"),
                value: (
                  <>
                    <Percent value={coverageRate} /> (
                    {number(attendance.recorded)}/{number(attendance.expected)})
                  </>
                ),
              },
              {
                label: t("monitoring:submittedWork"),
                value: (
                  <>
                    <Percent value={submissionRate} /> ({number(submitted)}/
                    {number(due)})
                  </>
                ),
              },
              {
                label: t("monitoring:unrecorded"),
                value: number(value.attendance.unrecorded),
              },
              {
                label: t("monitoring:returned"),
                value: number(value.assignments.returned),
              },
            ]}
          />
        </section>

        <section
          className={cn(
            bentoCard,
            "bento-rise flex flex-col gap-3 p-5 lg:col-span-7",
          )}
          style={rise(1)}
        >
          <CardTitle
            title={t("monitoring:weeklyTrend", { count: weeks.length })}
            description={series.help}
            aside={
              <BentoSwitch
                role="radiogroup"
                label={t("monitoring:trendViews")}
                value={flow}
                onChange={setFlow}
                options={(
                  ["attendance", "recording", "assignments"] as const
                ).map((key) => ({
                  value: key,
                  label: t(`monitoring:flow.${key}`),
                }))}
              />
            }
          />
          {attendance.expected > 0 && attendance.recorded === 0 && (
            <p
              role="note"
              className="m-0 rounded-xl border px-3.5 py-2.5 text-xs"
              style={{
                background: TONE.Warning.bg,
                color: TONE.Warning.fg,
                borderColor:
                  "color-mix(in srgb, var(--tone-warning-fg) 30%, transparent)",
              }}
            >
              <strong className="font-semibold">
                {t("monitoring:notice")}
              </strong>{" "}
              {t("monitoring:attendanceNotRecorded", {
                count: attendance.expected,
              })}
            </p>
          )}
          {series.empty ? (
            <WidgetState empty={series.empty} />
          ) : (
            <>
              <ChartLegend a={series.a} b={series.b} />
              <TelemetryChart
                key={flow}
                labels={weeks.map((week) => week.short)}
                fullLabels={weeks.map((week) =>
                  t("monitoring:weekOf", { date: week.label }),
                )}
                a={{ label: series.a, values: series.av }}
                b={{ label: series.b, values: series.bv }}
                compare={(a, b) => {
                  const share = rate(a, b);
                  return share ? { label: series.compare, value: share } : null;
                }}
                defaultIndex={lastActive >= 0 ? lastActive : undefined}
                ariaLabel={t("monitoring:weeklyChartAria", {
                  count: weeks.length,
                  a: series.a,
                  b: series.b,
                })}
                formatNumber={number}
              />
            </>
          )}
          <Insight label={t("monitoring:summaryLabel")}>
            {series.summary}
          </Insight>
          {flow === "assignments" ? (
            <CountsDetails summary={t("monitoring:assignmentCounts")}>
              <table className={cn(tableBase, "min-w-[420px]")}>
                <caption className="sr-only">
                  {t("monitoring:assignmentStates")}
                </caption>
                <thead className={theadBase}>
                  <tr>
                    <th scope="col" className={thBase}>
                      {t("monitoring:week")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:missing")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:awaiting")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:unreleased")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:returned")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {weeks.map((week) => (
                    <tr key={week.label}>
                      <td className={cn(tdBase, "py-2")}>{week.label}</td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.missing)}
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.awaitingGrade)}
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.unreleased)}
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.returned)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CountsDetails>
          ) : (
            <CountsDetails summary={t("monitoring:weeklyAttendance")}>
              <table className={cn(tableBase, "min-w-[480px]")}>
                <caption className="sr-only">
                  {t("monitoring:countsCoverage")}
                </caption>
                <thead className={theadBase}>
                  <tr>
                    <th scope="col" className={thBase}>
                      {t("monitoring:week")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:attendedRecorded")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:attendance")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:unknown")}
                    </th>
                    <th scope="col" className={thBase}>
                      {t("monitoring:coverageShort")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {weeks.map((week) => (
                    <tr key={week.label}>
                      <td className={cn(tdBase, "py-2")}>{week.label}</td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.attended)}/{number(week.recorded)}
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        <Percent value={week.attendanceRate} />
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        {number(week.unrecorded)}
                      </td>
                      <td className={cn(tdBase, "py-2")}>
                        <Percent value={week.coverage} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CountsDetails>
          )}
        </section>

        <section
          className={cn(
            bentoCard,
            "bento-rise flex flex-col gap-4 p-5 lg:col-span-5",
          )}
          style={rise(2)}
        >
          <CardTitle
            title={t("monitoring:assignmentStates")}
            description={t("monitoring:donutFilterHint")}
            aside={
              stateLabel && (
                <FilterChip
                  label={t("monitoring:clear")}
                  clearLabel={t("monitoring:clearFilterOf", {
                    label: stateLabel,
                  })}
                  onClear={() => setState(null)}
                />
              )
            }
          />
          <div className="my-auto">
            <LinkedDonut
              parts={(
                ["missing", "awaitingGrade", "unreleased", "returned"] as const
              ).map<DonutPart>((key) => ({
                key,
                label: t(STATE_LABEL[key]),
                value: value.assignments[key],
                color: STATE_COLOR[key],
              }))}
              selected={state}
              onSelect={(key) => setState(key as WorkState | null)}
              centerLabel={t("monitoring:dueAssignments")}
              emptyLabel={t("monitoring:noDueShort")}
              legendLabel={t("monitoring:assignmentStates")}
              formatNumber={number}
            />
          </div>
          <div className="mt-auto">
            <Insight label={t("monitoring:summaryLabel")}>
              {t("monitoring:dueSummary", {
                submitted: number(submitted),
                due: number(due),
                missing: number(value.assignments.missing),
              })}
            </Insight>
          </div>
        </section>

        <section
          className={cn(
            bentoCard,
            "bento-rise flex flex-col gap-4 p-5 lg:col-span-7",
          )}
          style={rise(3)}
        >
          <CardTitle
            title={t("monitoring:gradingQueue")}
            description={t("monitoring:gradingQueueHelp")}
            aside={
              links.grading && (
                <Link to={links.grading} className={rowAction}>
                  {t("monitoring:openGrading")}
                </Link>
              )
            }
          />
          {audience !== "coordinator" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <MiniKpi
                  icon={ClipboardList}
                  iconColor={
                    value.awaitingGrade > 0 ? TONE.Warning.fill : "#94a3b8"
                  }
                  value={number(value.awaitingGrade)}
                  label={t("monitoring:awaitingGrade")}
                  to={links.grading ?? undefined}
                  title={
                    links.grading ? t("monitoring:openGrading") : undefined
                  }
                />
                <MiniKpi
                  icon={ClipboardPen}
                  iconColor={
                    value.unreleased > 0 ? TONE.Warning.fill : "#94a3b8"
                  }
                  value={number(value.unreleased)}
                  label={t("monitoring:gradedUnreleased")}
                  to={links.grading ?? undefined}
                  title={
                    links.grading ? t("monitoring:openGrading") : undefined
                  }
                />
              </div>
              <div className="min-w-0">
                <p className="m-0 text-xs font-semibold text-ink">
                  {t("monitoring:queueByClass")}
                </p>
                <p className="m-0 mt-0.5 text-[11px] text-ink-muted">
                  {t("monitoring:queueByClassHelp")}
                </p>
                {classQueue.length ? (
                  <ul className="m-0 mt-2 flex list-none flex-col divide-y divide-line p-0">
                    {classQueue.map((item) => (
                      <li
                        key={item.classId}
                        className={cn(
                          rowBase,
                          "-mx-2 flex items-center gap-3 rounded-lg px-2 py-2",
                        )}
                      >
                        <span aria-hidden="true" className={rowIcon}>
                          <GraduationCap size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                            <span className="truncate font-medium text-ink">
                              {item.name}
                            </span>
                            <span className="shrink-0 text-[11px] text-ink-muted">
                              {t("monitoring:queueCounts", {
                                awaiting: item.assignments.awaitingGrade,
                                unreleased: item.assignments.unreleased,
                              })}
                            </span>
                          </div>
                          <div
                            className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100"
                            style={{
                              width: `${(item.size / maxClassQueue) * 100}%`,
                            }}
                            role="img"
                            aria-label={t("monitoring:queueAria", {
                              awaiting: item.assignments.awaitingGrade,
                              unreleased: item.assignments.unreleased,
                            })}
                          >
                            <span
                              style={{
                                flexGrow: item.assignments.awaitingGrade,
                                background: STATE_COLOR.awaitingGrade,
                              }}
                            />
                            <span
                              style={{
                                flexGrow: item.assignments.unreleased,
                                background: STATE_COLOR.unreleased,
                              }}
                            />
                          </div>
                        </div>
                        <Link
                          to={links.classLearning(item.classId)}
                          aria-label={t("monitoring:openClassNamed", {
                            name: item.name,
                          })}
                          className={rowAction}
                        >
                          {t("monitoring:openClass")}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 mt-2 text-xs text-ink-muted">
                    {t("monitoring:noQueue")}
                  </p>
                )}
              </div>
              <p
                className={cn(
                  insetPanel,
                  "m-0 mt-auto px-3.5 py-2.5 text-xs text-ink",
                )}
              >
                {t(
                  audience === "mentor"
                    ? "monitoring:mentorQueueSentence"
                    : "monitoring:hopeQueueSentence",
                  {
                    awaiting: number(value.awaitingGrade),
                    unreleased: number(value.unreleased),
                  },
                )}
              </p>
            </>
          ) : !value.mentorQueue.length ? (
            <WidgetState empty={t("monitoring:noQueue")} />
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
              {value.mentorQueue.map((mentor) => {
                const size = mentor.awaitingGrade + mentor.unreleased;
                return (
                  <li
                    key={mentor.mentorId ?? "unassigned"}
                    className={cn(
                      mentor.mentorId !== null && rowBase,
                      "-mx-2 flex items-center gap-3 rounded-lg px-2 py-2",
                    )}
                  >
                    <span aria-hidden="true" className={rowIcon}>
                      {initials(mentor.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="truncate font-medium text-ink">
                          {mentor.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-ink-muted">
                          {t("monitoring:queueCounts", {
                            awaiting: mentor.awaitingGrade,
                            unreleased: mentor.unreleased,
                          })}
                        </span>
                      </div>
                      <div
                        className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100"
                        style={{ width: `${(size / maxQueue) * 100}%` }}
                        role="img"
                        aria-label={t("monitoring:queueAria", {
                          awaiting: mentor.awaitingGrade,
                          unreleased: mentor.unreleased,
                        })}
                      >
                        <span
                          style={{
                            flexGrow: mentor.awaitingGrade,
                            background: STATE_COLOR.awaitingGrade,
                          }}
                        />
                        <span
                          style={{
                            flexGrow: mentor.unreleased,
                            background: STATE_COLOR.unreleased,
                          }}
                        />
                      </div>
                    </div>
                    {mentor.mentorId !== null && (
                      <Link
                        to={scoped(coordinatorRoutes.classes, {
                          search: mentor.name,
                        })}
                        aria-label={t("monitoring:mentorClassesNamed", {
                          name: mentor.name,
                        })}
                        className={rowAction}
                      >
                        {t("monitoring:viewClasses")}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {audience === "coordinator" && (
            <p className="m-0 mt-auto text-[11px] leading-relaxed text-ink-subtle">
              {t("monitoring:queueLimit")}
            </p>
          )}
        </section>

        <TableCard
          className="bento-rise lg:col-span-12"
          style={rise(4)}
          title={
            <span id={TABLE_ID} className="scroll-mt-28">
              {t("monitoring:classLearningCount", { count: page.totalCount })}
            </span>
          }
          chip={
            stateLabel && (
              <FilterChip
                label={t("monitoring:filterBy", { label: stateLabel })}
                clearLabel={t("monitoring:clearFilterOf", {
                  label: stateLabel,
                })}
                onClear={() => setState(null)}
              />
            )
          }
          tabs={
            <FilterTabs
              value={tab}
              onChange={setTab}
              label={t("monitoring:classTabs")}
              options={(["all", "followUp", "upToDate"] as const).map(
                (key) => ({
                  value: key,
                  label: t(`monitoring:classTab.${key}`),
                }),
              )}
            />
          }
          description={t("monitoring:classLearningHelp")}
          footer={<CardPagination page={page} onChange={changePage} />}
        >
          {/* Mobile stacked list: all four metrics and the Open button remain visible without horizontal chopping. */}
          <div className="md:hidden">
            {!page.items.length ? (
              <p className="m-0 px-4 py-10 text-center text-sm text-ink-muted">
                {t("monitoring:noClassEvidence")}
              </p>
            ) : !rows.length ? (
              <p className="m-0 px-4 py-10 text-center text-sm text-ink-muted">
                {t("monitoring:noRowsOnPage")}
              </p>
            ) : (
              <ul className="m-0 list-none divide-y divide-line p-0">
                {rows.map((item) => {
                  const a = attendanceTotals(item.attendance);
                  const work = assignmentTotal(item.assignments);
                  const done = work - item.assignments.missing;
                  const attRate = whole(percentage(a.attended, a.recorded));
                  const recRate = whole(percentage(a.recorded, a.expected));
                  const subRate = whole(percentage(done, work));
                  return (
                    <li
                      key={item.classId}
                      className="space-y-3 px-4 py-3.5 transition-colors active:bg-slate-50"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={rowIcon}>
                            <GraduationCap size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <AcademicEntityLink
                              to={links.classLearning(item.classId)}
                              className="block truncate text-[13px] font-semibold text-ink hover:text-brand-700 hover:underline"
                            >
                              {item.name}
                            </AcademicEntityLink>
                            <p className="m-0 truncate text-[11px] text-ink-subtle">
                              {item.courseName} · {item.programName}
                            </p>
                          </div>
                        </div>
                        <AcademicEntityLink
                          to={links.classLearning(item.classId)}
                          aria-label={t("monitoring:openClassNamed", {
                            name: item.name,
                          })}
                          className={rowAction}
                        >
                          {t("monitoring:openClass")}
                        </AcademicEntityLink>
                      </div>
                      <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-slate-50/80 px-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <dt className="text-[11px] text-ink-subtle">
                            {t("monitoring:attendance")}
                          </dt>
                          <dd className="m-0 mt-0.5 tabular-nums text-ink">
                            <strong className="font-semibold">
                              {attRate === null ? "—" : `${attRate}%`}
                            </strong>{" "}
                            <span className="text-[11px] text-ink-subtle">
                              {number(a.attended)}/{number(a.recorded)}
                            </span>
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] text-ink-subtle">
                            {t("monitoring:recorded")}
                          </dt>
                          <dd className="m-0 mt-0.5 tabular-nums text-ink">
                            <strong className="font-semibold">
                              {recRate === null ? "—" : `${recRate}%`}
                            </strong>{" "}
                            <span className="text-[11px] text-ink-subtle">
                              {t("monitoring:unknownCount", {
                                count: item.attendance.unrecorded,
                              })}
                            </span>
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] text-ink-subtle">
                            {t("monitoring:submitted")}
                          </dt>
                          <dd className="m-0 mt-0.5 tabular-nums text-ink">
                            <strong className="font-semibold">
                              {subRate === null ? "—" : `${subRate}%`}
                            </strong>{" "}
                            <span className="text-[11px] text-ink-subtle">
                              {number(done)}/{number(work)}
                            </span>
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] text-ink-subtle">
                            {t("monitoring:missing")}
                          </dt>
                          <dd className="m-0 mt-0.5">
                            <CountBadge value={item.assignments.missing} />
                          </dd>
                        </div>
                      </dl>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <table className={cn(tableBase, "hidden min-w-[760px] md:table")}>
            <caption className="sr-only">
              {t("monitoring:classEvidenceCaption")}
            </caption>
            <thead className={theadBase}>
              <tr>
                <th scope="col" className={thBase}>
                  {t("monitoring:class")}
                </th>
                <th scope="col" className={thBase}>
                  {t("monitoring:attendance")}
                </th>
                <th scope="col" className={thBase}>
                  {t("monitoring:recorded")}
                </th>
                <th scope="col" className={thBase}>
                  {t("monitoring:submitted")}
                </th>
                <th scope="col" className={cn(thBase, "text-right")}>
                  {t("monitoring:missing")}
                </th>
                <th scope="col" className={thBase}>
                  <span className="sr-only">{t("monitoring:actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!page.items.length ? (
                <EmptyRow colSpan={6} label={t("monitoring:noClassEvidence")} />
              ) : !rows.length ? (
                <EmptyRow colSpan={6} label={t("monitoring:noRowsOnPage")} />
              ) : (
                rows.map((item) => {
                  const a = attendanceTotals(item.attendance);
                  const work = assignmentTotal(item.assignments);
                  const done = work - item.assignments.missing;
                  return (
                    <tr key={item.classId} className={rowBase}>
                      <td className={tdBase}>
                        <div className="flex items-center gap-2.5">
                          <span className={rowIcon}>
                            <GraduationCap size={15} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <AcademicEntityLink
                              to={links.classLearning(item.classId)}
                              className="text-[13px] font-medium text-ink hover:text-brand-700 hover:underline"
                            >
                              {item.name}
                            </AcademicEntityLink>
                            <p className="m-0 max-w-[320px] truncate text-[11px] text-ink-subtle">
                              {item.courseName} · {item.programName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className={tdBase}>
                        <MeterCell
                          value={percentage(a.attended, a.recorded)}
                          title={`${t("monitoring:attendance")} ${item.name}`}
                          detail={`${number(a.attended)}/${number(a.recorded)}`}
                        />
                      </td>
                      <td className={tdBase}>
                        <MeterCell
                          value={percentage(a.recorded, a.expected)}
                          title={`${t("monitoring:recorded")} ${item.name}`}
                          detail={t("monitoring:unknownCount", {
                            count: item.attendance.unrecorded,
                          })}
                        />
                      </td>
                      <td className={tdBase}>
                        <MeterCell
                          value={percentage(done, work)}
                          title={`${t("monitoring:submitted")} ${item.name}`}
                          detail={`${number(done)}/${number(work)}`}
                        />
                      </td>
                      <td className={cn(tdBase, "text-right")}>
                        <CountBadge value={item.assignments.missing} />
                      </td>
                      <td className={cn(tdBase, "text-right")}>
                        <AcademicEntityLink
                          to={links.classLearning(item.classId)}
                          aria-label={t("monitoring:openClassNamed", {
                            name: item.name,
                          })}
                          className={rowAction}
                        >
                          {t("monitoring:openClass")}
                        </AcademicEntityLink>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableCard>
      </div>

      <div className="grid gap-1 px-1 text-[11px] leading-relaxed text-ink-subtle">
        <p className="m-0">
          <strong className="font-semibold text-ink-muted">
            {from} – {to}
          </strong>
          {t("monitoring:periodLimit")}
        </p>
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden">
            <span>{t("monitoring:eligibility")}</span>
            <ChevronDown
              size={13}
              aria-hidden="true"
              className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <p className="m-0 mt-1 max-w-[90ch]">{value.eligibilityNote}</p>
        </details>
      </div>
    </div>
  );
}
