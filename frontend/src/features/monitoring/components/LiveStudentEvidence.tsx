import type { InspectMonitoring } from "./MonitoringEvidenceDrawer";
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
import { MonitoringEntityLink as AcademicEntityLink } from "../context";
import { monitoringRoutes as coordinatorRoutes } from "../context";
import { WidgetState, Percent } from "./MonitoringStates";
import type { LiveResource } from "../types";
import { percentage, dateRangeLabels } from "@/features/monitoring/format";
import {
  attendanceTotals,
  assignmentTotal,
  type CoordinatorStudentEvidence,
} from "@/features/monitoring/types";
import {
  Avatar,
  KpiTile,
  Panel,
  Pill,
  ProgressBar,
  tableClass,
} from "@/features/monitoring/components/MonitoringUi";
export function LiveStudentEvidence({
  resource,
  inspect,
}: {
  resource: LiveResource<CoordinatorStudentEvidence>;
  inspect: InspectMonitoring;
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
  const summary = value.summary;
  return (
    <div className="space-y-5" aria-label={t("monitoring:supportEvidence")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={UsersRound}
          label={t("monitoring:uniqueStudentsScope")}
          value={
            summary
              ? formatNumber(summary.uniqueStudents)
              : t("monitoring:notEnough")
          }
          caption={t("monitoring:studentPairs", { count: page.totalCount })}
        />
        <KpiTile
          icon={CalendarX2}
          label={t("monitoring:recordedAbsences")}
          value={
            summary
              ? formatNumber(summary.recordedAbsences)
              : t("monitoring:notEnough")
          }
          caption={t("monitoring:wholeScope")}
          tone="danger"
        />
        <KpiTile
          icon={ClipboardX}
          label={t("monitoring:missingWork")}
          value={
            summary
              ? formatNumber(summary.missingAssignments)
              : t("monitoring:notEnough")
          }
          caption={t("monitoring:wholeScope")}
          tone="warning"
        />
        <KpiTile
          icon={CircleHelp}
          label={t("monitoring:unknownAttendance")}
          value={
            summary
              ? formatNumber(summary.unrecordedAttendance)
              : t("monitoring:notEnough")
          }
          caption={t("monitoring:unknownNotAbsence")}
          tone="neutral"
        />
      </div>

      <Panel
        icon={UsersRound}
        title={t("monitoring:studentLearning")}
        description={t("monitoring:studentEvidencePeriod", {
          ...dateRangeLabels(value.fromDate, value.toDate, getLocale()),
        })}
      >
        {summary && summary.studentsWithoutEvidence > 0 && (
          <p className="mb-4 rounded-lg bg-slate-50 p-3 text-xs text-ink-muted">
            {t("monitoring:noEvidenceStudents", {
              count: summary.studentsWithoutEvidence,
            })}
          </p>
        )}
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
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 hover:underline"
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
                            <p className="max-w-[240px] truncate text-xs text-ink-subtle">
                              {item.courseName} · {item.programName}
                            </p>
                            {item.hasEvidence === false && (
                              <p className="mt-1 text-xs text-ink-muted">
                                {t("monitoring:noEvidenceRow")}
                              </p>
                            )}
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
                            <span className="text-xs text-ink-subtle">
                              {a.recorded > 0
                                ? `${formatNumber(a.attended)}/${formatNumber(a.recorded)}`
                                : ""}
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
                          {item.attendance.absent > 0 && (
                            <Pill tone="danger">
                              {t("monitoring:absentCount", {
                                count: item.attendance.absent,
                              })}
                            </Pill>
                          )}
                          {item.attendance.unrecorded > 0 && (
                            <Pill>
                              {t("monitoring:unknownCount", {
                                count: item.attendance.unrecorded,
                              })}
                            </Pill>
                          )}
                          {(item.attendance.needsReviewRecords ?? 0) > 0 && (
                            <Pill tone="warning">
                              {t(
                                "academic:attendanceConfirmation.reviewCount",
                                {
                                  count:
                                    item.attendance.needsReviewRecords ?? 0,
                                },
                              )}
                            </Pill>
                          )}
                          {item.attendance.absent === 0 &&
                            item.attendance.unrecorded === 0 && (
                              <span className="text-ink-subtle">—</span>
                            )}
                        </div>
                      </td>
                      <td className="pr-4">
                        <div className="min-w-[110px]">
                          <div className="flex items-baseline justify-between gap-2">
                            <strong className="text-brand-950">
                              {due > 0
                                ? `${formatNumber(submitted)}/${formatNumber(due)}`
                                : t("monitoring:noDueWork")}
                            </strong>
                            <span className="text-xs text-ink-subtle">
                              {due > 0 ? t("monitoring:submitted") : ""}
                            </span>
                          </div>
                          <ProgressBar
                            value={percentage(submitted, due)}
                            tone="success"
                            className="mt-1.5 !h-1.5"
                          />
                          {(item.lowResults ?? 0) >= 2 && (
                            <p className="mt-1 text-xs font-semibold text-rose-700">
                              {t("monitoring:dashboard.lowReason", {
                                count: item.lowResults,
                              })}
                            </p>
                          )}
                          {item.assignments.missing > 0 && (
                            <p className="mt-1 text-xs font-semibold text-[#c2481c]">
                              {t("monitoring:missingCount", {
                                count: item.assignments.missing,
                              })}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="text-right">
                        <button
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                          onClick={(event) =>
                            inspect(
                              {
                                classId: item.classId,
                                studentId: item.studentId,
                                name: item.name,
                                className: item.className,
                              },
                              event.currentTarget,
                            )
                          }
                        >
                          {t("monitoring:inspect")}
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
        <p className="mt-3 text-xs leading-relaxed text-ink-subtle">
          {t("monitoring:studentLimit")}
        </p>
      </Panel>
    </div>
  );
}
