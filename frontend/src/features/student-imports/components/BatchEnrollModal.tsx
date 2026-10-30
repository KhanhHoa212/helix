import type { ApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatStatusLabel } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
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
import Pagination from "@/components/common/Pagination";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type { BatchEnrollmentResult } from "@/features/enrollments/types";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

interface BatchEnrollModalProps {
  open: boolean;
  onClose: () => void;
  batchId: number;
  initialClassId?: number;
  onSuccess: (result: BatchEnrollmentResult) => void;
}

export function BatchEnrollModal({
  open,
  onClose,
  batchId,
  initialClassId,
  onSuccess,
}: BatchEnrollModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedClassId, setSelectedClassId] = useState<number | null>(
    initialClassId ?? null,
  );
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const classesQuery = useQuery({
    queryKey: ["coordinator", "enrollments", "available-classes", page, search],
    queryFn: ({ signal }) =>
      lookupsApi.classes(
        { pageNumber: page, pageSize: 20, search: search.trim() || undefined },
        { signal },
      ),
    enabled: open,
  });

  const availableClasses = (classesQuery.data?.items ?? []).filter(
    (c) => c.status !== "Completed" && (c.status as string) !== "Archived",
  );

  const activeClassId = selectedClassId;
  const directoryClass = availableClasses.find((c) => c.id === activeClassId);
  const preview = useQuery({
    queryKey: [
      "coordinator",
      "enrollments",
      "batch-preview",
      batchId,
      activeClassId,
    ],
    queryFn: ({ signal }) =>
      enrollmentsApi.previewBatch(batchId, activeClassId!, { signal }),
    enabled: open && activeClassId !== null,
    staleTime: 0,
  });
  const studentCount = preview.data?.toEnrollCount ?? 0;
  const selectedClass =
    directoryClass && preview.data
      ? {
          ...directoryClass,
          activeEnrollmentsCount: preview.data.activeCount,
          capacity: preview.data.capacity,
        }
      : directoryClass;

  const remainingSlots = selectedClass
    ? Math.max(0, selectedClass.capacity - selectedClass.activeEnrollmentsCount)
    : 0;

  const isOverCapacity = preview.data
    ? preview.data.activeCount + studentCount > preview.data.capacity
    : false;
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
    setSelectedClassId(initialClassId ?? null);
    setError(null);
    onClose();
  }

  async function handleEnroll() {
    if (
      !activeClassId ||
      submitting ||
      !preview.data?.canEnroll ||
      preview.isFetching
    )
      return;
    setSubmitting(true);
    setError(null);

    try {
      const result = await enrollmentsApi.enrollBatchStudents(batchId, {
        classId: activeClassId,
        expectedPreviewVersion: preview.data.version,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["coordinator"] }),
        queryClient.invalidateQueries({ queryKey: ["class-enrollments"] }),
        queryClient.invalidateQueries({
          queryKey: ["coordinator", "enrollments"],
        }),
        queryClient.invalidateQueries({ queryKey: ["hope-school"] }),
      ]);
      onSuccess(result);
      handleClose();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setError(apiErr);
      void preview.refetch();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={t("imports:enrollTitle")}
      description={t("imports:enrollIntro")}
      onClose={submitting ? undefined : handleClose}
      footer={
        <>
          <Button variant="ghost" disabled={submitting} onClick={handleClose}>
            {t("imports:cancel")}
          </Button>
          <Button
            variant="primary"
            disabled={
              submitting ||
              classesQuery.isLoading ||
              classesQuery.isError ||
              !activeClassId ||
              preview.isFetching ||
              preview.isError ||
              !preview.data?.canEnroll ||
              isOverCapacity
            }
            onClick={() => void handleEnroll()}
          >
            {submitting ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t("imports:enrolling")}</span>
              </span>
            ) : preview.isFetching ? (
              t("imports:reviewingCandidates")
            ) : (
              t("imports:confirmEnroll", { count: studentCount })
            )}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t("imports:searchClasses")}>
          <input
            value={search}
            disabled={submitting}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={t("imports:searchClassesHint")}
          />
        </Field>
        {classesQuery.data && (
          <Pagination
            page={page}
            totalPages={classesQuery.data.totalPages}
            totalCount={classesQuery.data.totalCount}
            pageSize={20}
            onChange={setPage}
            disabled={classesQuery.isFetching || submitting}
            hideOnSinglePage
          />
        )}
        {activeClassId && preview.isError && (
          <ErrorState
            error={normalizeApiError(preview.error)}
            onRetry={() => void preview.refetch()}
          />
        )}
        {activeClassId && preview.data && !preview.isError && (
          <InlineNotice
            tone={preview.data.canEnroll ? "info" : "warning"}
            title={t("imports:previewTitle")}
          >
            {t("imports:previewCounts", {
              eligible: formatNumber(preview.data.candidateCount),
              existing: formatNumber(preview.data.alreadyEnrolledCount),
              adding: formatNumber(preview.data.toEnrollCount),
            })}
            {preview.data.blockedReason && <p>{preview.data.blockedReason}</p>}
          </InlineNotice>
        )}
        {error && (
          <InlineNotice tone="danger" title={t("imports:enrollFailed")}>
            {getErrorMessage(error)}
          </InlineNotice>
        )}

        {classesQuery.isLoading ? (
          <div className="flex items-center justify-center py-8 text-xs text-ink-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-brand-600" />
            <span>{t("imports:loadingClasses")}</span>
          </div>
        ) : classesQuery.isError ? (
          <ErrorState
            error={normalizeApiError(classesQuery.error)}
            onRetry={() => void classesQuery.refetch()}
          />
        ) : availableClasses.length === 0 && !activeClassId ? (
          <InlineNotice tone="warning" title={t("imports:noEligibleClasses")}>
            {t("imports:noEligibleHelp")}
          </InlineNotice>
        ) : (
          <>
            <Field label={t("imports:chooseDestination")} required>
              <select
                value={activeClassId ?? ""}
                onChange={(e) =>
                  setSelectedClassId(
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
                disabled={submitting}
                className="w-full rounded-xl border border-line bg-white p-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none"
              >
                <option value="">{t("imports:selectDestination")}</option>
                {activeClassId &&
                  !availableClasses.some((c) => c.id === activeClassId) && (
                    <option value={activeClassId}>
                      {t("imports:selectedClass", {
                        name:
                          preview.data?.className ??
                          t("imports:classId", { id: activeClassId }),
                      })}
                    </option>
                  )}
                {availableClasses.map((c) => {
                  const rem = Math.max(
                    0,
                    c.capacity - c.activeEnrollmentsCount,
                  );
                  return (
                    <option key={c.id} value={c.id}>
                      {t("imports:destinationOption", {
                        name: c.name,
                        course: c.courseName,
                        remaining: formatNumber(rem),
                        capacity: formatNumber(c.capacity),
                      })}
                    </option>
                  );
                })}
              </select>
            </Field>

            {selectedClass &&
              preview.data &&
              !preview.isFetching &&
              !preview.isError && (
                <div className="space-y-3.5 rounded-2xl border border-line bg-surface-2 p-4 text-xs">
                  {/* Class Details Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                        <BookOpen className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-ink">
                          {selectedClass.name}
                        </h4>
                        <p className="text-[11px] text-ink-subtle">
                          {selectedClass.programName} ·{" "}
                          {selectedClass.courseName}
                        </p>
                      </div>
                    </div>

                    <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-800">
                      {formatStatusLabel(selectedClass.status)}
                    </span>
                  </div>

                  {/* Mentor Info */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-ink-muted">
                    <span className="flex items-center gap-1.5">
                      <GraduationCap className="h-3.5 w-3.5 text-ink-subtle" />
                      <span>{t("imports:assignedMentor")}</span>
                    </span>
                    <span className="font-semibold text-ink">
                      {selectedClass.mentorName || t("imports:unassigned")}
                    </span>
                  </div>

                  {/* Occupancy and Capacity Progress Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-ink-muted">
                        <Users className="h-3.5 w-3.5 text-ink-subtle" />
                        <span>{t("imports:occupancy")}</span>
                      </span>
                      <span className="font-bold text-ink">
                        {t("imports:occupancyCount", {
                          active: formatNumber(
                            selectedClass.activeEnrollmentsCount,
                          ),
                          capacity: formatNumber(selectedClass.capacity),
                          percent: formatNumber(currentPercentage),
                        })}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-ink-muted">
                      {t("imports:openSeats")}
                    </span>
                    <span
                      className={cn(
                        "font-bold",
                        isOverCapacity ? "text-rose-700" : "text-emerald-700",
                      )}
                    >
                      {t("imports:seatsAvailable", { count: remainingSlots })}
                    </span>
                  </div>

                  {/* Status Notice */}
                  {isOverCapacity ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <strong className="block font-semibold">
                          {t("imports:overCapacityTitle")}
                        </strong>
                        <span>
                          {t("imports:overCapacityHelp", {
                            seats: formatNumber(remainingSlots),
                            students: formatNumber(studentCount),
                          })}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-800">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <strong className="block font-semibold">
                          {t("imports:capacityVerified")}
                        </strong>
                        <span>
                          {t("imports:capacityHelp", {
                            students: formatNumber(studentCount),
                            remaining: formatNumber(
                              Math.max(0, remainingSlots - studentCount),
                            ),
                          })}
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
