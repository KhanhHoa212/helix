import { useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { controlClass } from "../editor/AuthoringFields";
import type { CatalogBankType } from "../types/catalog";

export interface FastApproveConfirmDialogProps {
  open: boolean;
  bankType: CatalogBankType;
  totalSelectedCount: number;
  cleanCount: number;
  warningCount: number;
  blockedCount?: number;
  blockedItems?: Array<{
    id: string;
    title: string;
    reasons: string[];
    canEdit?: boolean;
    duplicateId?: string;
    canDiscard?: boolean;
    discardLabelKey?:
      | "assessments:reviewCheck.discardDuplicate"
      | "assessments:reviewCheck.removeBlockedFromBatch";
  }>;
  warningItems?: Array<{
    id: string;
    title: string;
    reasons: Array<{ text: string; evidence?: string }>;
  }>;
  pendingCount?: number;
  failedItems?: Array<{ id: string; title: string; reason: string }>;
  onRetryChecks?: () => void;
  onEditBlocked?: (id: string) => void;
  onDiscardBlocked?: (id: string) => void;
  onViewDuplicate?: (duplicateId: string) => void;
  isSubmitting?: boolean;
  isChecking?: boolean;
  preview?: boolean;
  singleItemSummary?: {
    title: string;
    targetCefr?: string | null;
    skillCode?: string;
  } | null;
  onClose: () => void;
  onConfirm: (options: {
    onlyZeroWarningItems: boolean;
    placementTargetEligibility: "Eligible";
    reviewComment: string;
  }) => void | Promise<void>;
}

export function FastApproveConfirmDialog({
  open,
  bankType,
  totalSelectedCount,
  cleanCount,
  warningCount,
  blockedCount = 0,
  blockedItems = [],
  warningItems = [],
  pendingCount = 0,
  failedItems = [],
  onRetryChecks,
  onEditBlocked,
  onDiscardBlocked,
  onViewDuplicate,
  isSubmitting = false,
  isChecking = false,
  preview = true,
  singleItemSummary,
  onClose,
  onConfirm,
}: FastApproveConfirmDialogProps) {
  const { t } = useTranslation();
  const [onlyClean, setOnlyClean] = useState(true);
  const [acknowledged, setAcknowledged] = useState(false);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const locked = useRef(false);
  const busy = pending || isSubmitting;
  const count =
    totalSelectedCount > 1 && onlyClean
      ? cleanCount
      : cleanCount + warningCount;
  const needsNote =
    !preview && warningCount > 0 && (totalSelectedCount === 1 || !onlyClean);
  const completedCount = Math.max(0, totalSelectedCount - pendingCount);
  const progressPercent =
    totalSelectedCount > 0
      ? Math.min(100, Math.round((completedCount / totalSelectedCount) * 100))
      : 0;
  return (
    <Modal
      open={open}
      title={t("assessments:authoring.approveTitle")}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            disabled={
              !acknowledged ||
              count === 0 ||
              busy ||
              (needsNote && !note.trim())
            }
            isLoading={busy}
            onClick={async () => {
              if (locked.current) return;
              locked.current = true;
              setPending(true);
              setError(false);
              try {
                await onConfirm({
                  onlyZeroWarningItems: totalSelectedCount > 1 && onlyClean,
                  placementTargetEligibility: "Eligible",
                  reviewComment: note,
                });
              } catch {
                setError(true);
              } finally {
                locked.current = false;
                setPending(false);
              }
            }}
          >
            {count === 0 && isChecking
              ? t("assessments:reviewCheck.checkingButton")
              : count === 0
                ? t("assessments:reviewCheck.notReadyButton")
                : t("assessments:authoring.confirmReviewCount", { count })}
          </Button>
        </>
      }
    >
      <fieldset
        disabled={busy}
        className="min-w-0 space-y-4 text-sm leading-6 text-slate-700"
      >
        {preview && (
          <p className="rounded-lg bg-indigo-50 p-3 text-indigo-800">
            {t("assessments:authoring.previewNotice")}
          </p>
        )}
        {(isChecking || pendingCount > 0) && (
          <div
            role="status"
            className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sky-900"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span>
                {t(
                  isChecking
                    ? "assessments:reviewCheck.progress"
                    : "assessments:reviewCheck.pending",
                  {
                    completed: completedCount,
                    total: totalSelectedCount,
                    count: pendingCount,
                  },
                )}
              </span>
              {totalSelectedCount > 1 && <span>{progressPercent}%</span>}
            </div>
            {totalSelectedCount > 1 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-sky-200/70">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
          </div>
        )}
        <p>{t("assessments:authoring.reviewDescription")}</p>
        <p className="font-medium" role="status">
          {t("assessments:authoring.reviewCounts", {
            ready: cleanCount + warningCount,
            warnings: warningCount,
            blocked: blockedCount,
          })}
          {failedItems.length > 0 && (
            <span>
              {" · "}
              {t("assessments:reviewCheck.failedCount", {
                count: failedItems.length,
              })}
            </span>
          )}
        </p>
        {blockedCount > 0 && (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <p>
              {t(
                totalSelectedCount === 1
                  ? "assessments:authoring.reviewBlockedSingle"
                  : "assessments:authoring.reviewBlocked",
              )}
            </p>
            <ul className="space-y-3">
              {blockedItems.map((entry) => (
                <li
                  key={entry.id}
                  className="space-y-1.5 break-words rounded-md border border-amber-200/70 bg-white/70 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{entry.title}</p>
                    {entry.duplicateId && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        {t("assessments:reviewCheck.duplicateRef", {
                          id: entry.duplicateId,
                        })}
                      </span>
                    )}
                  </div>
                  <ul className="list-disc pl-5 text-xs leading-5">
                    {entry.reasons.map((reason, index) => (
                      <li key={`${index}:${reason}`}>{reason}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    {entry.canEdit && onEditBlocked && (
                      <button
                        type="button"
                        className="font-semibold text-sky-800 underline hover:text-sky-950"
                        onClick={() => onEditBlocked(entry.id)}
                      >
                        {t("assessments:authoring.reviewEditBlocked")}
                      </button>
                    )}
                    {entry.duplicateId && onViewDuplicate && (
                      <button
                        type="button"
                        className="font-semibold text-indigo-700 underline hover:text-indigo-900"
                        onClick={() => onViewDuplicate(entry.duplicateId!)}
                      >
                        {t("assessments:reviewCheck.viewDuplicate", {
                          id: entry.duplicateId,
                        })}
                      </button>
                    )}
                    {entry.canDiscard && onDiscardBlocked && (
                      <button
                        type="button"
                        className="font-semibold text-rose-700 underline hover:text-rose-900"
                        onClick={() => onDiscardBlocked(entry.id)}
                      >
                        {t(
                          entry.discardLabelKey ??
                            "assessments:reviewCheck.discardDuplicate",
                        )}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {failedItems.length > 0 && (
          <section
            className="space-y-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-950"
            aria-label={t("assessments:reviewCheck.failedTitle")}
          >
            <p className="font-semibold">
              {t("assessments:reviewCheck.failedTitle")}
            </p>
            <p>{t("assessments:reviewCheck.failedHelp")}</p>
            <ul className="space-y-3">
              {failedItems.map((item) => (
                <li key={item.id} className="break-words">
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm">{item.reason}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {(failedItems.length > 0 || pendingCount > 0) &&
          onRetryChecks &&
          !isChecking && (
            <Button
              variant="outline"
              onClick={() => {
                setAcknowledged(false);
                setError(false);
                onRetryChecks();
              }}
              disabled={busy}
            >
              {t("assessments:reviewCheck.retry")}
            </Button>
          )}
        {!isChecking && cleanCount + warningCount === 0 && (
          <p className="text-sm text-slate-600">
            {t("assessments:reviewCheck.noReady")}
          </p>
        )}
        {singleItemSummary &&
          blockedCount === 0 &&
          failedItems.length === 0 && (
            <p className="break-words rounded-lg border border-slate-200 p-3 font-medium">
              {singleItemSummary.title}
            </p>
          )}
        {cleanCount + warningCount > 0 && (
          <>
            {bankType === "Placement" && (
              <p>{t("assessments:live.approvedUsable")}</p>
            )}
            {warningCount > 0 && (
              <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
                {t("assessments:authoring.reviewWarnings")}
              </p>
            )}
            {warningItems.length > 0 && (
              <ul className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
                {warningItems.map((item) => (
                  <li key={item.id} className="space-y-1 break-words">
                    <p className="font-semibold">{item.title}</p>
                    <ul className="list-disc space-y-1 pl-5 text-xs leading-5">
                      {item.reasons.map((reason, index) => (
                        <li key={index}>
                          {reason.text}
                          {reason.evidence && (
                            <p className="mt-1 whitespace-pre-wrap text-slate-600">
                              {reason.evidence}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
            {totalSelectedCount > 1 && warningCount > 0 && (
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={onlyClean}
                  onChange={(e) => setOnlyClean(e.target.checked)}
                />
                <span>
                  {t("assessments:authoring.onlyClean", { count: cleanCount })}
                </span>
              </label>
            )}
            <label
              className="block font-semibold"
              htmlFor="preview-review-note"
            >
              {t(
                needsNote
                  ? "assessments:reviewCheck.requiredNote"
                  : "assessments:authoring.reviewNote",
              )}
            </label>
            <textarea
              className={`${controlClass} h-24 py-2 font-normal`}
              id="preview-review-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required={needsNote}
              maxLength={4000}
            />
            {needsNote && (
              <p className="text-xs text-amber-800">
                {t("assessments:live.warningNoteRequired")}
              </p>
            )}
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              <span>{t("assessments:authoring.acknowledge")}</span>
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-red-700">
            {t("assessments:authoring.saveError")}
          </p>
        )}
      </fieldset>
    </Modal>
  );
}
