import { useState } from "react";
import { Link } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import { Badge, Button, DataTable } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type { ClassEnrollment } from "@/features/enrollments/types";
import type { ClassDetail } from "@/features/coordinator/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";

interface ClassStudentsTabProps {
  classDetail: ClassDetail;
}

export default function ClassStudentsTab({
  classDetail,
}: ClassStudentsTabProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const resource = useApiResource(
    (signal) =>
      enrollmentsApi.getEnrollments(
        {
          classId: classDetail.id,
          pageNumber: page,
          pageSize: 20,
          search: search.trim() || undefined,
        },
        { signal },
      ),
    [classDetail.id, page, search],
    {
      queryKey: ["class-enrollments", classDetail.id, page, search],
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
              {classDetail.activeEnrollmentsCount} active student
              {classDetail.activeEnrollmentsCount === 1 ? "" : "s"} enrolled out
              of {classDetail.capacity} capacity (
              {classDetail.capacity - classDetail.activeEnrollmentsCount} seats
              remaining)
            </p>
          </div>
          <Link to="/coordinator/import-reviews">
            <Button variant="secondary" size="sm">
              <UserPlus className="mr-1.5 h-4 w-4" />
              Enroll from import batch
            </Button>
          </Link>
        </div>

        {/* Progress bar */}
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs font-semibold text-ink-muted">
            <span>Occupancy</span>
            <span>{occupancyPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                occupancyPercent >= 100
                  ? "bg-danger"
                  : occupancyPercent >= 80
                    ? "bg-warning"
                    : "bg-brand-primary"
              }`}
              style={{ width: `${occupancyPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* ─── Search Bar ─── */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            placeholder="Search by student name, email, or phone…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-md border border-line bg-white py-2 pl-9 pr-3 text-sm text-ink focus:border-brand-primary focus:outline-none"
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
                label: "Student name",
                render: (row: ClassEnrollment) => (
                  <span className="font-semibold text-ink">
                    {row.studentName}
                  </span>
                ),
              },
              {
                key: "studentEmail",
                label: "Email",
                render: (row: ClassEnrollment) => (
                  <span className="text-ink-muted">{row.studentEmail}</span>
                ),
              },
              {
                key: "studentPhone",
                label: "Phone",
                render: (row: ClassEnrollment) => (
                  <span className="text-ink-muted">
                    {row.studentPhone || "—"}
                  </span>
                ),
              },
              {
                key: "status",
                label: "Enrollment status",
                render: (row: ClassEnrollment) => (
                  <Badge tone={row.status === "Active" ? "success" : "neutral"}>
                    {row.status}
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
            ]}
          />

          {totalPages > 1 && (
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={20}
              onChange={setPage}
            />
          )}
        </div>
      )}
    </div>
  );
}
