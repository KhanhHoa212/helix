import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Download, ExternalLink, Eye } from "lucide-react";
import { Button, Field, Modal, StatusBadge } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { gradesApi } from "@/features/grades/api/gradesApi";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import type { Submission, SubmissionFile } from "@/features/submissions/types";
import type { Assignment } from "@/features/assignments/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { canPreviewFile } from "@/shared/utils/filePreview";
import { downloadFile } from "@/shared/utils/downloadFile";
import { MentorEssayGradingPanel } from "@/features/mentor/components/MentorEssayGradingPanel";

function getFileExtensionBadge(fileName: string) {
  const ext = fileName.split(".").pop()?.toUpperCase() || "FILE";
  switch (ext) {
    case "PDF":
      return { label: "PDF", style: "bg-red-50 text-red-700 border-red-200" };
    case "DOC":
    case "DOCX":
      return {
        label: "DOCX",
        style: "bg-blue-50 text-blue-700 border-blue-200",
      };
    case "XLS":
    case "XLSX":
      return {
        label: "EXCEL",
        style: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "PPT":
    case "PPTX":
      return {
        label: "PPT",
        style: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "ZIP":
    case "RAR":
      return {
        label: "ZIP",
        style: "bg-purple-50 text-purple-700 border-purple-200",
      };
    case "PNG":
    case "JPG":
    case "JPEG":
      return {
        label: "IMG",
        style: "bg-teal-50 text-teal-700 border-teal-200",
      };
    default:
      return {
        label: ext.length > 5 ? "FILE" : ext,
        style: "bg-slate-50 text-slate-700 border-slate-200",
      };
  }
}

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
  const exerciseReview = useQuery({
    queryKey: ["submission-exercise-review", assignment.id],
    queryFn: ({ signal }) => exercisesApi.review(assignment.id, signal),
    enabled: Boolean(assignment.hasInteractiveExercise),
    retry: false,
  });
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
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/80 px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-100 transition shadow-2xs"
                      target="_blank"
                      rel="noopener noreferrer"
                      to={`/mentor/assignments/${assignment.id}/exercise`}
                    >
                      <span>View question answer keys & explanations</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </Link>
                  </div>
                  {exerciseReview.data?.draft?.questions?.length ? (
                    <details className="rounded-xl border border-line bg-white p-3 text-xs">
                      <summary className="cursor-pointer font-bold text-ink select-none">
                        Answer key & explanations ({exerciseReview.data.draft.questions.length} questions)
                      </summary>
                      <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                        {exerciseReview.data.draft.questions.map((q, idx) => (
                          <div
                            key={q.id}
                            className="rounded-lg border border-line/70 bg-surface-muted p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong className="text-ink">
                                Q{idx + 1}. {q.prompt}
                              </strong>
                              <span className="shrink-0 text-[11px] font-semibold text-ink-muted">
                                {q.points} pts
                              </span>
                            </div>
                            {q.acceptedAnswers.length > 0 && (
                              <p className="text-emerald-800 font-semibold">
                                Answer key: {q.acceptedAnswers.join(", ")}
                              </p>
                            )}
                            {q.explanation && (
                              <p className="text-ink-muted italic">
                                Explanation: {q.explanation}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </div>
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
                  {submission.files.map((file) => {
                    const badge = getFileExtensionBadge(file.fileName);
                    return (
                      <li
                        key={file.id}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-3 hover:bg-slate-50/60 transition"
                      >
                        <div className="flex min-w-0 items-center gap-2.5 flex-1">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0 ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium text-ink [overflow-wrap:anywhere] truncate">
                              {file.fileName}
                            </p>
                            {file.fileSize != null && (
                              <p className="mt-0.5 text-xs text-ink-muted">
                                {Math.max(1, Math.ceil(file.fileSize / 1024))}{" "}
                                KB
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex w-full justify-end items-center gap-1.5 shrink-0">
                          {canPreviewFile(file.fileName) && (
                            <Button
                              size="sm"
                              variant="light"
                              icon={Eye}
                              disabled={opening !== null}
                              onClick={() => void openFile(file)}
                              title="View file in a new tab"
                              className="h-8 px-2 text-xs text-brand-700"
                            >
                              View file
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Download}
                            disabled={opening !== null}
                            onClick={() => void openFile(file, true)}
                            title="Download file"
                            className="h-8 px-2 text-xs text-slate-600 hover:text-brand-700"
                          >
                            Download
                          </Button>
                        </div>
                      </li>
                    );
                  })}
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
            {(() => {
              const questions = exerciseReview.data?.draft?.questions ?? [];
              const hasEssayQuestions = questions.some((q) => q.kind === "Essay");
              const hasManualQuestions = questions.some(
                (q) => q.kind === "Essay" || q.kind === "FillBlank",
              );

              return (
                <>
                  {assignment.hasInteractiveExercise && hasEssayQuestions && (
                    <MentorEssayGradingPanel
                      submissionId={submission.id}
                      onApplyScore={(val) => setScore(String(val))}
                      onAppendFeedback={(text) =>
                        setFeedback((prev) => (prev ? `${prev}\n\n${text}` : text))
                      }
                    />
                  )}
                  {submission.exerciseSuggestedScore != null && (
                    <div className="rounded-xl border border-line bg-brand-50 p-3 text-sm text-brand-900">
                      <strong>
                        Suggested score: {submission.exerciseSuggestedScore} /{" "}
                        {assignment.maxScore}
                      </strong>
                      <p className="mt-1 text-xs leading-5">
                        {!exerciseReview.data
                          ? "Review submitted answers before entering the official score."
                          : hasEssayQuestions
                            ? "Includes auto-graded items and provisional AI essay scoring. Review written answers before entering the official score."
                            : hasManualQuestions
                              ? "Automatic questions only. Review written answers before entering the official score."
                              : "Auto-graded total for objective questions. Confirm before saving the official grade."}
                      </p>
                    </div>
                  )}
                </>
              );
            })()}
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
