import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type { BatchEnrollmentResult } from "@/features/enrollments/types";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { normalizeApiError } from "@/shared/api/apiError";

interface BatchEnrollModalProps {
  open: boolean;
  onClose: () => void;
  batchId: number;
  studentCount: number;
  onSuccess: (result: BatchEnrollmentResult) => void;
}

export function BatchEnrollModal({
  open,
  onClose,
  batchId,
  studentCount,
  onSuccess,
}: BatchEnrollModalProps) {
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const classesQuery = useQuery({
    queryKey: ["batch-enroll-available-classes"],
    queryFn: ({ signal }) => lookupsApi.classes({ pageSize: 100 }, { signal }),
    enabled: open,
  });

  const availableClasses = (classesQuery.data?.items ?? []).filter(
    (c) => c.status !== "Completed" && (c.status as string) !== "Archived",
  );

  const activeClassId = selectedClassId ?? availableClasses[0]?.id ?? null;
  const selectedClass = availableClasses.find((c) => c.id === activeClassId);
  const remainingSlots = selectedClass
    ? Math.max(0, selectedClass.capacity - selectedClass.activeEnrollmentsCount)
    : 0;
  const isOverCapacity = selectedClass ? studentCount > remainingSlots : false;

  function handleClose() {
    setSelectedClassId(null);
    setError(null);
    onClose();
  }

  async function handleEnroll() {
    if (!activeClassId || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const result = await enrollmentsApi.enrollBatchStudents(batchId, {
        classId: activeClassId,
      });
      onSuccess(result);
      handleClose();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setError(apiErr.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Enroll batch students into class"
      description={`Enroll ${studentCount} student${studentCount === 1 ? "" : "s"} from this import batch into an active class.`}
      onClose={submitting ? undefined : handleClose}
      footer={
        <>
          <Button variant="ghost" disabled={submitting} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            disabled={
              submitting ||
              classesQuery.isLoading ||
              !activeClassId ||
              isOverCapacity
            }
            onClick={() => void handleEnroll()}
          >
            {submitting
              ? "Enrolling…"
              : `Confirm enrollment (${studentCount} student${studentCount === 1 ? "" : "s"})`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <InlineNotice tone="danger" title="Enrollment failed">
            {error}
          </InlineNotice>
        )}

        {classesQuery.isLoading ? (
          <p className="text-sm text-ink-muted">Loading available classes…</p>
        ) : availableClasses.length === 0 ? (
          <InlineNotice tone="warning" title="No active classes available">
            There are currently no active or upcoming classes to enroll students
            into. Please create a class first.
          </InlineNotice>
        ) : (
          <>
            <Field label="Target class" required>
              <select
                value={activeClassId ?? ""}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                disabled={submitting}
                className="w-full rounded-md border border-line bg-white p-2.5 text-sm text-ink focus:border-brand-primary focus:outline-none"
              >
                {availableClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.courseName} ({c.activeEnrollmentsCount}/
                    {c.capacity} enrolled)
                  </option>
                ))}
              </select>
            </Field>

            {selectedClass && (
              <div className="space-y-2 rounded-lg border border-line bg-surface-subtle p-3.5 text-sm">
                <div className="flex items-center justify-between text-ink-muted">
                  <span>Program / Course:</span>
                  <span className="font-medium text-ink">
                    {selectedClass.programName} · {selectedClass.courseName}
                  </span>
                </div>
                <div className="flex items-center justify-between text-ink-muted">
                  <span>Assigned mentor:</span>
                  <span className="font-medium text-ink">
                    {selectedClass.mentorName || "Unassigned"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-ink-muted">
                  <span>Current occupancy:</span>
                  <span className="font-medium text-ink">
                    {selectedClass.activeEnrollmentsCount} /{" "}
                    {selectedClass.capacity} students
                  </span>
                </div>
                <div className="flex items-center justify-between text-ink-muted">
                  <span>Available seats:</span>
                  <span
                    className={`font-semibold ${
                      remainingSlots < studentCount
                        ? "text-danger"
                        : "text-success"
                    }`}
                  >
                    {remainingSlots} seats remaining
                  </span>
                </div>

                {isOverCapacity ? (
                  <div className="mt-2 flex items-start gap-2 rounded bg-danger/10 p-2.5 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Class capacity exceeded! Only {remainingSlots} seat(s)
                      available, but this batch has {studentCount} student(s) to
                      enroll. Please select another class with sufficient
                      capacity or increase this class&apos;s capacity.
                    </span>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2 rounded bg-success/10 p-2 text-xs text-success">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Capacity verified: Sufficient space available for all{" "}
                      {studentCount} student(s).
                    </span>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

