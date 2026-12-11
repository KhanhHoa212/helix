import {
  enrollmentLabel,
  studentAccountLabel,
} from "@/features/coordinator/utils/classMessages";
import { formatPercent, formatPercentageValue } from "@/shared/i18n/formatting";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { toast } from "@/shared/utils/toast";
import { Info, Search, UserPlus } from "lucide-react";
import {
  Badge,
  Button,
  buttonClassName,
  DataTable,
  Tabs,
} from "@/components/ui";
import TransferStudentDialog, {
  classTransferUnavailableReason,
  transferUnavailableReason,
} from "@/features/coordinator/components/TransferStudentDialog";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type {
  ClassEnrollment,
  EnrollmentStatus,
} from "@/features/enrollments/types";
import type { ClassDetail } from "@/features/coordinator/types";
import { getClassWorkspaceState } from "@/features/coordinator/utils/classWorkspaceState";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { formatDate } from "@/shared/utils/date";

interface ClassStudentsTabProps {
  classDetail: ClassDetail;
}

export default function ClassStudentsTab({
  classDetail,
}: ClassStudentsTabProps) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState<
    "Active" | "All" | "Transferred"
  >("Active");
  const [transferRow, setTransferRow] = useState<ClassEnrollment | null>(null);
  const [dropRow, setDropRow] = useState<ClassEnrollment | null>(null);
  const [dropping, setDropping] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const classTransferBlock = classTransferUnavailableReason(classDetail);
  const closed = getClassWorkspaceState(classDetail).closed;

  const confirmDrop = async () => {
    if (!dropRow || dropping) return;
    setDropping(true);
    setDropError(null);
    try {
      await enrollmentsApi.drop(dropRow.studentId, classDetail.id);
    } catch (cause) {
      setDropError(getErrorMessage(normalizeApiError(cause)));
      setDropping(false);
      return;
    }
    // The removal has succeeded; a cache refresh must never turn it into a failure.
    toast.success(
      t("academic:classStudents.dropSuccess", { student: dropRow.studentName }),
    );
    setDropRow(null);
    setDropping(false);
    void Promise.all([
      invalidateAcademicOperations(queryClient),
      queryClient.invalidateQueries({ queryKey: ["class-enrollments"] }),
      queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      queryClient.invalidateQueries({ queryKey: ["hope-school"] }),
    ]);
  };

  const resource = useApiResource(
    (signal) =>
      enrollmentsApi.getEnrollments(
        {
          classId: classDetail.id,
          status:
            statusFilter === "All"
              ? undefined
              : (statusFilter as EnrollmentStatus),
          pageNumber: page,
          pageSize: 20,
          search: debouncedSearch.trim() || undefined,
        },
        { signal },
      ),
    [classDetail.id, statusFilter, page, debouncedSearch],
    {
      queryKey: [
        "class-enrollments",
        classDetail.id,
        statusFilter,
        page,
        debouncedSearch.trim(),
      ],
    },
  );

  const data = resource.data;
  const items = data?.items ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const occupancyPercent = Math.min(
    100,
    Math.round(
      (classDetail.activeEnrollmentsCount / Math.max(1, classDetail.capacity)) *
        100,
    ),
  );

  return (
    <div className="space-y-4">
      {/* ─── Capacity & Occupancy Banner ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold text-ink">
              {t("academic:classStudents.roster")}
            </span>
            <span className="text-xs text-ink-muted">·</span>
            <span className="text-sm font-semibold tabular-nums text-ink">
              {t("academic:classStudents.ratio", {
                enrolled: classDetail.activeEnrollmentsCount,
                capacity: classDetail.capacity,
              })}
            </span>
            <span className="text-xs text-ink-muted">
              {t("academic:classStudents.remaining", {
                count:
                  classDetail.capacity - classDetail.activeEnrollmentsCount,
              })}
            </span>
          </div>

          <div className="flex min-w-[120px] items-center gap-2 sm:w-36">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  occupancyPercent >= 100
                    ? "bg-destructive"
                    : occupancyPercent >= 80
                      ? "bg-amber-500"
                      : "bg-brand-600"
                }`}
                style={{ width: `${occupancyPercent}%` }}
              />
            </div>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">
              {occupancyPercent}%
            </span>
          </div>
        </div>

        {!closed && (
          <Link
            to={`${routes.importReviews}?classId=${classDetail.id}`}
            className={buttonClassName({ variant: "secondary", size: "sm" })}
          >
            <UserPlus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("academic:classStudents.enrollImport")}
          </Link>
        )}
      </div>

      {/* ─── Filter Tabs & Search Bar ─── */}
      {classTransferBlock && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900"
        >
          <Info
            className="h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <span>{classTransferBlock}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 pt-3 pb-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 [&_[role=tablist]]:mb-0 [&_[role=tablist]]:border-b-0">
          <Tabs
            label={t("academic:classStudents.filter")}
            items={[
              {
                key: "Active",
                label: t("academic:classStudents.activeTab", {
                  count: classDetail.activeEnrollmentsCount,
                }),
              },
              { key: "All", label: t("academic:classStudents.all") },
              {
                key: "Transferred",
                label: t("academic:classStudents.transferred"),
              },
            ]}
            active={statusFilter}
            onChange={(next) => {
              setStatusFilter(next as "Active" | "All" | "Transferred");
              setPage(1);
            }}
          />

          <div className="relative min-w-[260px] sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              placeholder={t("academic:classStudents.search")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="h-10 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20"
            />
          </div>
        </div>

        {/* ─── Enrolled Students Table ─── */}
        {resource.loading ? (
          <div className="p-6">
            <LoadingState label={t("academic:classStudents.loading")} />
          </div>
        ) : resource.error ? (
          <div className="p-6">
            <ErrorState error={resource.error} onRetry={resource.reload} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={
                search
                  ? t("academic:classStudents.noMatch")
                  : t("academic:classStudents.none")
              }
              description={
                search
                  ? t("academic:classStudents.noMatchHint")
                  : t("academic:classStudents.noneHint")
              }
            />
          </div>
        ) : (
          <div className="bg-surface">
            <DataTable
              rows={items}
              rowKey="id"
              columns={[
                {
                  key: "studentName",
                  label: t("academic:classStudents.student"),
                  render: (row: ClassEnrollment) => (
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                        {row.studentName
                          .trim()
                          .split(/\s+/)
                          .slice(-2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-brand-950">
                          {row.studentName}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {row.studentEmail}
                          {row.studentPhone && ` · ${row.studentPhone}`}
                        </div>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "attendance",
                  label: t("academic:classStudents.attendance"),
                  render: (row: ClassEnrollment) => {
                    const total = row.totalRecordedSessionsCount ?? 0;
                    const attended = row.attendedSessionsCount ?? 0;
                    const unrecorded = row.unrecordedSessionsCount ?? 0;
                    const legacy = row.legacyAttendanceRecordsCount ?? 0;
                    return (
                      <div className="flex flex-col items-start gap-1">
                        {total > 0 ? (
                          <>
                            <span className="text-xs font-semibold text-ink-dark">
                              {formatPercent(attended / total)}
                            </span>
                            <span className="text-[11px] text-ink-muted">
                              {t("academic:classStudents.attendanceRatio", {
                                attended,
                                total,
                              })}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs text-ink-muted">
                            {t("academic:classStudents.noAttendance")}
                          </span>
                        )}
                        {unrecorded > 0 && (
                          <span className="text-[11px] text-ink-muted">
                            {t("academic:classStudents.unrecorded", {
                              count: unrecorded,
                            })}
                            {legacy > 0
                              ? t("academic:classStudents.legacy", {
                                  count: legacy,
                                })
                              : ""}
                          </span>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: "assignments",
                  label: t("academic:classStudents.assignments"),
                  render: (row: ClassEnrollment) => {
                    const total = row.totalClassAssignmentsCount ?? 0;
                    const submitted = row.submittedAssignmentsCount ?? 0;
                    if (total === 0) {
                      return (
                        <span className="text-xs text-ink-muted">
                          {t("academic:classStudents.noAssignments")}
                        </span>
                      );
                    }
                    return (
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className="text-xs font-medium text-ink-dark"
                          title={t("academic:classStudents.assignmentHint")}
                        >
                          {t("academic:classStudents.submittedRatio", {
                            submitted,
                            total,
                          })}
                        </span>
                        {(row.missingAssignmentsCount ?? 0) > 0 && (
                          <span className="text-[11px] text-amber-800">
                            {t("academic:classStudents.missing", {
                              count: row.missingAssignmentsCount,
                            })}
                          </span>
                        )}
                        {(row.upcomingAssignmentsCount ?? 0) > 0 && (
                          <span className="text-[11px] text-ink-muted">
                            {t("academic:classStudents.notDue", {
                              count: row.upcomingAssignmentsCount,
                            })}
                          </span>
                        )}
                        {row.averageScore !== null &&
                          row.averageScore !== undefined && (
                            <span className="text-[11px] text-ink-muted">
                              {t("academic:classStudents.returnedGrades")}{" "}
                              <strong className="text-brand-950 font-semibold">
                                {formatPercentageValue(row.averageScore)}
                              </strong>
                              {t("academic:classStudents.gradedCount", {
                                count: row.returnedAssignmentsCount ?? 0,
                              })}
                            </span>
                          )}
                      </div>
                    );
                  },
                },
                {
                  key: "status",
                  label: t("academic:classStudents.enrollment"),
                  render: (row: ClassEnrollment) => (
                    <div className="flex flex-col items-start gap-0.5">
                      <Badge
                        tone={
                          row.status === "Active"
                            ? "success"
                            : row.status === "Transferred"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {enrollmentLabel(row.status)}
                      </Badge>
                      {row.transferredToClassName && (
                        <span className="text-[11px] text-ink-muted">
                          {t("academic:classStudents.transferredTo", {
                            name: row.transferredToClassName,
                          })}
                        </span>
                      )}
                    </div>
                  ),
                },
                {
                  key: "studentStatus",
                  label: t("academic:classStudents.account"),
                  render: (row: ClassEnrollment) => (
                    <Badge
                      tone={
                        row.studentStatus === "Active" ? "success" : "neutral"
                      }
                    >
                      {studentAccountLabel(row.studentStatus)}
                    </Badge>
                  ),
                },
                {
                  key: "enrolledAt",
                  label: t("academic:classStudents.enrolledDate"),
                  render: (row: ClassEnrollment) => (
                    <span className="text-xs text-ink-muted">
                      {formatDate(row.enrolledAt, "DD MMM YYYY")}
                    </span>
                  ),
                },
                {
                  key: "actions",
                  label: t("academic:classStudents.actions"),
                  render: (row: ClassEnrollment) => {
                    const reason = transferUnavailableReason(classDetail, row);
                    return row.status === "Active" ? (
                      <span
                        title={reason || undefined}
                        className="inline-flex flex-col items-start gap-1"
                      >
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!!reason}
                          onClick={() => setTransferRow(row)}
                        >
                          {t("academic:classStudents.transfer")}
                        </Button>
                        {reason && !classTransferBlock && (
                          <span className="max-w-44 text-[11px] text-ink-muted">
                            {reason}
                          </span>
                        )}
                        {!closed && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setDropError(null);
                              setDropRow(row);
                            }}
                          >
                            {t("academic:classStudents.drop")}
                          </Button>
                        )}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-muted italic">—</span>
                    );
                  },
                },
              ]}
            />
          </div>
        )}
        {data && !resource.error && totalPages > 1 && (
          <div className="border-t border-line px-5 py-3">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={20}
              onChange={setPage}
              disabled={resource.refreshing}
              hideOnSinglePage
            />
          </div>
        )}
      </div>
      {transferRow && (
        <TransferStudentDialog
          key={`${classDetail.id}-${transferRow.id}`}
          classDetail={classDetail}
          student={transferRow}
          onClose={() => setTransferRow(null)}
        />
      )}
      <ConfirmDialog
        open={dropRow !== null}
        title={t("academic:classStudents.dropTitle", {
          student: dropRow?.studentName ?? "",
        })}
        description={t("academic:classStudents.dropHint")}
        confirmLabel={t("academic:classStudents.drop")}
        tone="danger"
        busy={dropping}
        error={dropError}
        onCancel={() => setDropRow(null)}
        onConfirm={() => void confirmDrop()}
      />
    </div>
  );
}
