import { useState } from "react";
import { CalendarX2, CircleHelp, ClipboardX } from "lucide-react";
import {
  ArcGauge,
  CardTitle,
  FilterChip,
  FilterTabs,
  LinkedDonut,
  MiniKpi,
  SpecList,
  TONE,
  bentoCard,
  type DonutPart,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import {
  Percent,
  type InspectSample,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import {
  AMBER,
  BRAND,
  CardPagination,
  EmptyRow,
  GREEN,
  LiveFallback,
  MeterCell,
  SLATE,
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
import type { LiveResource } from "@/features/coordinator/types";
import {
  assignmentTotal,
  attendanceTotals,
  type CoordinatorStudentEvidence,
  type StudentLearningEvidence,
} from "@/features/coordinator/types/monitoring";
import { getLocale, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

type Fact = "absent" | "missing" | "unrecorded";
type Group = "both" | "absentOnly" | "missingOnly" | "neither";
type RowFilter = { kind: "fact"; key: Fact } | { kind: "group"; key: Group };
type StudentTab = "all" | "followUp" | "rest";

const FACT_TEST: Record<Fact, (item: StudentLearningEvidence) => boolean> = {
  absent: (item) => item.attendance.absent > 0,
  missing: (item) => item.assignments.missing > 0,
  unrecorded: (item) => item.attendance.unrecorded > 0,
};

/** Recorded facts only (absences and work not handed in), never a risk label. */
function groupOf(item: StudentLearningEvidence): Group {
  const absent = item.attendance.absent > 0;
  const missing = item.assignments.missing > 0;
  if (absent && missing) return "both";
  if (absent) return "absentOnly";
  if (missing) return "missingOnly";
  return "neither";
}

const TABLE_ID = "monitoring-student-evidence";

/** Bring the filtered table into view so the click visibly lands on its rows. */
const showTable = () =>
  document
    .getElementById(TABLE_ID)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

const GROUP_COLOR: Record<Group, string> = {
  both: AMBER,
  absentOnly: BRAND,
  missingOnly: "rgba(13, 121, 199, 0.45)",
  neither: SLATE,
};

/**
 * Evidence to support students: what was recorded for each student in each class (attendance, absences, work due),
 * a factual grouping of the rows on this page and the evidence panel. Nothing here scores risk.
 */
export function LiveStudentEvidence({
  resource,
  inspect,
  audience = "coordinator",
}: {
  resource: LiveResource<CoordinatorStudentEvidence>;
  inspect: InspectSample;
  audience?: MonitoringAudience;
}) {
  const links = AUDIENCE_LINKS[audience];
  const { t } = useTranslation();
  const changePage = usePaging();
  const [filter, setFilter] = useState<RowFilter | null>(null);
  const [tab, setTab] = useState<StudentTab>("all");
  const value = resource.data;
  if (resource.loading || resource.error || !value)
    return <LiveFallback loading={resource.loading} retry={resource.retry} />;

  const locale = getLocale();
  const from = dateLabel(value.fromDate, true, locale);
  const to = dateLabel(value.toDate, true, locale);
  const page = value.students;
  const onPage = page.items.reduce(
    (sum, item) => {
      const a = attendanceTotals(item.attendance);
      const due = assignmentTotal(item.assignments);
      return {
        absent: sum.absent + item.attendance.absent,
        unrecorded: sum.unrecorded + item.attendance.unrecorded,
        missing: sum.missing + item.assignments.missing,
        attended: sum.attended + a.attended,
        recorded: sum.recorded + a.recorded,
        due: sum.due + due,
      };
    },
    { absent: 0, unrecorded: 0, missing: 0, attended: 0, recorded: 0, due: 0 },
  );
  const students = new Set(page.items.map((item) => item.studentId)).size;
  const attendanceRate = percentage(onPage.attended, onPage.recorded);
  const submissionRate = percentage(onPage.due - onPage.missing, onPage.due);
  const groups = page.items.reduce<Record<Group, number>>(
    (sum, item) => ({ ...sum, [groupOf(item)]: sum[groupOf(item)] + 1 }),
    { both: 0, absentOnly: 0, missingOnly: 0, neither: 0 },
  );
  const followUp = (item: StudentLearningEvidence) =>
    item.attendance.absent > 0 || item.assignments.missing > 0;
  const rows = page.items.filter((item) => {
    if (filter?.kind === "fact" && !FACT_TEST[filter.key](item)) return false;
    if (filter?.kind === "group" && groupOf(item) !== filter.key) return false;
    if (tab === "followUp") return followUp(item);
    if (tab === "rest") return !followUp(item);
    return true;
  });
  const top = page.items.filter(followUp).slice(0, 3);
  const filterLabel = filter
    ? t(
        filter.kind === "fact"
          ? `monitoring:fact.${filter.key}`
          : `monitoring:group.${filter.key}`,
      )
    : null;
  const pickFact = (key: Fact) => {
    const on = filter?.kind === "fact" && filter.key === key;
    setFilter(on ? null : { kind: "fact", key });
    if (!on) showTable();
  };
  const attendanceCaption =
    attendanceRate === null
      ? t("monitoring:notEnough")
      : t("monitoring:attendedShort", {
          attended: number(onPage.attended),
          recorded: number(onPage.recorded),
        });

  const open = (item: StudentLearningEvidence, element: HTMLElement) => {
    const due = assignmentTotal(item.assignments);
    inspect(
      {
        title: `${item.name} · ${item.className}`,
        description: { key: "monitoring:recordedEvidence" },
        facts: [
          {
            label: { key: "monitoring:attendanceFacts" },
            value: `${item.attendance.present} / ${item.attendance.late} / ${item.attendance.absent} / ${item.attendance.excused}`,
          },
          {
            label: { key: "monitoring:unrecordedFacts" },
            value: item.attendance.unrecorded,
          },
          {
            label: { key: "monitoring:assignmentFacts" },
            value: `${number(due)} / ${item.assignments.missing}`,
          },
          {
            label: { key: "monitoring:gradingFacts" },
            value: `${item.assignments.awaitingGrade} / ${item.assignments.unreleased} / ${item.assignments.returned}`,
          },
        ],
        note: value.eligibilityNote,
      },
      element,
    );
  };

  return (
    <div
      className="grid min-w-0 items-stretch gap-4 lg:grid-cols-12"
      aria-label={t("monitoring:supportEvidence")}
    >
      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col justify-between gap-4 p-5 lg:col-span-5",
        )}
        style={rise(0)}
      >
        <CardTitle
          title={t("monitoring:pageEvidence")}
          description={t("monitoring:pageScope")}
          aside={<UpdatedAt iso={value.asOfUtc} />}
        />
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["absent", CalendarX2, onPage.absent],
              ["missing", ClipboardX, onPage.missing],
              ["unrecorded", CircleHelp, onPage.unrecorded],
            ] as const
          ).map(([key, icon, count]) => (
            <MiniKpi
              key={key}
              icon={icon}
              iconColor={
                count > 0 && key !== "unrecorded"
                  ? TONE.Warning.fill
                  : "#94a3b8"
              }
              value={number(count)}
              label={t(`monitoring:fact.${key}`)}
              active={filter?.kind === "fact" && filter.key === key}
              title={t("monitoring:filterStudentsHint")}
              onClick={() => pickFact(key)}
            />
          ))}
        </div>
        <ArcGauge
          value={whole(attendanceRate)}
          caption={attendanceCaption}
          label={`${t("monitoring:attendanceRate")}: ${attendanceRate === null ? attendanceCaption : t("monitoring:attendedSummary", { attended: number(onPage.attended), recorded: number(onPage.recorded) })}`}
        />
        <SpecList
          items={[
            {
              label: t("monitoring:studentClassRows"),
              value: number(page.totalCount),
            },
            {
              label: t("monitoring:studentsOnPage"),
              value: number(students),
            },
            {
              label: t("monitoring:submittedWork"),
              value: (
                <>
                  <Percent value={submissionRate} /> (
                  {number(onPage.due - onPage.missing)}/{number(onPage.due)})
                </>
              ),
            },
            {
              label: t("monitoring:period"),
              value: `${from} – ${to}`,
            },
          ]}
        />
        <p className="m-0 text-[11px] leading-snug text-ink-subtle">
          {t("monitoring:unknownNotAbsence")}
        </p>
      </section>

      <section
        className={cn(
          bentoCard,
          "bento-rise flex flex-col gap-4 p-5 lg:col-span-7",
        )}
        style={rise(1)}
      >
        <CardTitle
          title={t("monitoring:evidenceGroups")}
          description={t("monitoring:evidenceGroupsHelp")}
          aside={
            filter?.kind === "group" &&
            filterLabel && (
              <FilterChip
                label={t("monitoring:clear")}
                clearLabel={t("monitoring:clearFilterOf", {
                  label: filterLabel,
                })}
                onClear={() => setFilter(null)}
              />
            )
          }
        />
        <LinkedDonut
          parts={(
            ["both", "absentOnly", "missingOnly", "neither"] as const
          ).map<DonutPart>((key) => ({
            key,
            label: t(`monitoring:group.${key}`),
            value: groups[key],
            color: GROUP_COLOR[key],
          }))}
          selected={filter?.kind === "group" ? filter.key : null}
          onSelect={(key) =>
            setFilter(key ? { kind: "group", key: key as Group } : null)
          }
          centerLabel={t("monitoring:rowsOnPage")}
          emptyLabel={t("monitoring:noRowsShort")}
          legendLabel={t("monitoring:evidenceGroups")}
          formatNumber={number}
        />
        <div className="mt-auto border-t border-line pt-4">
          <h3 className="m-0 text-xs font-semibold text-ink">
            {t("monitoring:topOfPage")}
          </h3>
          <p className="m-0 mb-2 text-[11px] text-ink-muted">
            {t("monitoring:sortNote")}
          </p>
          {!top.length ? (
            <p className="m-0 text-xs text-ink-muted">
              {t("monitoring:noAbsenceOrMissing")}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {top.map((item) => (
                <li
                  key={`${item.studentId}-${item.classId}`}
                  className={cn(
                    rowBase,
                    "-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5",
                  )}
                >
                  <span aria-hidden="true" className={rowIcon}>
                    {initials(item.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-xs font-medium text-ink">
                      {item.name}
                      <span className="font-normal text-ink-subtle">
                        {" · "}
                        {item.className}
                      </span>
                    </p>
                    <p className="m-0 text-[11px] text-ink-muted">
                      {t("monitoring:absentCount", {
                        count: item.attendance.absent,
                      })}
                      {" · "}
                      {t("monitoring:missingCount", {
                        count: item.assignments.missing,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={rowAction}
                    onClick={(event) => open(item, event.currentTarget)}
                  >
                    {t("monitoring:inspect")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <TableCard
        className="bento-rise lg:col-span-12"
        style={rise(2)}
        title={
          <span id={TABLE_ID} className="scroll-mt-28">
            {t("monitoring:studentLearningCount", { count: page.totalCount })}
          </span>
        }
        chip={
          filterLabel && (
            <FilterChip
              label={t("monitoring:filterBy", { label: filterLabel })}
              clearLabel={t("monitoring:clearFilterOf", { label: filterLabel })}
              onClear={() => setFilter(null)}
            />
          )
        }
        tabs={
          <FilterTabs
            value={tab}
            onChange={setTab}
            label={t("monitoring:studentTabs")}
            options={(["all", "followUp", "rest"] as const).map((key) => ({
              value: key,
              label: t(`monitoring:studentTab.${key}`),
            }))}
          />
        }
        description={t("monitoring:studentEvidencePeriod", { from, to })}
        footer={
          <>
            <CardPagination page={page} onChange={changePage} />
            <p className="m-0 border-t border-line px-4 py-3 text-[11px] leading-relaxed text-ink-subtle">
              {t("monitoring:studentLimit")}
            </p>
          </>
        }
      >
        <table className={cn(tableBase, "min-w-[760px]")}>
          <caption className="sr-only">
            {t("monitoring:notRiskCaption")}
          </caption>
          <thead className={theadBase}>
            <tr>
              <th scope="col" className={thBase}>
                {t("monitoring:studentClass")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:attendance")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:absentUnknown")}
              </th>
              <th scope="col" className={thBase}>
                {t("monitoring:dueWork")}
              </th>
              <th scope="col" className={cn(thBase, "text-right")}>
                {t("monitoring:evidence")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!page.items.length ? (
              <EmptyRow colSpan={5} label={t("monitoring:noStudentEvidence")} />
            ) : !rows.length ? (
              <EmptyRow colSpan={5} label={t("monitoring:noRowsOnPage")} />
            ) : (
              rows.map((item) => {
                const a = attendanceTotals(item.attendance);
                const due = assignmentTotal(item.assignments);
                const submitted = due - item.assignments.missing;
                return (
                  <tr
                    key={`${item.studentId}-${item.classId}`}
                    className={rowBase}
                  >
                    <td className={tdBase}>
                      <div className="flex items-center gap-2.5">
                        <span aria-hidden="true" className={rowIcon}>
                          {initials(item.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 text-[13px] font-medium text-ink">
                            {item.name}
                          </p>
                          <AcademicEntityLink
                            to={links.classStudents(item.classId)}
                            className="text-[11px] font-medium text-brand-700 hover:text-brand-900 hover:underline"
                          >
                            {t("monitoring:rosterNamed", {
                              name: item.className,
                            })}
                          </AcademicEntityLink>
                          <p className="m-0 max-w-[260px] truncate text-[11px] text-ink-subtle">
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
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={
                            item.attendance.absent
                              ? {
                                  background: TONE.Warning.bg,
                                  color: TONE.Warning.fg,
                                }
                              : { background: TONE.Off.bg, color: TONE.Off.fg }
                          }
                        >
                          {t("monitoring:absentCount", {
                            count: item.attendance.absent,
                          })}
                        </span>
                        <span
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            background: TONE.Off.bg,
                            color: TONE.Off.fg,
                          }}
                        >
                          {t("monitoring:unknownCount", {
                            count: item.attendance.unrecorded,
                          })}
                        </span>
                      </div>
                    </td>
                    <td className={tdBase}>
                      <MeterCell
                        value={percentage(submitted, due)}
                        color={GREEN}
                        title={`${t("monitoring:submitted")} ${item.name}`}
                        detail={
                          <>
                            {number(submitted)}/{number(due)}{" "}
                            {t("monitoring:submitted").toLowerCase()}
                            {item.assignments.missing > 0 && (
                              <span
                                className="font-semibold"
                                style={{ color: TONE.Warning.fg }}
                              >
                                {" · "}
                                {t("monitoring:missingCount", {
                                  count: item.assignments.missing,
                                })}
                              </span>
                            )}
                          </>
                        }
                      />
                    </td>
                    <td className={cn(tdBase, "text-right")}>
                      <button
                        type="button"
                        className={rowAction}
                        onClick={(event) => open(item, event.currentTarget)}
                      >
                        {t("monitoring:inspect")}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </TableCard>
    </div>
  );
}
