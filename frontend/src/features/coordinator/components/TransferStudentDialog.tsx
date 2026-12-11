import { AcademicNotice } from "@/features/coordinator/utils/academicMessage";
import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { Button, Modal, SearchField } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import type { ClassDetail } from "@/features/coordinator/types";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import { enrollmentsApi } from "@/features/enrollments/api/enrollmentsApi";
import type { ClassEnrollment } from "@/features/enrollments/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

export function classTransferUnavailableReason(
  classDetail: ClassDetail,
): string | null {
  if (
    classDetail.programStatus === "Completed" ||
    classDetail.programStatus === "Archived" ||
    classDetail.courseStatus === "Archived"
  )
    return translate("academic:classTransfer.parentClosed");
  if (classDetail.status === "Completed" || classDetail.status === "Archived")
    return translate("academic:classTransfer.classClosed");
  if (classDetail.hasDeliveryStarted || classDetail.status === "InProgress")
    return translate("academic:classTransfer.started");
  return null;
}

export function transferUnavailableReason(
  classDetail: ClassDetail,
  student: ClassEnrollment,
): string | null {
  const classReason = classTransferUnavailableReason(classDetail);
  if (classReason) return classReason;
  if (student.studentStatus !== "Active")
    return translate("academic:classTransfer.accountInactive");
  if (student.status !== "Active")
    return translate("academic:classTransfer.notEnrolled");
  return null;
}

