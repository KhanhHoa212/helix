import { formatMentorMessage, mentorText } from "@/features/mentor/i18n";
import { SubmissionComments } from "@/features/grades/components/SubmissionComments";

import type { UiError } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";

import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Download, ExternalLink, Eye } from "lucide-react";
import { toast as notify } from "@/shared/utils/toast";
import { Button, Field, Modal, StatusBadge } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { gradesApi } from "@/features/grades/api/gradesApi";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import type {
  Submission,
  SubmissionFile,
  SubmissionAiFeedback,
  SubmissionExerciseReview,
  ReleasedEssayQuestionFeedback,
  EssayQuestionResult,
} from "@/features/submissions/types";
import type { Assignment } from "@/features/assignments/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { canPreviewFile } from "@/shared/utils/filePreview";
import { downloadFile } from "@/shared/utils/downloadFile";
import { MentorEssayGradingPanel } from "@/features/mentor/components/MentorEssayGradingPanel";
import {
  MentorWritingReviewView,
  parseUnifiedFeedback,
} from "@/features/mentor/components/MentorWritingReviewView";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";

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
        style: "bg-sky-50 text-sky-700 border-sky-200",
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
  useTranslation("mentor");
  const [reloadKey, setReloadKey] = useState(0);
  const detail = useQuery({
    queryKey: ["submission-review", submissionId],
    queryFn: ({ signal }) => submissionsApi.get(submissionId, { signal }),
    staleTime: 0,
    gcTime: 0,
  });
  if (!detail.data || detail.isFetching || detail.isError)
    return (
      <Modal
        open
        title={mentorText("reviewSubmission")}
        size="lg"
        onClose={onClose}
      >
        {detail.isError ? (
          <ErrorState
            error={normalizeApiError(detail.error)}
            onRetry={() => void detail.refetch()}
          />
        ) : (
          <LoadingState label={mentorText("loadingSubmittedWork")} />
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
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const formId = useId();

  const exerciseReview = useQuery({
    queryKey: ["submission-exercise-review", assignment.id],
    queryFn: ({ signal }) => exercisesApi.review(assignment.id, signal),
    enabled: Boolean(assignment.hasInteractiveExercise),
    retry: false,
  });

  const questions = exerciseReview.data?.draft?.questions ?? [];
  const hasEssayQuestions = questions.some((q) => q.kind === "Essay");
  const isWritingSubmission = assignment.hasInteractiveExercise
    ? hasEssayQuestions
    : Boolean(submission.textResponse?.trim());

  const submissionExerciseReview = useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-student-review", submission.id],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(submission.id, signal),
    enabled: Boolean(assignment.hasInteractiveExercise && hasEssayQuestions),
    retry: 1,
  });

  const [isAiPollingLong, setIsAiPollingLong] = useState(false);
  const [isReEvaluating, setIsReEvaluating] = useState(false);
  const pollCountRef = useRef(0);

  const aiFeedbackQuery = useQuery<SubmissionAiFeedback>({
    queryKey: ["submission-ai-feedback", submission.id],
    queryFn: ({ signal }) => {
      pollCountRef.current += 1;
      if (pollCountRef.current >= 20) {
        setIsAiPollingLong(true);
      }
      return submissionAiFeedbackApi.getAiFeedback(submission.id, signal);
    },
    enabled: Boolean(assignment.hasInteractiveExercise && hasEssayQuestions),
    retry: (failureCount, err) => {
      const apiErr = normalizeApiError(err);
      return apiErr.status !== 404 && failureCount < 1;
    },
    refetchInterval: (query) => {
      if (pollCountRef.current >= 20) return false;
      const status = query.state.data?.generationStatus;
      return status === "Pending" || status === "Processing" ? 3000 : false;
    },
  });

  const [score, setScore] = useState(
    submission.currentGrade ? String(submission.currentGrade.score) : "",
  );
  const [feedback, setFeedback] = useState(
    submission.currentGrade?.feedback ?? "",
  );
  const [baselineFeedback, setBaselineFeedback] = useState(
    submission.currentGrade?.feedback ?? "",
  );
  const [reason, setReason] = useState("");
  const [commentDirty, setCommentDirty] = useState(false);
  const [commentPosting, setCommentPosting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiError | string>("");
  const [fileError, setFileError] = useState<UiError | string>("");
  const [opening, setOpening] = useState<number | null>(null);
  const [discard, setDiscard] = useState<"close" | "reload" | null>(null);
  const lock = useRef(false);
  const fileLock = useRef(false);

  const handleReEvaluate = async () => {
    if (isReEvaluating) return;
    setIsReEvaluating(true);
    try {
      const updated = await submissionAiFeedbackApi.reEvaluate(
        submission.id,
        "vi",
      );
      pollCountRef.current = 0;
      setIsAiPollingLong(false);
      queryClient.setQueryData(
        ["submission-ai-feedback", submission.id],
        updated,
      );
      if (!submission.currentGrade?.feedback?.trim()) {
        setFeedback("");
        setBaselineFeedback("");
      }
      void aiFeedbackQuery.refetch();
      notify.success(t("aiFeedback.reEvalStarted"));
    } catch (failure) {
      notify.error(normalizeApiError(failure).message);
    } finally {
      setIsReEvaluating(false);
    }
  };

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
    feedback !== baselineFeedback ||
    reason !== "" ||
    commentDirty;
  const gradable = ["Submitted", "Late", "Graded", "Returned"].includes(
    submission.status,
  );
  const close = () => (dirty ? setDiscard("close") : onClose());

  async function save(returnToStudent = isWritingSubmission) {
    const unchangedExistingGrade =
      Boolean(submission.currentGrade) &&
      submission.status === "Graded" &&
      score === String(submission.currentGrade!.score) &&
      feedback.trim() === submission.currentGrade!.feedback.trim();
    const requiresReason =
      Boolean(submission.currentGrade) &&
      (submission.status === "Returned" || !unchangedExistingGrade);

    if (
      lock.current ||
      !gradable ||
      !scoreValid ||
      !feedback.trim() ||
      (requiresReason && !reason.trim())
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!unchangedExistingGrade) {
        await gradesApi.grade(submission.id, {
          score: numericScore,
          feedback: feedback.trim(),
          changeReason: submission.currentGrade ? reason.trim() : null,
          expectedSubmissionUpdatedAt: submission.updatedAt,
        });
      }

      // This save already notifies the student when it returns the result or revises a returned
      // grade, so the AI release must not send a second notification.
      const gradeNotifiesStudent =
        (returnToStudent && submission.status !== "Returned") ||
        (submission.status === "Returned" &&
          Boolean(submission.currentGrade) &&
          (submission.currentGrade!.score !== numericScore ||
            submission.currentGrade!.feedback !== feedback.trim()));
      const aiData = aiFeedbackQuery.data;
      if (aiData && aiData.generationStatus === "Generated") {
        try {
          let parsedBreakdowns: EssayQuestionResult[] = [];
          if (aiData.perQuestionJson) {
            const parsed: unknown = JSON.parse(aiData.perQuestionJson);
            if (Array.isArray(parsed)) {
              parsedBreakdowns = parsed as EssayQuestionResult[];
            }
          }
          const questionsPayload: ReleasedEssayQuestionFeedback[] =
            parseUnifiedFeedback(feedback, parsedBreakdowns);
          await submissionAiFeedbackApi.approveAiFeedback(submission.id, {
            overallFeedback: feedback.trim(),
            questions: questionsPayload,
            expectedUpdatedAt: aiData.updatedAt ?? "",
            notifyStudent: !gradeNotifiesStudent,
          });
        } catch (aiErr) {
          // The official grade is saved; tell the mentor the AI feedback was not shared.
          notify.warning(
            t("aiFeedback.shareFailedAfterGrade", {
              message: normalizeApiError(aiErr).message,
            }),
          );
          void queryClient.invalidateQueries({
            queryKey: ["submission-ai-feedback", submission.id],
          });
        }
      }

      let returned = submission.status === "Returned";
      if (returnToStudent && !returned) {
        const latest = unchangedExistingGrade
          ? submission
          : await submissionsApi.get(submission.id);
        await gradesApi.returnResult(submission.id, latest.updatedAt);
        returned = true;
      }

      onSaved(returned);
    } catch (failure) {
      const value = normalizeApiError(failure);
      setError(value);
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
        throw new Error(mentorText("allowPopUpsToOpenTheSubmittedFile"));
      const access = await submissionsApi.fileAccess(submission.id, file.id);
      preview.location.replace(access.url);
    } catch (failure) {
      preview?.close();
      setFileError(normalizeApiError(failure));
    } finally {
      fileLock.current = false;
      setOpening(null);
    }
  }

  const aiErrorStatus = aiFeedbackQuery.isError
    ? normalizeApiError(aiFeedbackQuery.error)
    : null;
  const hasRealAiError = Boolean(aiErrorStatus && aiErrorStatus.status !== 404);

  return (
    <>
      <Modal
        open
        size="lg"
        dialogClassName={
          isWritingSubmission ? "w-[min(1140px,96vw)]" : undefined
        }
        title={mentorText("reviewSubmission")}
        description={mentorText("studentAttempt", {
          name: submission.studentName,
          number: submission.attemptNumber,
        })}
        closeOnBackdrop={false}
        onClose={busy || commentPosting || discard ? undefined : close}
        footer={
          isWritingSubmission ? (
            <div className="flex w-full items-center justify-end gap-2">
              <Button
                variant="secondary"
                disabled={busy || commentPosting || Boolean(discard)}
                onClick={close}
              >
                {mentorText("close")}{" "}
              </Button>
            </div>
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <p className="hidden text-xs text-ink-muted sm:block">
                {submission.status === "Returned"
                  ? mentorText(
                      "correctionsToThisReturnedGradeAreVisibleToTheStudent",
                    )
                  : mentorText("savingAGradeDoesNotReturnItToTheStudent")}
              </p>
              <div className="ml-auto flex gap-2">
                <Button
                  variant="secondary"
                  disabled={busy || commentPosting || Boolean(discard)}
                  onClick={close}
                >
                  {mentorText("close")}{" "}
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
                  {mentorText("saveGrade")}{" "}
                </Button>
              </div>
            </div>
          )
        }
      >
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div className="min-w-0 space-y-1">
            <p className="break-words text-pretty text-base font-semibold text-ink [overflow-wrap:anywhere]">
              {assignment.title}
            </p>
            <p className="text-sm text-ink-muted">
              {assignment.className} {mentorText("submitted2")}{" "}
              {formatDateTime(submission.submittedAt) || "—"}
            </p>
          </div>
          <StatusBadge status={submission.status} />
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            <p className="whitespace-pre-wrap">{formatMentorMessage(error)}</p>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || commentPosting}
              onClick={() => (dirty ? setDiscard("reload") : onReload())}
            >
              {mentorText("reloadLatestSubmission")}{" "}
            </Button>
          </div>
        )}

        {assignment.hasInteractiveExercise && exerciseReview.isPending ? (
          <LoadingState label={mentorText("loadingSubmittedWork")} />
        ) : isWritingSubmission ? (
          <form
            id={formId}
            onSubmit={(event) => {
              event.preventDefault();
              void save(true);
            }}
          >
            <MentorWritingReviewView
              submission={submission}
              assignment={assignment}
              submissionReview={submissionExerciseReview.data}
              isReviewLoading={submissionExerciseReview.isPending}
              score={score}
              onScoreChange={setScore}
              feedback={feedback}
              onFeedbackChange={setFeedback}
              reason={reason}
              onReasonChange={setReason}
              aiFeedback={aiFeedbackQuery.data}
              isAiLoading={aiFeedbackQuery.isPending}
              isAiPollingLong={isAiPollingLong}
              isAiError={hasRealAiError}
              aiErrorMessage={aiErrorStatus?.message}
              onRetryAiLoad={() => void aiFeedbackQuery.refetch()}
              onReEvaluate={() => void handleReEvaluate()}
              isReEvaluating={isReEvaluating}
              onSaveDraft={() => void save(false)}
              onInitialAutoFill={(draftText) => setBaselineFeedback(draftText)}
              formId={formId}
              busy={busy}
              gradable={gradable}
              scoreValid={scoreValid}
              fileError={fileError}
              opening={opening}
              onOpenFile={openFile}
              commentsNode={
                submission.status === "Returned" ? (
                  <div className="pt-2">
                    <SubmissionComments
                      key={submission.id}
                      submissionId={submission.id}
                      onDirtyChange={setCommentDirty}
                      onBusyChange={setCommentPosting}
                    />
                  </div>
                ) : null
              }
            />
          </form>
        ) : (
          <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-5">
              <section
                aria-label={mentorText("submittedWork")}
                className="min-w-0 space-y-3"
              >
                <h3 className="text-base font-semibold text-ink">
                  {mentorText("submittedWork")}{" "}
                </h3>
                {submission.textResponse ? (
                  <div
                    className="max-h-[420px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-muted p-4 text-sm leading-6 text-ink [overflow-wrap:anywhere]"
                    tabIndex={0}
                    aria-label={mentorText("studentAnswers")}
                  >
                    {submission.textResponse}
                  </div>
                ) : (
                  <p className="text-sm text-ink-muted">
                    {mentorText(
                      "noWrittenResponseReviewTheSubmittedFilesBelow",
                    )}{" "}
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
                        <span>{mentorText("exerciseAndAnswerKeys")}</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </Link>
                    </div>
                    {exerciseReview.isPending ? (
                      <LoadingState
                        label={mentorText("loadingSubmittedWork")}
                      />
                    ) : exerciseReview.isError ? (
                      <ErrorState
                        error={normalizeApiError(exerciseReview.error)}
                        onRetry={() => void exerciseReview.refetch()}
                      />
                    ) : null}
                    {exerciseReview.data?.draft?.questions?.length ? (
                      <details className="rounded-xl border border-line bg-surface p-3 text-xs">
                        <summary className="cursor-pointer font-bold text-ink select-none">
                          {mentorText("answerKeysAndExplanations", {
                            count: exerciseReview.data.draft.questions.length,
                          })}
                        </summary>
                        <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                          {exerciseReview.data.draft.questions.map((q, idx) => (
                            <div
                              key={q.id}
                              className="rounded-lg border border-line/70 bg-surface-muted p-2.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-ink">
                                  {mentorText("questionNumber", {
                                    number: idx + 1,
                                  })}
                                  . {q.prompt}
                                </strong>
                                <span className="shrink-0 text-[11px] font-semibold text-ink-muted">
                                  {q.points} {mentorText("points")}
                                </span>
                              </div>
                              {q.acceptedAnswers.length > 0 && (
                                <p className="text-emerald-800 font-semibold">
                                  {mentorText("answerKey")}:{" "}
                                  {q.acceptedAnswers
                                    .map((answer) => {
                                      const option = q.options.find(
                                        (o) => o.id === answer,
                                      );
                                      return option
                                        ? `${answer}. ${option.text}`
                                        : answer;
                                    })
                                    .join("; ")}
                                </p>
                              )}
                              {q.explanation && (
                                <p className="text-ink-muted italic">
                                  {mentorText("mentorNoteExplanation")}{" "}
                                  {q.explanation}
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
              <section
                aria-label={mentorText("submittedFiles")}
                className="min-w-0 space-y-3"
              >
                <h3 className="text-base font-semibold text-ink">
                  {mentorText("submittedFiles")}{" "}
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
                                title={mentorText("viewFileInANewTab")}
                                className="h-8 px-2 text-xs text-brand-700"
                              >
                                {mentorText("viewFile")}{" "}
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={Download}
                              disabled={opening !== null}
                              onClick={() => void openFile(file, true)}
                              title={mentorText("downloadFile")}
                              className="h-8 px-2 text-xs text-slate-600 hover:text-brand-700"
                            >
                              {mentorText("download")}{" "}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-sm text-ink-muted">
                    {mentorText("noFilesAttached")}
                  </p>
                )}
                {fileError && (
                  <p role="alert" className="text-sm text-red-700">
                    {formatMentorMessage(fileError)}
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
                {submission.currentGrade
                  ? mentorText("correctGrade")
                  : mentorText("gradeSubmission")}
              </h3>
              {(() => {
                const questions = exerciseReview.data?.draft?.questions ?? [];
                const hasEssayQuestions = questions.some(
                  (q) => q.kind === "Essay",
                );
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
                          setFeedback((prev) =>
                            prev ? `${prev}\n\n${text}` : text,
                          )
                        }
                      />
                    )}
                    {submission.exerciseSuggestedScore != null && (
                      <div className="rounded-xl border border-line bg-brand-50 p-3 text-sm text-brand-900">
                        <strong>
                          {mentorText("suggestedScore")}{" "}
                          {submission.exerciseSuggestedScore} /{" "}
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
                  {mentorText(
                    "thisAttemptHasNotBeenSubmittedAndCannotBeGraded",
                  )}{" "}
                </p>
              )}
              {error && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"
                >
                  <p className="whitespace-pre-wrap">
                    {formatMentorMessage(error)}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || commentPosting}
                    onClick={() => (dirty ? setDiscard("reload") : onReload())}
                  >
                    {mentorText("reloadLatestSubmission")}{" "}
                  </Button>
                </div>
              )}
              <fieldset
                disabled={busy || !gradable}
                className="min-w-0 space-y-4"
              >
                <Field label={mentorText("score")} required>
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
                    {mentorText("0To")} {assignment.maxScore}{" "}
                    {mentorText("pointsUpToTwoDecimalPlaces")}{" "}
                  </p>
                </Field>
                <Field label={mentorText("feedback")} required>
                  <AutoGrowTextarea
                    rows={5}
                    required
                    value={feedback}
                    onChange={(event) => setFeedback(event.target.value)}
                  />
                </Field>
                {submission.currentGrade && (
                  <Field label={mentorText("correctionReason")} required>
                    <AutoGrowTextarea
                      rows={2}
                      required
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                    <p className="text-xs text-ink-muted">
                      {mentorText(
                        "explainTheCorrectionThePreviousGradeRemainsInHistory",
                      )}{" "}
                    </p>
                  </Field>
                )}
              </fieldset>
            </form>
            {submission.status === "Returned" && (
              <div className="lg:col-span-2">
                <SubmissionComments
                  key={submission.id}
                  submissionId={submission.id}
                  onDirtyChange={setCommentDirty}
                  onBusyChange={setCommentPosting}
                />
              </div>
            )}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={Boolean(discard)}
        title={
          discard === "reload"
            ? mentorText("reloadLatestSubmission2")
            : mentorText(
                commentDirty ? "discardReviewChanges" : "discardUnsavedGrade",
              )
        }
        description={mentorText(
          commentDirty
            ? "discardReviewHelp"
            : "yourUnsavedScoreFeedbackAndCorrectionReasonWillBeDiscarded",
        )}
        confirmLabel={
          discard === "reload"
            ? mentorText("discardAndReload")
            : mentorText("discardChanges")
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
