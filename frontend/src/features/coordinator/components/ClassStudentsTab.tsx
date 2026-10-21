import { useState } from "react";
import { Link } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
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
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { formatDate } from "@/shared/utils/date";

interface ClassStudentsTabProps {
  classDetail: ClassDetail;
}

export default function ClassStudentsTab({
  classDetail,
}: ClassStudentsTabProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [statusFilter, setStatusFilter] = useState<
    "Active" | "All" | "Transferred"
  >("Active");
  const [transferRow, setTransferRow] = useState<ClassEnrollment | null>(null);
  const classTransferBlock = classTransferUnavailableReason(classDetail);
  const closed = getClassWorkspaceState(classDetail).closed;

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
    <div className="space-y-6">
      {/* ─── Capacity & Occupancy Banner ─── */}
      <div className="rounded-xl border border-line bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-ink">Class roster</h3>
            <p className="text-sm text-ink-muted">
              {classDetail.activeEnrollmentsCount} student
              {classDetail.activeEnrollmentsCount === 1 ? "" : "s"} enrolled out
              of {classDetail.capacity} capacity (
              {classDetail.capacity - classDetail.activeEnrollmentsCount} seats
              remaining)
            </p>
          </div>
          {!closed && (
            <Link
              to={`/coordinator/import-reviews?classId=${classDetail.id}`}
              className={buttonClassName({ variant: "secondary", size: "sm" })}
            >
              <UserPlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Enroll from import batch
            </Link>
          )}
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs font-semibold text-ink-muted">
            <span>Occupancy</span>
            <span>{occupancyPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                occupancyPercent >= 100
                  ? "bg-destructive"
                  : occupancyPercent >= 80
                    ? "bg-amber-500"
                    : "bg-brand-700"
              }`}
              style={{ width: `${occupancyPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* ─── Filter Tabs & Search Bar ─── */}
      {classTransferBlock && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {classTransferBlock}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          label="Filter students by status"
          items={[
            {
              key: "Active",
              label: `Active (${classDetail.activeEnrollmentsCount})`,
            },
            { key: "All", label: "All enrolled" },
            { key: "Transferred", label: "Transferred" },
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
            placeholder="Search by name, email, phone…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-md border border-line bg-white py-1.5 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand-700 focus:outline-none"
          />
        </div>
      </div>

      {/* ─── Enrolled Students Table ─── */}
      {resource.loading ? (
        <LoadingState label="Loading enrolled students…" />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : items.length === 0 ? (
        <EmptyState
          title={
            search ? "No matching students found" : "No students enrolled yet"
          }
          description={
            search
              ? "Try adjusting your search criteria."
              : "Students can be enrolled into this class from approved Hope School representative import batches."
          }
        />
      ) : (
        <div className="space-y-4">
          <DataTable
            rows={items}
            rowKey="id"
            columns={[
              {
                key: "studentName",
                label: "Student",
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
                label: "Attendance",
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
                            {Math.round((attended / total) * 100)}%
                          </span>
                          <span className="text-[11px] text-ink-muted">
                            {attended}/{total} recorded sessions
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-ink-muted">
                          No recorded attendance
                        </span>
                      )}
                      {unrecorded > 0 && (
                        <span className="text-[11px] text-ink-muted">
                          {unrecorded} unrecorded
                          {legacy > 0 ? ` (${legacy} legacy)` : ""}
                        </span>
                      )}
                    </div>
                  );
                },
              },
              {
                key: "assignments",
                label: "Assignments",
                render: (row: ClassEnrollment) => {
                  const total = row.totalClassAssignmentsCount ?? 0;
                  const submitted = row.submittedAssignmentsCount ?? 0;
                  if (total === 0) {
                    return (
                      <span className="text-xs text-ink-muted">
                        No eligible assignments
                      </span>
                    );
                  }
                  return (
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className="text-xs font-medium text-ink-dark"
                        title="Assignments eligible during this student's enrollment, including work not yet due."
                      >
                        {submitted}/{total} submitted
                      </span>
                      {(row.missingAssignmentsCount ?? 0) > 0 && (
                        <span className="text-[11px] text-amber-800">
                          {row.missingAssignmentsCount} missing
                        </span>
                      )}
                      {(row.upcomingAssignmentsCount ?? 0) > 0 && (
                        <span className="text-[11px] text-ink-muted">
                          {row.upcomingAssignmentsCount} not due yet
                        </span>
                      )}
                      {row.averageScore !== null &&
                        row.averageScore !== undefined && (
                          <span className="text-[11px] text-ink-muted">
                            Returned grades:{" "}
                            <strong className="text-brand-950 font-semibold">
                              {row.averageScore}%
                            </strong>
                            {` · ${row.returnedAssignmentsCount ?? 0} graded`}
                          </span>
                        )}
                    </div>
                  );
                },
              },
              {
                key: "status",
                label: "Enrollment",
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
                      {row.status}
                    </Badge>
                    {row.transferredToClassName && (
                      <span className="text-[11px] text-ink-muted">
                        to {row.transferredToClassName}
                      </span>
                    )}
                  </div>
                ),
              },
              {
                key: "studentStatus",
                label: "Account",
                render: (row: ClassEnrollment) => (
                  <Badge
                    tone={
                      row.studentStatus === "Active" ? "success" : "neutral"
                    }
                  >
                    {row.studentStatus}
                  </Badge>
                ),
              },
              {
                key: "enrolledAt",
                label: "Enrolled date",
                render: (row: ClassEnrollment) => (
                  <span className="text-xs text-ink-muted">
                    {formatDate(row.enrolledAt, "DD MMM YYYY")}
                  </span>
                ),
              },
              {
                key: "actions",
                label: "Actions",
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
                        Transfer
                      </Button>
                      {reason && !classTransferBlock && (
                        <span className="max-w-44 text-[11px] text-ink-muted">
                          {reason}
                        </span>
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
      {data && !resource.error && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={20}
          onChange={setPage}
          disabled={resource.refreshing}
          hideOnSinglePage
        />
      )}
      {transferRow && (
        <TransferStudentDialog
          key={`${classDetail.id}-${transferRow.id}`}
          classDetail={classDetail}
          student={transferRow}
          onClose={() => setTransferRow(null)}
        />
      )}
    </div>
  );
}
