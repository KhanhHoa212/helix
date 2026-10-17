import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Field,
  Modal,
  fieldControlClassName,
} from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "sonner";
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
  const queryClient = useQueryClient();
  const [transferRow, setTransferRow] = useState<ClassEnrollment | null>(null);
  const [targetId, setTargetId] = useState("");
  const [targetPage, setTargetPage] = useState(1);
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState("");
  const transferPending = useRef(false);
  const targets = useApiResource(
    (signal) =>
      classesApi.list(
        {
          courseId: classDetail.courseId,
          pageNumber: targetPage,
          pageSize: 20,
        },
        { signal },
      ),
    [classDetail.courseId, targetPage],
    { enabled: transferRow !== null },
  );
  const transfer = async () => {
    if (!transferRow || !targetId || transferPending.current) return;
    transferPending.current = true;
    setTransferBusy(true);
    setTransferError("");
    try {
      await enrollmentsApi.transfer(
        transferRow.studentId,
        classDetail.id,
        Number(targetId),
      );
      setTransferRow(null);
      toast.success("Student transferred successfully.");
      await queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey.some(
            (key) =>
              typeof key === "string" &&
              (key.includes("class") || key.includes("enrollment")),
          ),
      });
    } catch (error) {
      setTransferError(normalizeApiError(error).message);
    } finally {
      transferPending.current = false;
      setTransferBusy(false);
    }
  };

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
            className="w-full rounded-md border border-line bg-white py-2 pl-9 pr-3 text-base md:text-sm text-ink placeholder:text-ink-muted focus:border-brand-700 focus:outline-none"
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
                key: "actions",
                label: "Actions",
                render: (row: ClassEnrollment) =>
                  row.status === "Active" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setTransferRow(row);
                        setTargetId("");
                        setTargetPage(1);
                        setTransferError("");
                      }}
                    >
                      Transfer
                    </Button>
                  ) : null,
              },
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
      {transferRow && (
        <Modal
          open
          title={`Transfer ${transferRow.studentName}`}
          description="Transfers close when the first session of either class starts."
          onClose={() => {
            if (!transferPending.current) setTransferRow(null);
          }}
          footer={
            <>
              <Button
                variant="secondary"
                disabled={transferBusy}
                onClick={() => setTransferRow(null)}
              >
                Cancel
              </Button>
              <Button
                disabled={
                  transferBusy ||
                  !targetId ||
                  targets.loading ||
                  !!targets.error
                }
                onClick={() => void transfer()}
              >
                Transfer student
              </Button>
            </>
          }
        >
          {targets.error ? (
            <ErrorState error={targets.error} onRetry={targets.reload} />
          ) : (
            <Field label="Target class">
              <select
                className={fieldControlClassName}
                value={targetId}
                disabled={transferBusy || targets.loading}
                onChange={(event) => setTargetId(event.target.value)}
              >
                <option value="">Select a class</option>
                {(targets.data?.items ?? [])
                  .filter(
                    (item) =>
                      item.id !== classDetail.id &&
                      item.status !== "Completed" &&
                      item.status !== "Archived",
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {targets.data && (
            <Pagination
              page={targetPage}
              totalPages={targets.data.totalPages}
              totalCount={targets.data.totalCount}
              pageSize={20}
              onChange={(value) => {
                setTargetPage(value);
                setTargetId("");
              }}
            />
          )}
          {transferError && (
            <p role="alert" className="text-danger">
              {transferError}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
