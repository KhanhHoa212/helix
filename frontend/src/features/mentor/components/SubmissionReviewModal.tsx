import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ExternalLink, FileText } from "lucide-react";
import { Button, Field, Modal, StatusBadge } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { gradesApi } from "@/features/grades/api/gradesApi";
import type { Submission, SubmissionFile } from "@/features/submissions/types";
import type { Assignment } from "@/features/assignments/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { canPreviewFile } from "@/shared/utils/filePreview";
import { downloadFile } from "@/shared/utils/downloadFile";

export default function SubmissionReviewModal({
  submissionId,
  assignment,
  onClose,
  onSaved,
}: {
  submissionId: number;
  assignment: Assignment;
  onClose: () => void;
  onSaved: (wasReturned: boolean) => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useQuery({
    queryKey: ["submission-review", submissionId],
    queryFn: ({ signal }) => submissionsApi.get(submissionId, { signal }),
    staleTime: 0,
    gcTime: 0,
  });
  if (!detail.data || detail.isFetching || detail.isError)
    return (
      <Modal open title="Review submission" size="lg" onClose={onClose}>
        {detail.isError ? (
          <ErrorState
            error={normalizeApiError(detail.error)}
            onRetry={() => void detail.refetch()}
          />
        ) : (
          <LoadingState label="Loading submitted work…" />
        )}
      </Modal>
    );
  return (
    <ReviewForm
      key={`${detail.data.id}:${detail.data.updatedAt}:${reloadKey}`}
      submission={detail.data}
      assignment={assignment}
      onClose={onClose}
      onSaved={onSaved}
      onReload={() => {
        void detail.refetch().then((result) => {
          if (result.isSuccess) setReloadKey((key) => key + 1);
        });
      }}
    />
  );
}

function ReviewForm({
  submission,
  assignment,
  onClose,
  onSaved,
  onReload,
}: {
  submission: Submission;
  assignment: Assignment;
  onClose: () => void;
  onSaved: (wasReturned: boolean) => void;
  onReload: () => void;
}) {
  const formId = useId();
  const [score, setScore] = useState(
    submission.currentGrade ? String(submission.currentGrade.score) : "",
  );
  const [feedback, setFeedback] = useState(
    submission.currentGrade?.feedback ?? "",
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [opening, setOpening] = useState<number | null>(null);
  const [discard, setDiscard] = useState<"close" | "reload" | null>(null);
  const lock = useRef(false);
  const fileLock = useRef(false);
  const numericScore = Number(score);
  const scoreValid =
    score.trim() !== "" &&
    Number.isFinite(numericScore) &&
    numericScore >= 0 &&
    numericScore <= assignment.maxScore &&
    Math.abs(numericScore * 100 - Math.round(numericScore * 100)) < 0.000001;
  const dirty =
    score !==
      (submission.currentGrade ? String(submission.currentGrade.score) : "") ||
    feedback !== (submission.currentGrade?.feedback ?? "") ||
    reason !== "";
  const gradable = ["Submitted", "Late", "Graded", "Returned"].includes(
    submission.status,
  );
  const close = () => (dirty ? setDiscard("close") : onClose());
  async function save() {
    if (
      lock.current ||
      !gradable ||
      !scoreValid ||
      !feedback.trim() ||
      (submission.currentGrade && !reason.trim())
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await gradesApi.grade(submission.id, {
        score: numericScore,
        feedback: feedback.trim(),
        changeReason: submission.currentGrade ? reason.trim() : null,
        expectedSubmissionUpdatedAt: submission.updatedAt,
      });
      onSaved(submission.status === "Returned");
    } catch (failure) {
      const value = normalizeApiError(failure);
      setError(
        [value.message, ...Object.values(value.fieldErrors).flat()]
          .filter(Boolean)
          .join("\n"),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function openFile(file: SubmissionFile, download = false) {
    if (fileLock.current) return;
    fileLock.current = true;
    setOpening(file.id);
    setFileError("");
    const preview = download ? null : window.open("about:blank", "_blank");
    if (preview) preview.opener = null;
    try {
      if (download) {
        await downloadFile(
          (await submissionsApi.fileDownload(submission.id, file.id)).url,
          file.fileName,
        );
        return;
      }
      if (!preview)
        throw new Error("Allow pop-ups to open the submitted file.");
      const access = await submissionsApi.fileAccess(submission.id, file.id);
      preview.location.replace(access.url);
    } catch (failure) {
      preview?.close();
      setFileError(normalizeApiError(failure).message);
    } finally {
      fileLock.current = false;
      setOpening(null);
    }
  }
  return (
    <>
      <Modal
        open
        size="lg"
        title="Review submission"
        description={`${submission.studentName} · Attempt ${submission.attemptNumber}`}
        closeOnBackdrop={false}
        onClose={busy || discard ? undefined : close}
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <p className="hidden text-xs text-ink-muted sm:block">
              {submission.status === "Returned"
                ? "Corrections to this returned grade are visible to the student."
                : "Saving a grade does not return it to the student."}
            </p>
            <div className="ml-auto flex gap-2">
              <Button
                variant="secondary"
                disabled={busy || Boolean(discard)}
                onClick={close}
              >
                Close
              </Button>
              <Button
                type="submit"
                form={formId}
                isLoading={busy}
                disabled={
                  busy ||
                  !gradable ||
                  !scoreValid ||
                  !feedback.trim() ||
                  Boolean(submission.currentGrade && !reason.trim())
                }
              >
                Save grade
              </Button>
            </div>
          </div>
        }
      >
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div className="min-w-0 space-y-1">
            <p className="break-words text-pretty text-base font-semibold text-ink [overflow-wrap:anywhere]">
              {assignment.title}
            </p>
            <p className="text-sm text-ink-muted">
              {assignment.className} · Submitted{" "}
              {formatDateTime(submission.submittedAt) || "—"}
            </p>
          </div>
          <StatusBadge status={submission.status} />
        </div>
        <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <section aria-label="Submitted work" className="min-w-0 space-y-3">
              <h3 className="text-base font-semibold text-ink">
                Submitted work
              </h3>
              {submission.textResponse ? (
                <div
                  className="max-h-[420px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-muted p-4 text-sm leading-6 text-ink [overflow-wrap:anywhere]"
                  tabIndex={0}
                  aria-label="Student answers"
                >
                  {submission.textResponse}
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  No written response. Review the submitted files below.
                </p>
              )}
              {assignment.hasInteractiveExercise && (
                <Link
                  className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-brand-700 hover:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  to={`/mentor/assignments/${assignment.id}/exercise`}
                >
                  Exercise and answer keys{" "}
                  <ExternalLink size={16} aria-hidden="true" />
                </Link>
              )}
            </section>
            <section aria-label="Submitted files" className="min-w-0 space-y-3">
              <h3 className="text-base font-semibold text-ink">
                Submitted files{" "}
                <span className="font-normal text-ink-muted">
                  ({submission.files.length})
                </span>
              </h3>
              {submission.files.length ? (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {submission.files.map((file) => (
                    <li
                      key={file.id}
                      className="flex min-w-0 flex-wrap items-center gap-3 p-3"
                    >
                      <FileText
                        size={20}
                        className="shrink-0 text-brand-700"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
                          {file.fileName}
                        </p>
                        {file.fileSize != null && (
                          <p className="mt-1 text-xs text-ink-muted">
                            {Math.max(1, Math.ceil(file.fileSize / 1024))} KB
                          </p>
                        )}
                      </div>
                      <div className="flex w-full justify-end gap-2">
                        {canPreviewFile(file.fileName) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={opening !== null}
                            onClick={() => void openFile(file)}
                          >
                            View file
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={opening !== null}
                          onClick={() => void openFile(file, true)}
                        >
                          Download
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-muted">No files attached.</p>
              )}
              {fileError && (
                <p role="alert" className="text-sm text-red-700">
                  {fileError}
                </p>
              )}
            </section>
          </div>
          <form
            id={formId}
            className="min-w-0 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <h3 className="text-base font-semibold text-ink">
              {submission.currentGrade ? "Correct grade" : "Grade submission"}
            </h3>
            {submission.exerciseSuggestedScore != null && (
              <div className="rounded-xl border border-line bg-brand-50 p-3 text-sm text-brand-900">
                <strong>
                  Suggested score: {submission.exerciseSuggestedScore} /{" "}
                  {assignment.maxScore}
                </strong>
                <p className="mt-1 text-xs leading-5">
                  Automatic questions only. Review written answers before
                  entering the official score.
                </p>
              </div>
            )}
            {!gradable && (
              <p role="status" className="text-sm text-ink-muted">
                This attempt has not been submitted and cannot be graded.
              </p>
            )}
            {error && (
              <div
                role="alert"
                className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"
              >
                <p className="whitespace-pre-wrap">{error}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => (dirty ? setDiscard("reload") : onReload())}
                >
                  Reload latest submission
                </Button>
              </div>
            )}
            <fieldset
              disabled={busy || !gradable}
              className="min-w-0 space-y-4"
            >
              <Field label="Score" required>
                <input
                  type="number"
                  min="0"
                  max={assignment.maxScore}
                  step="0.01"
                  required
                  value={score}
                  onChange={(event) => setScore(event.target.value)}
                  aria-describedby={`${formId}-score-hint`}
                />
                <p
                  id={`${formId}-score-hint`}
                  className="text-xs text-ink-muted"
                >
                  0 to {assignment.maxScore} points, up to two decimal places.
                </p>
              </Field>
              <Field label="Feedback" required>
                <AutoGrowTextarea
                  rows={5}
                  required
                  value={feedback}
                  onChange={(event) => setFeedback(event.target.value)}
                />
              </Field>
              {submission.currentGrade && (
                <Field label="Correction reason" required>
                  <AutoGrowTextarea
                    rows={2}
                    required
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                  <p className="text-xs text-ink-muted">
                    Explain the correction. The previous grade remains in
                    history.
                  </p>
                </Field>
              )}
            </fieldset>
          </form>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(discard)}
        title={
          discard === "reload"
            ? "Reload latest submission?"
            : "Discard unsaved grade?"
        }
        description="Your unsaved score, feedback and correction reason will be discarded."
        confirmLabel={
          discard === "reload" ? "Discard and reload" : "Discard changes"
        }
        onCancel={() => setDiscard(null)}
        onConfirm={() => {
          const action = discard;
          setDiscard(null);
          if (action === "reload") onReload();
          else onClose();
        }}
      />
    </>
  );
}
