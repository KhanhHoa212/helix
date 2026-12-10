import { useTranslation } from "@/shared/i18n";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  Ban,
  CheckCircle2,
  Clock,
  Layers3,
  RefreshCw,
  FileSpreadsheet,
  ArrowRight,
  Plus,
  User,
  FileCheck2,
  XCircle,
} from "lucide-react";
import {
  Button,
  DataTable,
  EmptyState,
  SearchField,
  buttonClassName,
} from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import ImportBatchStatusBadge from "@/features/student-imports/components/ImportBatchStatusBadge";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import type { ImportBatchStatus } from "@/features/student-imports/types";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime, fromNow } from "@/shared/utils/date";

const statusFilterValues = [
  "all",
  "Pending",
  "Approved",
  "Rejected",
  "Cancelled",
] as const;

export default function ImportBatchListView({
  basePath,
  review = false,
}: {
  basePath: string;
  review?: boolean;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const statusFilterItems = statusFilterValues.map((value) => ({
    value,
    label: t(`imports:status.${value}`),
  }));

  const page = Number(params.get("page"));
  const pageNumber =
    Number.isSafeInteger(page) && page > 0 && page <= 2147483647 ? page : 1;
  const requestedSize = Number(params.get("pageSize"));
  const pageSize =
    PAGE_SIZE_OPTIONS.find((size) => size === requestedSize) ??
    DEFAULT_PAGE_SIZE;

  const defaultStatus = "all";
  const rawStatus = params.get("status");
  const activeStatus = rawStatus
    ? (statusFilterItems.find(
        (s) => s.value.toLowerCase() === rawStatus.toLowerCase(),
      )?.value ?? defaultStatus)
    : defaultStatus;
  const searchTerm = params.get("search") ?? "";

  const query = useImportBatches({
    pageNumber,
    pageSize,
    status:
      activeStatus === "all" ? undefined : (activeStatus as ImportBatchStatus),
    searchTerm: searchTerm.trim() || undefined,
  });

  // Tab counts: when the current list already is that tab (no search), its total is the
  // count, so the separate count request is skipped.
  const pendingFromList = activeStatus === "Pending" && !searchTerm;
  const allFromList = activeStatus === "all" && !searchTerm;
  const pendingCountQuery = useImportBatches(
    { pageNumber: 1, pageSize: 1, status: "Pending" },
    { enabled: !pendingFromList },
  );
  const allCountQuery = useImportBatches(
    { pageNumber: 1, pageSize: 1 },
    { enabled: !allFromList },
  );

  const pendingCount =
    (pendingFromList ? query.data : pendingCountQuery.data)?.totalCount ?? 0;
  const allCount =
    (allFromList ? query.data : allCountQuery.data)?.totalCount ?? 0;

  function changeParam(key: string, value: string, resetPage = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value && !(key === "status" && value === "all")) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
        if (resetPage) next.delete("page");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }

  const hasActiveFilters = Boolean(
    searchTerm || activeStatus !== defaultStatus,
  );

  return (
    <div className="min-w-0 space-y-5">
      {/* ─── Unified Workspace Page Header (zero verbose boilerplate) ─── */}
      <WorkspacePageHeader
        busy={query.isFetching}
        title={review ? t("imports:reviewTitle") : t("imports:historyTitle")}
        count={allCount > 0 ? allCount.toLocaleString() : null}
        actions={
          <>
            {!review && (
              <Link
                to="/hope-school-rep/import"
                className={buttonClassName({
                  variant: "primary",
                  className: "h-10 rounded-xl px-4",
                })}
              >
                <Plus size={16} />
                <span>{t("imports:importStudents")}</span>
              </Link>
            )}
            <Button
              variant="secondary"
              icon={RefreshCw}
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
              className="h-10 rounded-xl px-3.5"
            >
              {query.isFetching
                ? t("imports:refreshing")
                : t("imports:refresh")}
            </Button>
          </>
        }
      />

      {/* ─── Vibrant Squircle Filter Bar + Search (1:1 Student MyCoursesPage rhythm) ─── */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <SectionPillTabs
          ariaLabel={t("imports:statusLabel")}
          active={activeStatus}
          onChange={(val) => changeParam("status", val)}
          items={statusFilterItems.map((item): SectionPillItem<string> => {
            const metaMap = {
              all: { icon: Layers3, tone: "brand" as const },
              Pending: { icon: Clock, tone: "amber" as const },
              Approved: { icon: CheckCircle2, tone: "emerald" as const },
              Rejected: { icon: XCircle, tone: "rose" as const },
              Cancelled: { icon: Ban, tone: "slate" as const },
            };
            const meta =
              metaMap[item.value as keyof typeof metaMap] ?? metaMap.all;
            let count: number | null = null;
            if (item.value === "all" && allCount > 0) count = allCount;
            else if (item.value === "Pending" && pendingCount > 0)
              count = pendingCount;
            else if (
              item.value === activeStatus &&
              query.data &&
              query.data.totalCount > 0
            )
              count = query.data.totalCount;
            return {
              key: item.value,
              label: item.label,
              icon: meta.icon,
              tone: meta.tone,
              count,
            };
          })}
        />

        <div className="w-full xl:max-w-[320px]">
          <SearchField
            value={searchTerm}
            onChange={(val) => changeParam("search", val)}
            placeholder={t("imports:searchBatches")}
          />
        </div>
      </div>

      {/* ─── Unified Surface Card (DataTable) ─── */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {/* ─── Main Content ─── */}
        {query.isPending ? (
          <div className="p-6">
            <LoadingState label={t("imports:loadingBatches")} />
          </div>
        ) : query.isError ? (
          <div className="p-6">
            <ErrorState
              error={normalizeApiError(query.error)}
              onRetry={() => void query.refetch()}
            />
          </div>
        ) : (
          <div className="bg-surface">
            {query.data.items.length === 0 && query.data.totalCount === 0 ? (
              <EmptyState
                title={
                  hasActiveFilters
                    ? t("imports:noMatchingBatches")
                    : t("imports:noBatches")
                }
                description={
                  hasActiveFilters
                    ? t("imports:filterHelp")
                    : review
                      ? t("imports:emptyReviewHelp")
                      : t("imports:emptyHistoryHelp")
                }
                action={
                  !hasActiveFilters && !review ? (
                    <Link
                      to="/hope-school-rep/import"
                      className={buttonClassName()}
                    >
                      {t("imports:uploadRoster")}
                    </Link>
                  ) : undefined
                }
              />
            ) : query.data.items.length > 0 ? (
              <DataTable
                rows={query.data.items}
                rowKey="id"
                columns={[
                  {
                    key: "fileName",
                    label: t("imports:batchFileId"),
                    render: (batch) => (
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                          <FileSpreadsheet className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <Link
                            className="block truncate font-semibold text-brand-800 transition-colors hover:text-brand-600 hover:underline"
                            to={`${basePath}/${batch.id}${params.get("classId") ? `?classId=${encodeURIComponent(params.get("classId")!)}` : ""}`}
                            state={{ importListSearch: location.search }}
                          >
                            {batch.fileName ||
                              t("imports:batchName", { id: batch.id })}
                          </Link>
                          <span className="font-mono text-[11px] text-ink-subtle">
                            {t("imports:batchId", { id: batch.id })}
                          </span>
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    label: t("imports:statusLabel"),
                    render: (batch) => (
                      <ImportBatchStatusBadge status={batch.status} />
                    ),
                  },
                  {
                    key: "totalRecords",
                    label: t("imports:studentsLabel"),
                    render: (batch) => (
                      <span className="inline-flex items-center rounded-md bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink">
                        {t("imports:studentsCount", {
                          count: batch.totalRecords,
                        })}
                      </span>
                    ),
                  },
                  ...(review
                    ? [
                        {
                          key: "submittedByName",
                          label: t("imports:submittedByLabel"),
                          render: (batch: (typeof query.data.items)[0]) => (
                            <div className="flex items-center gap-1.5 text-xs text-ink">
                              <User className="h-3.5 w-3.5 text-ink-muted" />
                              <span>
                                {batch.submittedByName ||
                                  t("imports:representative")}
                              </span>
                            </div>
                          ),
                        },
                      ]
                    : []),
                  {
                    key: "createdAt",
                    label: t("imports:submittedLabel"),
                    render: (batch) => (
                      <div className="text-xs">
                        <span className="text-ink font-medium">
                          {fromNow(batch.createdAt)}
                        </span>
                        <span className="block text-[11px] text-ink-subtle">
                          {formatDateTime(batch.createdAt)}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: "reviewedAt",
                    label: t("imports:decisionLabel"),
                    render: (batch) =>
                      batch.status === "Cancelled" ? (
                        <span className="text-xs text-ink-muted">
                          {t("imports:cancelledAt", {
                            date: formatDateTime(batch.updatedAt),
                          })}
                        </span>
                      ) : batch.reviewedAt ? (
                        <div className="text-xs">
                          <span className="text-ink font-medium">
                            {batch.reviewedByName || t("imports:reviewed")}
                          </span>
                          <span className="block text-[11px] text-ink-subtle">
                            {formatDateTime(batch.reviewedAt)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-amber-700 italic">
                          {batch.status === "Pending"
                            ? t("imports:awaitingReview")
                            : t("imports:reviewCompleted")}
                        </span>
                      ),
                  },
                  {
                    key: "action",
                    label: t("imports:actionLabel"),
                    align: "right",
                    width: "140px",
                    render: (batch) => {
                      const isPendingReview =
                        review && batch.status === "Pending";
                      return (
                        <div className="flex items-center justify-end">
                          <Link
                            to={`${basePath}/${batch.id}${params.get("classId") ? `?classId=${encodeURIComponent(params.get("classId")!)}` : ""}`}
                            state={{ importListSearch: location.search }}
                            className={cn(
                              "group inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs transition-all duration-150 active:scale-[0.98]",
                              isPendingReview
                                ? "bg-brand-600 text-white hover:bg-brand-700 hover:shadow-md"
                                : "border border-line bg-surface text-ink hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900",
                            )}
                          >
                            {isPendingReview ? (
                              <>
                                <FileCheck2 className="h-3.5 w-3.5 text-white/90 transition-transform duration-150 group-hover:scale-110" />
                                <span>{t("imports:review")}</span>
                              </>
                            ) : (
                              <span>{t("imports:details")}</span>
                            )}
                            <ArrowRight
                              className={cn(
                                "h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5",
                                isPendingReview
                                  ? "text-white/80"
                                  : "text-ink-subtle group-hover:text-brand-700",
                              )}
                            />
                          </Link>
                        </div>
                      );
                    },
                  },
                ]}
              />
            ) : null}
            {query.data.totalCount > 0 && (
              <Pagination
                page={pageNumber}
                pageSize={pageSize}
                totalPages={query.data.totalPages}
                totalCount={query.data.totalCount}
                disabled={query.isFetching}
                onChange={(value) => changeParam("page", String(value), false)}
                onPageSizeChange={(value) =>
                  changeParam("pageSize", String(value))
                }
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
