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
  }>;
  warningItems?: Array<{
    id: string;
    title: string;
    reasons: Array<{ text: string; evidence?: string }>;
  }>;
  onEditBlocked?: (id: string) => void;
  isSubmitting?: boolean;
  isChecking?: boolean;
  preview?: boolean;
  singleItemSummary?: {
    title: string;
    targetCefr?: string | null;
    skillCode?: string;
    groupName?: string;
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
  onEditBlocked,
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
              isChecking ||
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
            {t("assessments:authoring.confirmReviewCount", { count })}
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
        {isChecking && <p role="status">{t("assessments:live.checking")}</p>}
        <p>{t("assessments:authoring.reviewDescription")}</p>
        <p className="font-medium" role="status">
          {t("assessments:authoring.reviewCounts", {
            ready: cleanCount + warningCount,
            warnings: warningCount,
            blocked: blockedCount,
          })}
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
                <li key={entry.id} className="space-y-1 break-words">
                  <p className="font-semibold">{entry.title}</p>
                  <ul className="list-disc pl-5 text-xs leading-5">
                    {entry.reasons.map((reason, index) => (
                      <li key={`${index}:${reason}`}>{reason}</li>
                    ))}
                  </ul>
                  {entry.canEdit && onEditBlocked && (
                    <button
                      type="button"
                      className="font-semibold text-sky-800 underline"
                      onClick={() => onEditBlocked(entry.id)}
                    >
                      {t("assessments:authoring.reviewEditBlocked")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {singleItemSummary && (
          <p className="break-words rounded-lg border border-slate-200 p-3 font-medium">
            {singleItemSummary.title}
          </p>
        )}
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
        <label className="block font-semibold" htmlFor="preview-review-note">
          {t("assessments:authoring.reviewNote")}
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
        {error && (
          <p role="alert" className="text-red-700">
            {t("assessments:authoring.saveError")}
          </p>
        )}
      </fieldset>
    </Modal>
  );
}
