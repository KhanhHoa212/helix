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
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  setupCounts,
  setupSummary,
} from "@/features/coordinator/components/overview/actionCenterModel";
import { setupFilters } from "@/features/coordinator/types/dashboard";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";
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
  "inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-line-dark bg-surface px-3 text-xs font-semibold text-ink no-underline transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

function getIssueIcon(section: string, deliveryStarted: boolean) {
  if (deliveryStarted) {
    return <AlertCircle size={16} aria-hidden="true" />;
  }
  switch (section) {
    case "mentor":
      return <Users size={16} aria-hidden="true" />;
    case "schedule":
      return <Clock size={16} aria-hidden="true" />;
    case "period":
    default:
      return <Calendar size={16} aria-hidden="true" />;
  }
}

function getIssueIconStyle(deliveryStarted: boolean) {
  if (deliveryStarted) {
    return "bg-rose-500/12 text-rose-600";
  }
  return "bg-surface-muted text-ink-muted";
}

function QueueSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("overview:loadingActions")}
      className="divide-y divide-line/60"
    >
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          className="flex items-center gap-3 py-3 motion-safe:animate-pulse"
        >
          <div className="h-9 w-9 shrink-0 rounded-xl bg-surface-muted" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-40 rounded bg-surface-muted" />
            <div className="h-3 w-52 rounded bg-surface-muted/70" />
          </div>
          <div className="h-8 w-28 rounded-lg bg-surface-muted" />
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
      className="my-2 flex items-start justify-between gap-4 rounded-xl border border-amber-200 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800"
    >
      <div>
        <p className="font-semibold">
          {stale
            ? t("overview:actionsUpdateFailed")
            : t("overview:actionsLoadFailed")}
        </p>
        <p className="mt-0.5 text-amber-700">
          {message} {stale && t("overview:staleResults")}
        </p>
      </div>
      <button
        type="button"
        onClick={retry}
        className="shrink-0 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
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
  const [activeTab, setActiveTab] = useState<"setup" | "intake">("setup");
  const location = useLocation();
  const attentionItems = overview?.attention ?? [];
  const countByFilter = setupCounts(overview?.attentionCounts);
  const attentionCount = countByFilter.All;
  const filteredCount = countByFilter[issueFilter];

  const intakeItems = intakeBatches ?? [];
  const origin = { backTo: location.pathname + location.search };
  const classesTarget =
    coordinatorRoutes.classes + "?setupIssue=" + issueFilter;

  const setupCountDisplay = overview ? attentionCount : undefined;
  const intakeCountDisplay =
    intakeLoading || (intakeError && !intakeBatches) ? undefined : intakeTotal;

  return (
    <section
      id="action-center"
      aria-label={t("overview:centerAria")}
      className="min-w-0 scroll-mt-6 rounded-2xl border border-line bg-surface p-5"
    >
      {/* 1. Compact Header: Title + Tabs + Filter on one clean strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-ink">
            {t("overview:center")}
          </h2>

          <div
            role="tablist"
            aria-label={t("overview:categories")}
            className="inline-flex rounded-xl border border-line bg-surface-muted/70 p-0.5"
          >
            {(
              [
                {
                  key: "setup",
                  label: t("overview:classSetup"),
                  count: setupCountDisplay,
                },
                {
                  key: "intake",
                  label: t("overview:importReviews"),
                  count: intakeCountDisplay,
                },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                    active
                      ? "bg-surface text-ink shadow-2xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "tabular-nums",
                      active ? "text-brand-700" : "text-ink-subtle",
                    )}
                  >
                    {tab.count === undefined ? "—" : formatNumber(tab.count)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {activeTab === "setup" &&
        ((attentionCount ?? 0) > 0 ||
          attentionItems.length > 0 ||
          issueFilter !== "All") ? (
          <CoordinatorSelectDropdown<ClassSetupIssueFilter>
            ariaLabel={t("overview:filterGaps")}
            value={issueFilter}
            onChange={(val) => onIssueFilter(val)}
            options={setupFilters.map((filter) => ({
              value: filter,
              label: t(`overview:${filterLabels[filter]}`),
              count: filter === "All" ? attentionCount : countByFilter[filter],
            }))}
            size="sm"
            align="right"
            className="w-full shrink-0 sm:w-56"
          />
        ) : null}
      </div>

      {/* 2. Main Tabpanel */}
      <div
        role="tabpanel"
        aria-label={
          activeTab === "setup"
            ? t("overview:classSetup")
            : t("overview:importReviews")
        }
        className="mt-3.5 border-t border-line/60 pt-2"
      >
        {activeTab === "setup" ? (
          <>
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
                  className="divide-y divide-line/60"
                >
                  {attentionItems.map((item) => {
                    const { action, titleKey, additionalGapKeys } =
                      setupSummary(item, issueFilter);
                    const deliveryStarted =
                      item.hasDeliveryStarted || item.status === "InProgress";
                    return (
                      <li
                        key={item.classId}
                        className="group flex flex-col gap-2.5 rounded-xl px-1.5 py-3 transition-colors hover:bg-surface-hover/50 sm:flex-row sm:items-center sm:gap-3.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            className={cn(
                              "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                              getIssueIconStyle(deliveryStarted),
                            )}
                          >
                            {getIssueIcon(action.section, deliveryStarted)}
                          </span>

                          <div className="min-w-0 flex-1">
                            {/* Line 1: Clean Class Name + subtle Course name */}
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Link
                                to={coordinatorRoutes.class(item.classId)}
                                state={origin}
                                title={`${item.programName} › ${item.courseName}`}
                                className="shrink-0 text-sm font-semibold text-ink no-underline transition-colors hover:text-brand-700 hover:underline focus-visible:outline-brand-600"
                              >
                                {item.className}
                              </Link>
                              <span
                                className="text-ink-subtle"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span
                                className="min-w-0 truncate text-xs text-ink-muted"
                                title={`${item.programName} › ${item.courseName}`}
                              >
                                {item.courseName}
                              </span>
                              {deliveryStarted ? (
                                <span className="ml-1 inline-flex shrink-0 items-center rounded-full bg-rose-500/10 px-2 py-0.5 text-xs font-medium text-rose-700">
                                  {t("overview:started")}
                                </span>
                              ) : null}
                            </div>

                            {/* Line 2: Calm single issue summary */}
                            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-xs">
                              <h3
                                className={cn(
                                  "font-medium",
                                  deliveryStarted
                                    ? "text-rose-700"
                                    : "text-amber-700",
                                )}
                              >
                                {t(titleKey)}
                              </h3>
                              {additionalGapKeys.length > 0 && (
                                <span className="truncate text-ink-muted">
                                  ·{" "}
                                  {t("overview:alsoMissing", {
                                    gaps: additionalGapKeys
                                      .map((key) => t(key))
                                      .join(t("overview:and")),
                                  })}
                                </span>
                              )}
                              {issueFilter === "Schedule" &&
                                action.section === "period" && (
                                  <span className="text-ink-muted">
                                    · {t("overview:datesRequired")}
                                  </span>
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
                            size={12}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>

                <footer className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 text-xs text-ink-muted">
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
                    {overviewRefreshing
                      ? ` · ${t("overview:updatingSetup")}`
                      : ""}
                  </span>
                  <Link
                    to={classesTarget}
                    state={origin}
                    className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                  >
                    {t("overview:viewAffected")}
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </footer>
              </>
            ) : !overviewError && overview ? (
              attentionCount === undefined ? (
                <QueueError
                  message={t("overview:totalsFailed")}
                  retry={onRetryOverview}
                  stale={false}
                />
              ) : (
                <div className="flex items-center justify-between gap-3 py-5">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                        issueFilter !== "All" ||
                          overview.operationalClassesCount === 0
                          ? "bg-surface-muted text-ink-muted"
                          : "bg-emerald-500/12 text-emerald-700",
                      )}
                    >
                      {issueFilter !== "All" ? (
                        <Filter size={17} aria-hidden="true" />
                      ) : overview.operationalClassesCount === 0 ? (
                        <Users size={17} aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={17} aria-hidden="true" />
                      )}
                    </span>
                    <h3 className="text-sm font-medium text-ink">
                      {issueFilter !== "All"
                        ? t("overview:noMatch")
                        : overview.operationalClassesCount === 0
                          ? t("overview:noOperational")
                          : t("overview:noGaps")}
                    </h3>
                  </div>

                  {issueFilter !== "All" ? (
                    <button
                      type="button"
                      onClick={() => onIssueFilter("All")}
                      className="text-xs font-semibold text-brand-700 hover:underline"
                    >
                      {t("overview:clearFilter")}
                    </button>
                  ) : null}
                </div>
              )
            ) : null}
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
                  className="divide-y divide-line/60"
                >
                  {intakeItems.map((batch) => (
                    <li
                      key={batch.id}
                      className="flex flex-col gap-2.5 rounded-xl px-1.5 py-3 transition-colors hover:bg-surface-hover/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                          <FileSpreadsheet size={16} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <h3
                            className="truncate text-sm font-semibold text-ink"
                            title={batch.fileName || undefined}
                          >
                            {batch.fileName || t("overview:studentRoster")}
                          </h3>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {t("overview:studentRecords", {
                              count: batch.totalRecords,
                            })}{" "}
                            · {batch.submittedByName} ·{" "}
                            {formatDate(batch.createdAt, "D MMM YYYY")}
                          </p>
                        </div>
                      </div>

                      <Link
                        to={"/coordinator/import-reviews/" + batch.id}
                        state={origin}
                        className={linkStyle}
                      >
                        <span>{t("overview:reviewRoster")}</span>
                        <ArrowRight
                          size={12}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>

                <footer className="mt-2 flex items-center justify-between gap-3 border-t border-line/60 pt-3 text-xs text-ink-muted">
                  <span>
                    {t("overview:showImports", {
                      shown: formatNumber(intakeItems.length),
                      total: formatNumber(intakeTotal),
                    })}
                    {intakeRefreshing
                      ? ` · ${t("overview:updatingImports")}`
                      : ""}
                  </span>
                  <Link
                    to="/coordinator/import-reviews?status=Pending"
                    className="font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
                  >
                    {t("overview:allImportReviews")}
                  </Link>
                </footer>
              </>
            ) : !intakeError ? (
              <div className="flex items-center gap-3 py-5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/12 text-emerald-700">
                  <CheckCircle2 size={17} aria-hidden="true" />
                </span>
                <h3 className="text-sm font-medium text-ink">
                  {t("overview:noImports")}
                </h3>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
