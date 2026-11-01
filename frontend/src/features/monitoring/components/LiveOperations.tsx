import { useSearchParams } from "react-router-dom";
import { Layers, Users, UserCheck, Table2 } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { formatDate } from "@/shared/utils/date";
import Pagination from "@/components/common/Pagination";
import { MonitoringEntityLink, monitoringRoutes } from "../context";
import type { CoordinatorOperations, LiveResource } from "../types";
import { percentage } from "../format";
import { KpiTile, Panel, ProgressBar, tableClass } from "./MonitoringUi";
import { WidgetState } from "./MonitoringStates";

export function LiveOperations({
  resource,
}: {
  resource: LiveResource<CoordinatorOperations>;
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
  const page = value.classes;
  const changePage = (number: number, size = page.pageSize) => {
    const next = new URLSearchParams(params);
    next.set("page", String(number));
    next.set("pageSize", String(size));
    setParams(next, { replace: true });
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile
          icon={Layers}
          label={t("monitoring:operationalClasses")}
          value={formatNumber(value.operationalClasses)}
          caption={t("monitoring:operationalClassSummary", {
            inProgress: formatNumber(value.inProgressClasses),
            upcoming: formatNumber(value.upcomingClasses),
            pastEnd: formatNumber(value.pastEndClasses ?? 0),
          })}
        />
        <KpiTile
          icon={UserCheck}
          label={t("monitoring:setupReviewCount")}
          value={formatNumber(
            value.operationalClasses - value.teachingSetupCompleteCount,
          )}
          caption={t("monitoring:setupReviewCountHelp", {
            complete: value.teachingSetupCompleteCount,
            total: value.operationalClasses,
          })}
          tone={
            value.operationalClasses > value.teachingSetupCompleteCount
              ? "warning"
              : "neutral"
          }
          action={
            <button
              className="text-xs font-semibold text-brand-700 underline"
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("problem", "MissingSetup");
                next.delete("page");
                setParams(next, { replace: true });
              }}
            >
              {t("monitoring:reviewSetup")}
            </button>
          }
        />
        <KpiTile
          icon={Users}
          label={t("monitoring:enrollmentSeats")}
          value={
            value.capacity > 0
              ? `${formatNumber(value.enrollmentSeats)}/${formatNumber(value.capacity)}`
              : t("monitoring:noCapacityInResult")
          }
          caption={t("monitoring:enrollmentBreakdown", {
            inProgress: formatNumber(value.inProgressSeats),
            upcoming: formatNumber(value.upcomingSeats),
            unique: formatNumber(value.uniqueStudents),
          })}
          progress={percentage(value.enrollmentSeats, value.capacity)}
        />
      </div>
      <Panel
        icon={Table2}
        title={t("monitoring:operationsTable")}
        description={t("monitoring:operationsTableHelp")}
      >
        {!page.items.length ? (
          <WidgetState empty={t("monitoring:noOperationalClasses")} />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className={`${tableClass} min-w-[880px]`}>
              <caption className="sr-only">
                {t("monitoring:operationsTable")}
              </caption>
              <thead className="sticky top-0 z-10 bg-white shadow-sm">
                <tr>
                  {(
                    [
                      "class",
                      "statusAndPeriod",
                      "seats",
                      "currentMentor",
                      "nonCancelledSessions",
                      "exceptions",
                    ] as const
                  ).map((key) => (
                    <th key={key} className="px-3 py-3">
                      {t(`monitoring:${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => {
                  const missing = [
                    item.missingMentor &&
                      t("monitoring:problems.MissingMentor"),
                    item.missingPeriod &&
                      t(
                        item.periodIssue === "ProgramMissing"
                          ? "monitoring:periodIssues.ProgramMissing"
                          : "monitoring:problems.MissingPeriod",
                      ),
                    item.missingSessions && t("monitoring:problems.NoSessions"),
                    item.statusNeedsReview &&
                      t("monitoring:statusReviewReason"),
                  ].filter(Boolean);
                  return (
                    <tr key={item.classId}>
                      <td className="max-w-72 px-3">
                        <MonitoringEntityLink
                          to={monitoringRoutes.class(item.classId)}
                          className="font-semibold text-brand-800 hover:underline"
                        >
                          {item.name}
                        </MonitoringEntityLink>
                        <p className="mt-1 text-xs text-ink-muted">
                          {item.courseName} · {item.programName}
                        </p>
                      </td>
                      <td className="px-3">
                        <span className="font-medium">
                          {t(
                            `monitoring:deliveryState.${item.deliveryState ?? (item.status === "InProgress" ? "Started" : "NotStarted")}`,
                          )}
                        </span>
                        {item.statusNeedsReview && (
                          <p className="mt-1 text-xs text-amber-800">
                            {t("monitoring:storedStatusLabel")}{" "}
                            {t(
                              item.status === "InProgress"
                                ? "monitoring:classStatus.InProgress"
                                : "monitoring:classStatus.Upcoming",
                            )}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-ink-muted">
                          {item.startDate && item.endDate
                            ? `${formatDate(item.startDate)} – ${formatDate(item.endDate)}`
                            : t("monitoring:problems.MissingPeriod")}
                        </p>
                      </td>
                      <td className="px-3 tabular-nums">
                        {formatNumber(item.enrollmentSeats)}/
                        {formatNumber(item.capacity)}
                        <ProgressBar
                          value={percentage(
                            item.enrollmentSeats,
                            item.capacity,
                          )}
                          className="mt-1.5 !h-1.5"
                          label={t("monitoring:seats")}
                        />
                      </td>
                      <td className="max-w-48 px-3">
                        {item.mentorName ?? (
                          <span className="text-amber-800">
                            {t("monitoring:problems.MissingMentor")}
                          </span>
                        )}
                      </td>
                      <td className="px-3 tabular-nums">
                        {formatNumber(item.nonCancelledSessions)}
                      </td>
                      <td className="max-w-60 px-3">
                        {missing.length ? (
                          <>
                            <p className="text-xs leading-relaxed text-amber-800">
                              {missing.join(" · ")}
                            </p>
                            <MonitoringEntityLink
                              to={
                                item.periodIssue === "ProgramMissing"
                                  ? monitoringRoutes.program(item.programId)
                                  : item.statusNeedsReview &&
                                      !item.missingPeriod &&
                                      !item.missingMentor &&
                                      !item.missingSessions
                                    ? monitoringRoutes.class(item.classId)
                                    : monitoringRoutes.classSetup(item.classId)
                              }
                              className="mt-1 inline-block text-xs font-semibold text-brand-700 hover:underline"
                            >
                              {t(
                                item.periodIssue === "ProgramMissing"
                                  ? "monitoring:reviewProgram"
                                  : "monitoring:reviewSetup",
                              )}
                            </MonitoringEntityLink>
                          </>
                        ) : (
                          <span className="text-ink-subtle">—</span>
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
        <details className="mt-3 text-xs leading-relaxed text-ink-muted">
          <summary className="cursor-pointer font-semibold">
            {t("monitoring:setupDefinition")}
          </summary>
          <p className="mt-2">
            {t("monitoring:capacitySetupHelp")}{" "}
            {t("monitoring:teachingSetupHelp")}{" "}
            {t("monitoring:setupNotReadiness")}
          </p>
        </details>
      </Panel>
    </div>
  );
}
