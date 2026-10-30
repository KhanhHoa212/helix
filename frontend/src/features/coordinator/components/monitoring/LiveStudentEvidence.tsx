import { formatNumber } from "@/shared/i18n/formatting";
import { useTranslation, getLocale } from "@/shared/i18n";

import { useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarX2,
  CircleHelp,
  ClipboardX,
  UsersRound,
} from "lucide-react";
import Pagination from "@/components/common/Pagination";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  WidgetState,
  Percent,
  type InspectSample,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import type { LiveResource } from "@/features/coordinator/types";
import {
  percentage,
  dateLabel,
} from "@/features/coordinator/dashboard-preview/sampleData";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorStudentEvidence,
} from "@/features/coordinator/types/monitoring";
import {
  Avatar,
  KpiTile,
  Panel,
  Pill,
  ProgressBar,
  tableClass,
} from "@/features/coordinator/components/monitoring/MonitoringUi";
export function LiveStudentEvidence({
  resource,
  inspect,
  demo = false,
}: {
  resource: LiveResource<CoordinatorStudentEvidence>;
  inspect: InspectSample;
  demo?: boolean;
}) {
  const { t } = useTranslation();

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
  const page = value.students;
  const changePage = (number: number, size = page.pageSize) => {
    const next = new URLSearchParams(params);
    next.set("page", String(number));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
  const onPage = page.items.reduce(
    (sum, item) => ({
      absent: sum.absent + item.attendance.absent,
      unknown: sum.unknown + item.attendance.unrecorded,
      missing: sum.missing + item.assignments.missing,
    }),
    { absent: 0, unknown: 0, missing: 0 },
  );
  const students = new Set(page.items.map((item) => item.studentId)).size;
  return (
    <div className="space-y-5" aria-label={t("monitoring:supportEvidence")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={UsersRound}
          label={t("monitoring:studentClassRows")}
          value={page.totalCount}
          caption={t("monitoring:pageStudents", { count: students })}
        />
        <KpiTile
          icon={CalendarX2}
          label={t("monitoring:recordedAbsences")}
          value={onPage.absent}
          caption={t("monitoring:pageScope")}
          tone="danger"
        />
        <KpiTile
          icon={ClipboardX}
          label={t("monitoring:missingWork")}
          value={onPage.missing}
          caption={t("monitoring:duePage")}
          tone="warning"
        />
        <KpiTile
          icon={CircleHelp}
          label={t("monitoring:unknownAttendance")}
          value={onPage.unknown}
          caption={t("monitoring:unknownNotAbsence")}
          tone="neutral"
        />
      </div>

      <Panel
        icon={UsersRound}
        demo={demo}
        title={t("monitoring:studentLearning")}
        description={t("monitoring:studentEvidencePeriod", {
          from: dateLabel(value.fromDate, true, getLocale()),
          to: dateLabel(value.toDate, true, getLocale()),
        })}
      >
        {!page.items.length ? (
          <WidgetState empty={t("monitoring:noStudentEvidence")} />
        ) : (
          <div className="max-w-full overflow-x-auto">
            <table className={`${tableClass} min-w-[600px]`}>
              <caption className="sr-only">
                {t("monitoring:notRiskCaption")}
              </caption>
              <thead>
                <tr>
                  <th>{t("monitoring:studentClass")}</th>
                  <th>{t("monitoring:attendance")}</th>
                  <th>{t("monitoring:absentUnknown")}</th>
                  <th>{t("monitoring:dueWork")}</th>
                  <th className="text-right">{t("monitoring:evidence")}</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => {
                  const a = attendanceTotals(item.attendance);
                  const due = assignmentTotal(item.assignments);
                  const submitted = due - item.assignments.missing;
                  return (
                    <tr key={`${item.studentId}-${item.classId}`}>
                      <td className="pr-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={item.name} />
                          <div className="min-w-0">
                            <strong className="block text-sm text-brand-950">
                              {item.name}
                            </strong>
                            <AcademicEntityLink
                              to={coordinatorRoutes.classStudents(item.classId)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:text-brand-900 hover:underline"
                            >
                              <span>
                                {t("monitoring:rosterNamed", {
                                  name: item.className,
                                })}
                              </span>
                              <ArrowRight
                                size={11}
                                className="text-ink-muted"
                              />
                            </AcademicEntityLink>
                            <p className="max-w-[240px] truncate text-[11px] text-ink-subtle">
                              {item.courseName} · {item.programName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="pr-4">
                        <div className="min-w-[110px]">
                          <div className="flex items-baseline justify-between gap-2">
                            <strong className="text-brand-950">
                              <Percent
                                value={percentage(a.attended, a.recorded)}
                              />
                            </strong>
                            <span className="text-[11px] text-ink-subtle">
                              {formatNumber(a.attended)}/
                              {formatNumber(a.recorded)}
                            </span>
                          </div>
                          <ProgressBar
                            value={percentage(a.attended, a.recorded)}
                            className="mt-1.5 !h-1.5"
                          />
                        </div>
                      </td>
                      <td className="pr-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Pill
                            tone={item.attendance.absent ? "danger" : "neutral"}
                          >
                            {t("monitoring:absentCount", {
                              count: item.attendance.absent,
                            })}
                          </Pill>
                          <Pill>
                            {t("monitoring:unknownCount", {
                              count: item.attendance.unrecorded,
                            })}
                          </Pill>
                        </div>
                      </td>
                      <td className="pr-4">
                        <div className="min-w-[110px]">
                          <div className="flex items-baseline justify-between gap-2">
                            <strong className="text-brand-950">
                              {formatNumber(submitted)}/{formatNumber(due)}
                            </strong>
                            <span className="text-[11px] text-ink-subtle">
                              {t("monitoring:submitted")}
                            </span>
                          </div>
                          <ProgressBar
                            value={percentage(submitted, due)}
                            tone="success"
                            className="mt-1.5 !h-1.5"
                          />
                          {item.assignments.missing > 0 && (
                            <p className="mt-1 text-[11px] font-semibold text-[#c2481c]">
                              {t("monitoring:missingCount", {
                                count: item.assignments.missing,
                              })}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="text-right">
                        <button
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:border-brand-600/40 hover:bg-brand-50 focus-visible:outline-brand-600"
                          onClick={(event) =>
                            inspect(
                              {
                                live: !demo,
                                demo,
                                title: `${item.name} · ${item.className}`,
                                description: demo
                                  ? {
                                      key: "monitoring:demoEvidence",
                                    }
                                  : {
                                      key: "monitoring:recordedEvidence",
                                    },
                                facts: [
                                  {
                                    label: {
                                      key: "monitoring:attendanceFacts",
                                    },
                                    value: `${item.attendance.present} / ${item.attendance.late} / ${item.attendance.absent} / ${item.attendance.excused}`,
                                  },
                                  {
                                    label: {
                                      key: "monitoring:unrecordedFacts",
                                    },
                                    value: item.attendance.unrecorded,
                                  },
                                  {
                                    label: {
                                      key: "monitoring:assignmentFacts",
                                    },
                                    value: `${formatNumber(due)} / ${item.assignments.missing}`,
                                  },
                                  {
                                    label: {
                                      key: "monitoring:gradingFacts",
                                    },
                                    value: `${item.assignments.awaitingGrade} / ${item.assignments.unreleased} / ${item.assignments.returned}`,
                                  },
                                ],
                                note: demo
                                  ? {
                                      key: "monitoring:demoStudentsEligibility",
                                    }
                                  : value.eligibilityNote,
                              },
                              event.currentTarget,
                            )
                          }
                        >
                          <span>{t("monitoring:inspect")}</span>
                          <ArrowRight size={12} />
                        </button>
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
        <p className="mt-3 text-[11px] leading-relaxed text-ink-subtle">
          {t("monitoring:studentLimit")}
        </p>
      </Panel>
    </div>
  );
}
