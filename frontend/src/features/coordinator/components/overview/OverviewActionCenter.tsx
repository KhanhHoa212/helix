import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Filter,
  Users,
} from "lucide-react";
import { Tabs } from "@/components/ui";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  setupCounts,
  setupSummary,
} from "@/features/coordinator/components/overview/actionCenterModel";
import { setupFilters } from "@/features/coordinator/types/dashboard";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { cn } from "@/shared/utils/cn";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import type {
  CoordinatorOverview,
  ClassSetupIssueFilter,
} from "@/features/coordinator/types/dashboard";
import type { ImportBatchSummary } from "@/features/student-imports/types";

const filterLabels = {
  All: "filterAll",
  Mentor: "filterMentor",
  Period: "filterPeriod",
  Schedule: "filterSchedule",
} as const;

const linkStyle =
  "inline-flex min-h-8 min-w-[156px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition-all hover:border-sky-300 hover:bg-sky-50 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

function getIssueIcon(section: string, deliveryStarted: boolean) {
  if (deliveryStarted) {
    return <AlertCircle size={17} aria-hidden="true" />;
  }
  switch (section) {
    case "mentor":
      return <Users size={17} aria-hidden="true" />;
    case "schedule":
      return <Clock size={17} aria-hidden="true" />;
    case "period":
    default:
      return <Calendar size={17} aria-hidden="true" />;
  }
}

function getIssueIconStyle(_section: string, deliveryStarted: boolean) {
  if (deliveryStarted) {
    return "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80";
  }
  return "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200/80";
}

function QueueSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("overview:loadingActions")}
      className="divide-y divide-slate-100"
    >
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          className="flex items-center gap-3.5 py-4 motion-safe:animate-pulse"
        >
          <div className="h-8 w-8 shrink-0 rounded-lg bg-slate-200/80" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-44 rounded bg-slate-200/80" />
            <div className="h-3 w-60 rounded bg-slate-200/60" />
          </div>
          <div className="h-8 w-[156px] rounded-lg bg-slate-200/80" />
        </div>
      ))}
    </div>
  );
}

function QueueError({
  message,
  retry,
  stale,
}: {
  message: string;
  retry?: () => void;
  stale: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="my-3 flex items-start justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900"
    >
      <div>
        <p className="font-semibold text-xs">
          {stale
            ? t("overview:actionsUpdateFailed")
            : t("overview:actionsLoadFailed")}
        </p>
        <p className="mt-0.5 text-xs text-amber-800">
          {message} {stale && t("overview:staleResults")}
        </p>
      </div>
      <button
        type="button"
        onClick={retry}
        className="shrink-0 text-xs font-semibold text-brand-800 hover:underline focus-visible:outline-brand-600"
      >
        {t("overview:retry")}
      </button>
    </div>
  );
}

interface OverviewActionCenterProps {
  overview: CoordinatorOverview | null | undefined;
  overviewLoading?: boolean;
  overviewRefreshing?: boolean;
  overviewError?: string;
  onRetryOverview?: () => void;
  issueFilter: ClassSetupIssueFilter;
  onIssueFilter: (filter: ClassSetupIssueFilter) => void;
  intakeBatches?: ImportBatchSummary[];
  intakeTotal?: number;
  intakeLoading?: boolean;
  intakeRefreshing?: boolean;
  intakeError?: string;
  onRetryIntake?: () => void;
}