export default function TransferStudentDialog({
  classDetail,
  student,
  onClose,
}: {
  classDetail: ClassDetail;
  student: ClassEnrollment;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const term = useDebounce(search.trim());
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AcademicError>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (!error) return;
    const frame = requestAnimationFrame(() => errorRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [error]);
  const blocked = transferUnavailableReason(classDetail, student);
  const targets = useApiResource(
    (signal) =>
      enrollmentsApi.transferTargets(
        {
          sourceClassId: classDetail.id,
          studentId: student.studentId,
          search: term || undefined,
          pageNumber: page,
          pageSize: 10,
        },
        { signal },
      ),
    [classDetail.id, student.studentId, term, page],
    {
      enabled: !blocked,
      queryKey: [
        "enrollments",
        "transfer-targets",
        classDetail.id,
        student.studentId,
        term,
        page,
      ],
    },
  );
  const lastPage = Math.max(1, targets.data?.totalPages ?? 1);
  useEffect(() => {
    if (!targets.data || targets.loading || page <= lastPage) return;
    const frame = requestAnimationFrame(() => {
      setPage(lastPage);
      setSelectedId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [targets.data, targets.loading, page, lastPage]);
  const selected = targets.data?.items.find((item) => item.id === selectedId);
  const searching = search.trim() !== term;

  const transfer = async () => {
    if (
      !selected ||
      pending.current ||
      blocked ||
      targets.error ||
      targets.refreshing ||
      searching
    )
      return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await enrollmentsApi.transfer(
        student.studentId,
        classDetail.id,
        selected.id,
      );
    } catch (cause) {
      setError(normalizeApiError(cause));
      setSelectedId(null);
      targets.reload();
      pending.current = false;
      setBusy(false);
      return;
    }
    // The write has succeeded. Cache refresh must never turn it into a failed transfer.
    toast.success(
      <AcademicNotice
        message={{
          key: "classTransfer.success",
          values: { student: student.studentName, className: selected.name },
        }}
      />,
    );
    onClose();
    void Promise.all([
      invalidateAcademicOperations(client),
      client.invalidateQueries({ queryKey: ["class-enrollments"] }),
      client.invalidateQueries({ queryKey: ["enrollments"] }),
      client.invalidateQueries({ queryKey: ["hope-school"] }),
    ]);
  };

  return (
    <Modal
      open
      title={t("academic:classTransfer.title")}
      description={t("academic:classTransfer.intro")}
      onClose={() => {
        if (!pending.current) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("academic:actions.cancel")}
          </Button>
          <Button
            disabled={
              busy ||
              !!blocked ||
              !selected ||
              targets.loading ||
              targets.refreshing ||
              !!targets.error ||
              searching
            }
            onClick={() => void transfer()}
          >
            {busy
              ? t("academic:classTransfer.transferring")
              : t("academic:classTransfer.title")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 outline-none"
          >
            {formatAcademicMessage(error)}
          </p>
        )}
        <div className="rounded-xl border border-line bg-surface-muted/60 p-3.5 text-sm">
          <p className="break-words font-semibold text-ink">
            {student.studentName}
          </p>
          <p className="break-all text-xs text-ink-muted">
            {student.studentEmail}
          </p>
          <p className="mt-2 text-ink-muted">
            {t("academic:classTransfer.from")}{" "}
            <span className="font-medium text-ink">{classDetail.name}</span>
          </p>
          <p className="text-xs text-ink-muted">
            {t("academic:classTransfer.course")} {classDetail.courseName}
          </p>
        </div>
        {blocked ? (
          <p role="status" className="text-sm text-amber-800">
            {blocked}
          </p>
        ) : (
          <>
            <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
              <SearchField
                placeholder={t("academic:classTransfer.search")}
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                  setSelectedId(null);
                }}
              />
            </fieldset>
            {targets.loading ? (
              <LoadingState label={t("academic:classTransfer.loading")} />
            ) : targets.error ? (
              <ErrorState error={targets.error} onRetry={targets.reload} />
            ) : !targets.data?.items.length ? (
              <EmptyState
                title={
                  term
                    ? t("academic:classTransfer.noMatch")
                    : t("academic:classTransfer.none")
                }
                description={
                  term
                    ? t("academic:classTransfer.noMatchHint")
                    : t("academic:classTransfer.noneHint")
                }
              />
            ) : (
              <fieldset
                disabled={busy || targets.refreshing || searching}
                className="m-0 min-w-0 space-y-2 border-0 p-0"
              >
                <legend className="mb-2 text-sm font-semibold text-ink">
                  {t("academic:classTransfer.target")}
                </legend>
                {targets.data.items.map((item) => (
                  <label
                    key={item.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors hover:border-brand-400 hover:bg-brand-50/40",
                      selectedId === item.id
                        ? "border-brand-600 bg-brand-50"
                        : "border-line bg-surface",
                    )}
                  >
                    <input
                      type="radio"
                      name="transfer-target"
                      value={item.id}
                      checked={selectedId === item.id}
                      onChange={() => setSelectedId(item.id)}
                      className="mt-1 accent-brand-700"
                    />
                    <div className="min-w-0 flex-1 text-sm">
                      <span className="flex flex-wrap items-baseline justify-between gap-1">
                        <strong className="break-words text-ink">
                          {item.name}
                        </strong>
                        <span className="text-xs font-semibold text-emerald-700">
                          {t("academic:classTransfer.seatsLeft", {
                            count: item.capacity - item.activeEnrollmentsCount,
                          })}
                        </span>
                      </span>
                      <span className="mt-1 block text-xs text-ink-muted">
                        {t("academic:classTransfer.mentor")}{" "}
                        {item.mentorName ||
                          t("academic:classSettings.state.NotAssigned")}
                      </span>
                      <span className="mt-1 block text-xs text-ink-muted">
                        {item.startDate && item.endDate
                          ? `${formatDate(item.startDate, "DD MMM YYYY")} – ${formatDate(item.endDate, "DD MMM YYYY")}`
                          : t("academic:classWorkspace.periodMissing")}
                      </span>
                      <div className="mt-1">
                        <ScheduleSummary
                          pattern={item.schedulePattern}
                          slots={item.scheduleSlots}
                        />
                      </div>
                    </div>
                  </label>
                ))}
              </fieldset>
            )}
            {!!targets.data?.totalCount && !targets.error && (
              <Pagination
                page={page}
                totalPages={lastPage}
                totalCount={targets.data.totalCount}
                pageSize={10}
                disabled={busy || targets.refreshing || searching}
                onChange={(value) => {
                  setPage(value);
                  setSelectedId(null);
                }}
                hideOnSinglePage
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
