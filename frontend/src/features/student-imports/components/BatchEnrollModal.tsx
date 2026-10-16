import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Users,
  GraduationCap,
  Loader2,
  BookOpen,
} from "lucide-react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type { BatchEnrollmentResult } from "@/features/enrollments/types";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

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
  const queryClient = useQueryClient();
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
  const projectedOccupancy = selectedClass
    ? selectedClass.activeEnrollmentsCount + studentCount
    : 0;
  const projectedPercentage = selectedClass
    ? Math.min(
        100,
        Math.round((projectedOccupancy / selectedClass.capacity) * 100),
      )
    : 0;
  const currentPercentage = selectedClass
    ? Math.min(
        100,
        Math.round(
          (selectedClass.activeEnrollmentsCount / selectedClass.capacity) * 100,
        ),
      )
    : 0;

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["coordinator"] }),
        queryClient.invalidateQueries({ queryKey: ["class-enrollments"] }),
        queryClient.invalidateQueries({
          queryKey: ["batch-enroll-available-classes"],
        }),
        queryClient.invalidateQueries({ queryKey: ["hope-school"] }),
      ]);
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
      title="Enroll Batch Students into Class"
      description={`Allocate ${studentCount} candidate student${studentCount === 1 ? "" : "s"} from this import batch into an active classroom.`}
      onClose={submitting ? undefined : handleClose}
      footer={
        <>
          <Button variant="ghost" disabled={submitting} onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={
              submitting ||
              classesQuery.isLoading ||
              classesQuery.isError ||
              !activeClassId ||
              isOverCapacity
            }
            onClick={() => void handleEnroll()}
          >
            {submitting ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Enrolling students…</span>
              </span>
            ) : (
              `Confirm Enrollment (${studentCount} student${studentCount === 1 ? "" : "s"})`
            )}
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
          <div className="flex items-center justify-center py-8 text-xs text-ink-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand-600" />
            <span>Loading active classes…</span>
          </div>
        ) : classesQuery.isError ? (
          <ErrorState
            error={normalizeApiError(classesQuery.error)}
            onRetry={() => void classesQuery.refetch()}
          />
        ) : availableClasses.length === 0 ? (
          <InlineNotice tone="warning" title="No active classes found">
            There are currently no active or upcoming classes available to
            enroll students into. Please create or activate a class first.
          </InlineNotice>
        ) : (
          <>
            <Field label="Choose Destination Class" required>
              <select
                value={activeClassId ?? ""}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                disabled={submitting}
                className="w-full rounded-xl border border-line bg-white p-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
              >
                {availableClasses.map((c) => {
                  const rem = Math.max(
                    0,
                    c.capacity - c.activeEnrollmentsCount,
                  );
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.courseName} ({rem} seats left of{" "}
                      {c.capacity})
                    </option>
                  );
                })}
              </select>
            </Field>

            {selectedClass && (
              <div className="space-y-3.5 rounded-2xl border border-line bg-surface-2 p-4 text-xs">
                {/* Class Details Card Header */}
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <BookOpen className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-ink">
                        {selectedClass.name}
                      </h4>
                      <p className="text-[11px] text-ink-subtle">
                        {selectedClass.programName} · {selectedClass.courseName}
                      </p>
                    </div>
                  </div>

                  <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800">
                    {selectedClass.status}
                  </span>
                </div>

                {/* Mentor Info */}
                <div className="flex items-center justify-between text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <GraduationCap className="h-3.5 w-3.5 text-ink-subtle" />
                    <span>Assigned Mentor:</span>
                  </span>
                  <span className="font-semibold text-ink">
                    {selectedClass.mentorName || "Unassigned"}
                  </span>
                </div>

                {/* Occupancy and Capacity Progress Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-ink-muted">
                      <Users className="h-3.5 w-3.5 text-ink-subtle" />
                      <span>Class Occupancy:</span>
                    </span>
                    <span className="font-bold text-ink">
                      {selectedClass.activeEnrollmentsCount} /{" "}
                      {selectedClass.capacity} students ({currentPercentage}%)
                    </span>
                  </div>

                  {/* Visual Progress Bar */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={cn(
                        "h-full transition-all duration-300",
                        isOverCapacity
                          ? "bg-rose-500"
                          : projectedPercentage > 85
                            ? "bg-amber-500"
                            : "bg-emerald-500",
                      )}
                      style={{
                        width: `${Math.min(100, isOverCapacity ? 100 : projectedPercentage)}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Seat availability analysis */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-ink-muted">Remaining Open Seats:</span>
                  <span
                    className={cn(
                      "font-bold",
                      isOverCapacity ? "text-rose-700" : "text-emerald-700",
                    )}
                  >
                    {remainingSlots} seats available
                  </span>
                </div>

                {/* Status Notice */}
                {isOverCapacity ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div>
                      <strong className="block font-semibold">
                        Capacity Exceeded!
                      </strong>
                      <span>
                        This class only has {remainingSlots} open seat(s), but
                        you are trying to enroll {studentCount} student(s).
                        Please choose another class or expand this class&apos;s
                        capacity.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <strong className="block font-semibold">
                        Capacity Verified
                      </strong>
                      <span>
                        Sufficient capacity available. After enrolling{" "}
                        {studentCount} student(s),{" "}
                        {Math.max(0, remainingSlots - studentCount)} seat(s)
                        will remain.
                      </span>
                    </div>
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