export function OverviewActionCenter({
  overview,
  overviewLoading = false,
  overviewRefreshing = false,
  overviewError,
  onRetryOverview,
  issueFilter,
  onIssueFilter,
  intakeBatches,
  intakeTotal = 0,
  intakeLoading = false,
  intakeRefreshing = false,
  intakeError,
  onRetryIntake,
}: OverviewActionCenterProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState("setup");
  const location = useLocation();
  const attentionItems = overview?.attention ?? [];
  const countByFilter = setupCounts(overview?.attentionCounts);
  const attentionCount = countByFilter.All;
  const filteredCount = countByFilter[issueFilter];

  const intakeItems = intakeBatches ?? [];
  const origin = { backTo: location.pathname + location.search };
  const classesTarget =
    coordinatorRoutes.classes + "?setupIssue=" + issueFilter;

  const countBadge = (value: number | undefined) => (
    <span className="ml-1.5 text-[11px] font-medium tabular-nums text-slate-500">
      {value === undefined ? "—" : formatNumber(value)}
    </span>
  );

  return (
    <section
      id="action-center"
      aria-label={t("overview:centerAria")}
      className="scroll-mt-6 rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
    >
      {/* 1. Header: Title + Switchable Action Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-50 text-amber-700">
            <AlertCircle size={17} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-brand-950 sm:text-lg">
              {t("overview:center")}
            </h2>
            <p className="text-xs text-slate-500">{t("overview:centerHelp")}</p>
          </div>
        </div>

        <div className="[&>div]:mb-0 [&>div]:gap-4">
          <Tabs
            label={t("overview:categories")}
            active={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "setup",
                label: (
                  <>
                    {t("overview:classSetup")}
                    {countBadge(overview ? attentionCount : undefined)}
                  </>
                ),
              },
              {
                key: "intake",
                label: (
                  <>
                    {t("overview:importReviews")}
                    {countBadge(
                      intakeLoading || (intakeError && !intakeBatches)
                        ? undefined
                        : intakeTotal,
                    )}
                  </>
                ),
              },
            ]}
          />
        </div>
      </div>

      {/* 2. Main Tabpanel */}
      <div
        role="tabpanel"
        aria-label={
          activeTab === "setup"
            ? t("overview:classSetup")
            : t("overview:importReviews")
        }
        className="mt-3.5 border-t border-slate-100 pt-3.5"
      >
        {activeTab === "setup" ? (
          <>
            {/* One filter control; category tabs remain separate from gap types. */}
            {((attentionCount ?? 0) > 0 ||
              attentionItems.length > 0 ||
              issueFilter !== "All") && (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
                <p className="text-xs text-slate-500">
                  {attentionCount === undefined ? (
                    t("overview:totalsUnavailable")
                  ) : (
                    <>
                      <span className="font-semibold tabular-nums text-slate-800">
                        {formatNumber(attentionCount)}
                      </span>{" "}
                      {t("overview:needsSetup", { count: attentionCount })}
                    </>
                  )}
                </p>
                <CoordinatorSelectDropdown<ClassSetupIssueFilter>
                  ariaLabel={t("overview:filterGaps")}
                  value={issueFilter}
                  onChange={(val) => onIssueFilter(val)}
                  options={setupFilters.map((filter) => ({
                    value: filter,
                    label: t(`overview:${filterLabels[filter]}`),
                    count:
                      filter === "All" ? attentionCount : countByFilter[filter],
                  }))}
                  size="sm"
                  align="right"
                  className="w-full sm:w-56 shrink-0"
                />
              </div>
            )}
            {overviewError && (
              <QueueError
                message={overviewError}
                retry={onRetryOverview}
                stale={Boolean(overview)}
              />
            )}

            {overviewLoading ? (
              <QueueSkeleton />
            ) : attentionItems.length > 0 ? (
              <>
                <ul
                  aria-label={t("overview:classesNeedingSetup")}
                  className="divide-y divide-slate-100"
                >
                  {attentionItems.map((item) => {
                    const { action, titleKey, additionalGapKeys } =
                      setupSummary(item, issueFilter);
                    const deliveryStarted =
                      item.hasDeliveryStarted || item.status === "InProgress";
                    return (
                      <li key={item.classId} className="py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span
                              className={cn(
                                "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                                getIssueIconStyle(
                                  action.section,
                                  deliveryStarted,
                                ),
                              )}
                            >
                              {getIssueIcon(action.section, deliveryStarted)}
                            </span>
                            <div className="min-w-0 flex-1">
                              {/* Line 1: Class + Course + Program Context */}
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <Link
                                  to={coordinatorRoutes.class(item.classId)}
                                  state={origin}
                                  className="inline-flex items-center rounded-md border border-slate-200/90 bg-slate-50 px-2 py-0.5 text-xs font-bold tracking-tight text-brand-950 transition-colors hover:border-sky-300 hover:bg-sky-50/70 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600"
                                >
                                  {item.className}
                                </Link>
                                <span
                                  className="text-slate-300"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-xs font-semibold text-slate-800">
                                  {item.courseName}
                                </span>
                                <span
                                  className="text-slate-300"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-xs text-slate-400">
                                  {item.programName}
                                </span>
                              </div>

                              {/* Line 2: Actionable Problem & Secondary Notes */}
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                <h3
                                  className={cn(
                                    "font-semibold",
                                    deliveryStarted
                                      ? "text-rose-700"
                                      : "text-slate-900",
                                  )}
                                >
                                  {t(titleKey)}
                                </h3>
                                {deliveryStarted && (
                                  <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/70">
                                    {t("overview:started")}
                                  </span>
                                )}
                                {additionalGapKeys.length > 0 && (
                                  <>
                                    <span
                                      className="text-slate-300"
                                      aria-hidden="true"
                                    >
                                      ·
                                    </span>
                                    <span className="text-slate-500">
                                      {t("overview:alsoMissing", {
                                        gaps: additionalGapKeys
                                          .map((key) => t(key))
                                          .join(t("overview:and")),
                                      })}
                                    </span>
                                  </>
                                )}
                                {issueFilter === "Schedule" &&
                                  action.section === "period" && (
                                    <>
                                      <span
                                        className="text-slate-300"
                                        aria-hidden="true"
                                      >
                                        ·
                                      </span>
                                      <span className="text-[11px] text-amber-700">
                                        {t("overview:datesRequired")}
                                      </span>
                                    </>
                                  )}
                              </div>
                            </div>
                          </div>
                          <Link
                            to={
                              action.section
                                ? coordinatorRoutes.classSetup(item.classId) +
                                  "#" +
                                  action.section
                                : coordinatorRoutes.class(item.classId)
                            }
                            state={origin}
                            className={linkStyle}
                          >
                            <span>{t(action.labelKey)}</span>
                            <ArrowRight
                              size={13}
                              className="shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {/* Footer: Pagination / Scope summary */}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                    <span>
                      {t(
                        filteredCount === undefined
                          ? "overview:showClasses"
                          : "overview:showClassesTotal",
                        {
                          shown: formatNumber(attentionItems.length),
                          total:
                            filteredCount === undefined
                              ? ""
                              : formatNumber(filteredCount),
                          kind: t(
                            issueFilter === "All"
                              ? "overview:affected"
                              : "overview:matching",
                          ),
                        },
                      )}
                    </span>
                    {overview && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span
                          role="status"
                          className="text-[11px] text-slate-400"
                        >
                          {overviewRefreshing
                            ? t("overview:updatingSetup")
                            : t("overview:lastChecked", {
                                time: formatDateTime(
                                  overview.asOfUtc,
                                  "D MMM · HH:mm",
                                ),
                              })}
                        </span>
                      </>
                    )}
                  </div>
                  <Link
                    to={classesTarget}
                    state={origin}
                    className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                  >
                    {t("overview:viewAffected")}
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </>
            ) : !overviewError && overview ? (
              attentionCount === undefined ? (
                <QueueError
                  message={t("overview:totalsFailed")}
                  retry={onRetryOverview}
                  stale={false}
                />
              ) : (
                <div className="flex items-start gap-3 rounded-xl bg-slate-50/70 px-4 py-5">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      issueFilter !== "All" ||
                        overview.operationalClassesCount === 0
                        ? "bg-slate-100 text-slate-500"
                        : "bg-emerald-50 text-emerald-700",
                    )}
                  >
                    {issueFilter !== "All" ? (
                      <Filter size={19} aria-hidden="true" />
                    ) : overview.operationalClassesCount === 0 ? (
                      <Users size={19} aria-hidden="true" />
                    ) : (
                      <CheckCircle2 size={19} aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {issueFilter !== "All"
                        ? t("overview:noMatch")
                        : overview.operationalClassesCount === 0
                          ? t("overview:noOperational")
                          : t("overview:noGaps")}
                    </h3>
                    <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">
                      {issueFilter !== "All"
                        ? t("overview:noMatchHelp")
                        : overview.operationalClassesCount === 0
                          ? t("overview:noOperationalHelp")
                          : t("overview:noGapsHelp")}
                    </p>
                    {issueFilter !== "All" ? (
                      <button
                        type="button"
                        onClick={() => onIssueFilter("All")}
                        className="mt-2 inline-flex text-xs font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                      >
                        {t("overview:clearFilter")}
                      </button>
                    ) : intakeTotal > 0 && !intakeError ? (
                      <button
                        type="button"
                        onClick={() => setActiveTab("intake")}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                      >
                        {t("overview:reviewPending", { count: intakeTotal })}
                        <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    ) : overview.operationalClassesCount > 0 ? (
                      <Link
                        to={coordinatorRoutes.classes}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                      >
                        {t("overview:viewClasses")}
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </div>
              )
            ) : null}
            {overview && attentionItems.length === 0 && !overviewError && (
              <p role="status" className="mt-1.5 text-[11px] text-slate-500">
                {overviewRefreshing
                  ? t("overview:updatingSetup")
                  : t("overview:lastChecked", {
                      time: formatDateTime(overview.asOfUtc, "D MMM · HH:mm"),
                    })}
              </p>
            )}
          </>
        ) : (
          /* Intake Reviews Tab */
          <>
            {intakeError && (
              <QueueError
                message={intakeError}
                retry={onRetryIntake}
                stale={Boolean(intakeBatches)}
              />
            )}

            {intakeLoading ? (
              <QueueSkeleton />
            ) : intakeItems.length > 0 ? (
              <>
                <ul
                  aria-label={t("overview:pendingImportsAria")}
                  className="divide-y divide-slate-100"
                >
                  {intakeItems.map((batch) => (
                    <li
                      key={batch.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                          <FileSpreadsheet size={16} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <h3 className="text-xs font-bold text-slate-900">
                            {t("overview:rosterPending")}
                          </h3>
                          <p
                            className="truncate text-xs font-semibold text-brand-800"
                            title={batch.fileName || undefined}
                          >
                            {batch.fileName || t("overview:studentRoster")}
                          </p>
                          <p className="text-xs text-slate-500">
                            {t("overview:studentRecords", {
                              count: batch.totalRecords,
                            })}{" "}
                            · {batch.submittedByName} ·{" "}
                            {formatDate(batch.createdAt, "D MMM YYYY")}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 sm:self-center">
                        <Link
                          to={"/coordinator/import-reviews/" + batch.id}
                          state={origin}
                          className={linkStyle}
                        >
                          <span>{t("overview:reviewRoster")}</span>
                          <ArrowRight
                            size={13}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-500">
                    {t("overview:showImports", {
                      shown: formatNumber(intakeItems.length),
                      total: formatNumber(intakeTotal),
                    })}
                  </span>
                  <Link
                    to="/coordinator/import-reviews?status=Pending"
                    className="font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                  >
                    {t("overview:allImportReviews")}
                  </Link>
                </div>
              </>
            ) : !intakeError ? (
              <div className="flex items-start gap-3 rounded-xl bg-slate-50/70 px-4 py-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  <CheckCircle2 size={19} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {t("overview:noImports")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {t("overview:noImportsHelp")}
                  </p>
                </div>
              </div>
            ) : null}
            {intakeRefreshing && (
              <p role="status" className="mt-2.5 text-xs text-slate-500">
                {t("overview:updatingImports")}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
