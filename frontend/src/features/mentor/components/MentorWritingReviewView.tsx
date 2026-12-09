import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileCheck2,
  Send,
  MoreHorizontal,
  RefreshCw,
  FileText,
  ArrowDownToLine,
  Eye,
  Download,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Save,
  RotateCw,
} from "lucide-react";
import { Button, Modal, Field } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { mentorText, formatMentorMessage } from "@/features/mentor/i18n";
import { useTranslation } from "@/shared/i18n";
import { resources } from "@/shared/i18n/config";
import { formatDateTime } from "@/shared/utils/date";
import { canPreviewFile } from "@/shared/utils/filePreview";
import type {
  Submission,
  SubmissionFile,
  EssayQuestionResult,
  SubmissionAiFeedback,
  SubmissionExerciseReview,
  ReleasedEssayQuestionFeedback,
} from "@/features/submissions/types";
import type { Assignment } from "@/features/assignments/types";
import type { UiError } from "@/shared/i18n/message";
import { HighlightedEssayText } from "./HighlightedEssayText";

const MAX_SUMMARY_CHARS = 2000;
const MAX_LIST_ITEMS = 15;
const MAX_ITEM_CHARS = 500;

function sectionLabel(
  key:
    | "sectionGeneralComments"
    | "sectionStrengths"
    | "sectionErrorsToFix"
    | "sectionUpgradeSuggestions",
  lang: "vi" | "en",
): string {
  return resources[lang].mentor[key];
}

export function buildUnifiedFeedback(
  essayBreakdowns: EssayQuestionResult[],
  overallFeedback?: string | null,
  language: "vi" | "en" = "vi",
): string {
  const parts: string[] = [];

  const summary =
    essayBreakdowns.length === 1
      ? essayBreakdowns[0]?.evaluationSummary || overallFeedback || ""
      : overallFeedback || essayBreakdowns[0]?.evaluationSummary || "";
  if (summary.trim()) {
    parts.push(
      `${sectionLabel("sectionGeneralComments", language)}\n${summary.trim()}`,
    );
  }

  const allStrengths = essayBreakdowns.flatMap((b) => b.strengths || []);
  if (allStrengths.length > 0) {
    parts.push(
      `${sectionLabel("sectionStrengths", language)}\n${allStrengths.map((s) => `- ${s}`).join("\n")}`,
    );
  }

  const allErrors = essayBreakdowns.flatMap((b) => b.errors || []);
  if (allErrors.length > 0) {
    const errorLines = allErrors.map(
      (err, i) =>
        `${i + 1}. "${err.original}" → "${err.correction}": ${err.explanation}`,
    );
    parts.push(
      `${sectionLabel("sectionErrorsToFix", language)}\n${errorLines.join("\n")}`,
    );
  } else {
    const grammarIssues = essayBreakdowns.flatMap((b) => b.grammarIssues || []);
    if (grammarIssues.length > 0) {
      parts.push(
        `${sectionLabel("sectionErrorsToFix", language)}\n${grammarIssues.map((g, i) => `${i + 1}. ${g}`).join("\n")}`,
      );
    }
  }

  const allImprovements = essayBreakdowns.flatMap((b) => b.improvements || []);
  if (allImprovements.length > 0) {
    parts.push(
      `${sectionLabel("sectionUpgradeSuggestions", language)}\n${allImprovements.map((imp) => `- ${imp}`).join("\n")}`,
    );
  }

  return parts.join("\n\n");
}

function capItem(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length <= max ? trimmed : trimmed.slice(0, max);
}

function splitListLines(block: string): string[] {
  return block
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS)
    .map((line) => capItem(line, MAX_ITEM_CHARS));
}

/**
 * Maps mentor edits in the single unified Vietnamese feedback box back to structured
 * question sections for `ApproveSubmissionAiFeedback` while staying within validator limits.
 */
export function parseUnifiedFeedback(
  unifiedText: string,
  essayBreakdowns: EssayQuestionResult[],
): ReleasedEssayQuestionFeedback[] {
  if (essayBreakdowns.length === 0) return [];

  const trimmed = unifiedText.trim();
  const headings = {
    general: [
      sectionLabel("sectionGeneralComments", "vi"),
      sectionLabel("sectionGeneralComments", "en"),
    ],
    strengths: [
      sectionLabel("sectionStrengths", "vi"),
      sectionLabel("sectionStrengths", "en"),
    ],
    errors: [
      sectionLabel("sectionErrorsToFix", "vi"),
      sectionLabel("sectionErrorsToFix", "en"),
    ],
    improvements: [
      sectionLabel("sectionUpgradeSuggestions", "vi"),
      sectionLabel("sectionUpgradeSuggestions", "en"),
    ],
  };

  type SectionKey = keyof typeof headings;
  const sections: Record<SectionKey, string[]> = {
    general: [],
    strengths: [],
    errors: [],
    improvements: [],
  };

  let current: SectionKey | null = null;
  let foundHeading = false;

  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    const matched = (Object.keys(headings) as SectionKey[]).find((key) =>
      headings[key].some(
        (label) =>
          clean.toLowerCase() === label.toLowerCase() ||
          clean.toLowerCase() === label.replace(/:$/, "").toLowerCase(),
      ),
    );
    if (matched) {
      current = matched;
      foundHeading = true;
      continue;
    }
    if (current) {
      sections[current].push(line);
    }
  }

  if (!foundHeading || essayBreakdowns.length > 1) {
    return essayBreakdowns.map((q, idx) => ({
      questionId: q.questionId,
      evaluationSummary: capItem(
        idx === 0 && trimmed ? trimmed : q.evaluationSummary || trimmed || "-",
        MAX_SUMMARY_CHARS,
      ),
      strengths: (q.strengths || [])
        .slice(0, MAX_LIST_ITEMS)
        .map((s) => capItem(s, MAX_ITEM_CHARS)),
      improvements: (q.improvements || [])
        .slice(0, MAX_LIST_ITEMS)
        .map((s) => capItem(s, MAX_ITEM_CHARS)),
      grammarIssues: (q.grammarIssues || [])
        .slice(0, MAX_LIST_ITEMS)
        .map((s) => capItem(s, MAX_ITEM_CHARS)),
      vocabularyNotes: (q.vocabularyNotes || [])
        .slice(0, MAX_LIST_ITEMS)
        .map((s) => capItem(s, MAX_ITEM_CHARS)),
      contentAnalysis: null,
    }));
  }

  const single = essayBreakdowns[0];
  const parsedSummary = sections.general.join("\n").trim();
  const parsedStrengths = splitListLines(sections.strengths.join("\n"));
  const parsedErrors = splitListLines(sections.errors.join("\n"));
  const parsedImprovements = splitListLines(sections.improvements.join("\n"));

  return [
    {
      questionId: single.questionId,
      evaluationSummary: capItem(
        parsedSummary || trimmed || single.evaluationSummary || "-",
        MAX_SUMMARY_CHARS,
      ),
      strengths: parsedStrengths,
      improvements: parsedImprovements,
      grammarIssues: parsedErrors,
      vocabularyNotes: (single.vocabularyNotes || [])
        .slice(0, MAX_LIST_ITEMS)
        .map((s) => capItem(s, MAX_ITEM_CHARS)),
      contentAnalysis: null,
    },
  ];
}

function parseEssayBreakdowns(
  json: string | null | undefined,
  orderKey: string,
): EssayQuestionResult[] {
  if (!json) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const order = orderKey ? orderKey.split("|") : [];
  const rank = (b: EssayQuestionResult) => {
    const idx = order.indexOf(b.questionId);
    return idx === -1 ? order.length : idx;
  };
  // Array.prototype.sort is stable: unknown questions keep their relative order, last.
  return [...(parsed as EssayQuestionResult[])].sort(
    (a, b) => rank(a) - rank(b),
  );
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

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

interface MentorWritingReviewViewProps {
  submission: Submission;
  assignment: Assignment;
  submissionReview?: SubmissionExerciseReview;
  isReviewLoading?: boolean;
  score: string;
  onScoreChange: (val: string) => void;
  feedback: string;
  onFeedbackChange: (val: string) => void;
  reason: string;
  onReasonChange: (val: string) => void;
  aiFeedback?: SubmissionAiFeedback;
  isAiLoading?: boolean;
  isAiPollingLong?: boolean;
  isAiError?: boolean;
  aiErrorMessage?: string;
  onRetryAiLoad?: () => void;
  onReEvaluate: () => void;
  isReEvaluating?: boolean;
  onSaveDraft?: () => void;
  formId: string;
  busy: boolean;
  gradable: boolean;
  scoreValid: boolean;
  fileError: UiError | string;
  opening: number | null;
  onOpenFile: (file: SubmissionFile, download?: boolean) => void;
  commentsNode?: React.ReactNode;
  onInitialAutoFill?: (draftText: string) => void;
}

export const MentorWritingReviewView: React.FC<
  MentorWritingReviewViewProps
> = ({
  submission,
  assignment,
  submissionReview,
  isReviewLoading = false,
  score,
  onScoreChange,
  feedback,
  onFeedbackChange,
  reason,
  onReasonChange,
  aiFeedback,
  isAiLoading = false,
  isAiPollingLong = false,
  isAiError = false,
  aiErrorMessage,
  onRetryAiLoad,
  onReEvaluate,
  isReEvaluating = false,
  onSaveDraft,
  formId,
  busy,
  gradable,
  scoreValid,
  fileError,
  opening,
  onOpenFile,
  commentsNode,
  onInitialAutoFill,
}) => {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [originalModalOpen, setOriginalModalOpen] = useState(false);
  const autoFilledKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-writing-more-menu]")) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  const perQuestionJson = aiFeedback?.perQuestionJson;
  // Breakdowns follow the essay question order of the submission so the error
  // numbers in the unified feedback match the highlight numbers in the answers.
  const essayOrderKey = (submissionReview?.questions ?? [])
    .filter((q) => q.kind === "Essay")
    .map((q) => q.questionId)
    .join("|");
  const essayBreakdowns = useMemo<EssayQuestionResult[]>(
    () => parseEssayBreakdowns(perQuestionJson, essayOrderKey),
    [perQuestionJson, essayOrderKey],
  );

  const allErrors = essayBreakdowns.flatMap((b) => b.errors || []);
  const firstResult = essayBreakdowns[0];
  const criteria = firstResult?.criteria;
  const feedbackLanguage: "vi" | "en" =
    aiFeedback?.language === "en" ? "en" : "vi";

  const generationVersionKey =
    aiFeedback?.generationStatus === "Generated" && essayBreakdowns.length > 0
      ? (aiFeedback.updatedAt ?? aiFeedback.generatedAt ?? "generated")
      : null;

  useEffect(() => {
    if (!generationVersionKey) return;
    if (autoFilledKeyRef.current === generationVersionKey) return;

    // Preserve a grade the mentor has already saved for this submission.
    if (submission.currentGrade?.feedback?.trim() || feedback.trim()) {
      autoFilledKeyRef.current = generationVersionKey;
      return;
    }

    const generated = buildUnifiedFeedback(
      essayBreakdowns,
      aiFeedback?.overallFeedback,
      feedbackLanguage,
    );
    if (generated) {
      autoFilledKeyRef.current = generationVersionKey;
      onFeedbackChange(generated);
      onInitialAutoFill?.(generated);
    }
  }, [
    generationVersionKey,
    essayBreakdowns,
    aiFeedback?.overallFeedback,
    feedbackLanguage,
    submission.currentGrade?.feedback,
    feedback,
    onFeedbackChange,
    onInitialAutoFill,
  ]);

  const essayQuestions =
    submissionReview?.questions.filter((q) => q.kind === "Essay") ?? [];
  const nonEssayQuestions =
    submissionReview?.questions.filter((q) => q.kind !== "Essay") ?? [];

  const totalWordCount =
    essayQuestions.length > 0
      ? essayQuestions.reduce(
          (sum, q) => sum + countWords(q.studentAnswer ?? ""),
          0,
        )
      : countWords(submission.textResponse ?? "");

  const isAiPendingOrProcessing =
    isReEvaluating ||
    aiFeedback?.generationStatus === "Pending" ||
    aiFeedback?.generationStatus === "Processing";
  const isAiFailed = aiFeedback?.generationStatus === "Failed";
  const canReEvaluate =
    Boolean(aiFeedback) &&
    aiFeedback?.reviewStatus !== "Approved" &&
    submission.status !== "Returned" &&
    !isAiPendingOrProcessing;
  const hasReturnedOrApproved =
    submission.status === "Returned" || aiFeedback?.reviewStatus === "Approved";
  const requiresReason =
    Boolean(submission.currentGrade) &&
    (submission.status === "Returned" ||
      score !== String(submission.currentGrade!.score) ||
      feedback.trim() !== submission.currentGrade!.feedback.trim());

  const essayRenderItems = essayQuestions.map((q, qIdx) => {
    const breakdown = essayBreakdowns.find(
      (b) => b.questionId === q.questionId,
    );
    const questionErrors = breakdown?.errors ?? [];
    const offset = essayQuestions.slice(0, qIdx).reduce((acc, prevQ) => {
      const prevBreakdown = essayBreakdowns.find(
        (b) => b.questionId === prevQ.questionId,
      );
      return acc + (prevBreakdown?.errors?.length ?? 0);
    }, 0);
    return {
      question: q,
      errors: questionErrors,
      offset,
      answerText: q.studentAnswer ?? "",
    };
  });

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      {/* LEFT COLUMN: Student essay & files */}
      <div className="min-w-0 space-y-4">
        <section className="min-w-0 space-y-3.5 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <h3 className="m-0 text-sm font-bold text-ink">
              {mentorText("writingSubmission", {
                name: submission.studentName,
              })}
            </h3>
            <span className="text-xs font-medium text-ink-muted">
              {mentorText("wordsCount", { count: totalWordCount })} ·{" "}
              {mentorText("submittedAtTime", {
                time: formatDateTime(submission.submittedAt) || "—",
              })}
            </span>
          </div>

          {assignment.hasInteractiveExercise &&
          isReviewLoading &&
          essayQuestions.length === 0 ? (
            <div className="space-y-2.5 py-2" aria-busy="true">
              <div className="h-10 w-full animate-pulse rounded-lg bg-slate-100" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
            </div>
          ) : essayRenderItems.length > 0 ? (
            <div className="space-y-5">
              {essayRenderItems.map((item, qIdx) => (
                <div
                  key={item.question.questionId}
                  className={
                    qIdx > 0
                      ? "space-y-3 border-t border-line pt-4"
                      : "space-y-3"
                  }
                >
                  <div className="rounded-lg border border-line/70 bg-surface-muted px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-muted">
                    <b className="font-semibold text-ink">
                      {essayRenderItems.length > 1
                        ? mentorText("questionIndexPrompt", {
                            number: qIdx + 1,
                          })
                        : mentorText("topicPrompt")}{" "}
                    </b>
                    <span>{item.question.prompt}</span>
                  </div>

                  <div
                    tabIndex={0}
                    aria-label={mentorText("studentAnswers")}
                    className="max-h-[460px] overflow-y-auto pr-1"
                  >
                    {item.answerText.trim() ? (
                      <HighlightedEssayText
                        text={item.answerText}
                        errors={item.errors}
                        numberOffset={item.offset}
                      />
                    ) : (
                      <p className="m-0 text-sm italic text-ink-muted">
                        {mentorText("writingEmptyStudentAnswer")}
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {nonEssayQuestions.length > 0 && (
                <details className="rounded-lg border border-line bg-surface-muted/50 p-3 text-xs">
                  <summary className="cursor-pointer select-none font-semibold text-ink">
                    {mentorText("nonEssayAnswersTitle", {
                      count: nonEssayQuestions.length,
                    })}
                  </summary>
                  <div className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1">
                    {nonEssayQuestions.map((q, idx) => (
                      <div
                        key={q.questionId}
                        className="rounded-xl border border-line/70 bg-surface p-2.5"
                      >
                        <p className="font-semibold text-ink">
                          {mentorText("questionIndexPrompt", {
                            number: idx + 1,
                          })}{" "}
                          {q.prompt}
                        </p>
                        <p className="mt-1 text-ink-muted">
                          <b className="text-ink">
                            {mentorText("studentAnswerLabel")}{" "}
                          </b>
                          <span>{q.studentAnswer || "—"}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-line/70 bg-surface-muted px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-muted">
                <b className="font-semibold text-ink">
                  {mentorText("topicPrompt")}{" "}
                </b>
                <span>{assignment.title}</span>
              </div>

              <div
                tabIndex={0}
                aria-label={mentorText("studentAnswers")}
                className="max-h-[460px] overflow-y-auto pr-1"
              >
                {submission.textResponse ? (
                  <HighlightedEssayText
                    text={submission.textResponse}
                    errors={allErrors}
                  />
                ) : (
                  <p className="m-0 text-sm italic text-ink-muted">
                    {mentorText(
                      "noWrittenResponseReviewTheSubmittedFilesBelow",
                    )}
                  </p>
                )}
              </div>
            </>
          )}
        </section>

        {/* Attached Files (if any) */}
        {submission.files.length > 0 && (
          <section className="min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4">
            <h4 className="m-0 text-sm font-semibold text-ink">
              {mentorText("submittedFiles")}{" "}
              <span className="font-normal text-ink-muted">
                ({submission.files.length})
              </span>
            </h4>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {submission.files.map((file) => {
                const badge = getFileExtensionBadge(file.fileName);
                return (
                  <li
                    key={file.id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-2.5 transition hover:bg-slate-50"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      <div className="min-w-0 flex-1 truncate">
                        <p className="truncate text-xs font-medium text-ink">
                          {file.fileName}
                        </p>
                        {file.fileSize != null && (
                          <p className="text-[11px] text-ink-muted">
                            {Math.max(1, Math.ceil(file.fileSize / 1024))} KB
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canPreviewFile(file.fileName) && (
                        <Button
                          size="sm"
                          variant="light"
                          icon={Eye}
                          disabled={opening !== null}
                          onClick={() => void onOpenFile(file)}
                          className="h-7 px-2 text-xs text-brand-700"
                        >
                          {mentorText("viewFile")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Download}
                        disabled={opening !== null}
                        onClick={() => void onOpenFile(file, true)}
                        className="h-7 px-2 text-xs text-slate-600 hover:text-brand-700"
                      >
                        {mentorText("download")}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {fileError && (
              <p role="alert" className="text-xs text-red-700">
                {formatMentorMessage(fileError)}
              </p>
            )}
          </section>
        )}
      </div>

      {/* RIGHT COLUMN: Score block & Unified Feedback Editor */}
      <div className="min-w-0 space-y-4">
        {/* AI Status Notices (Loading / Error / Failed) without blocking manual grading */}
        {isAiError && !isAiLoading && (
          <div
            role="alert"
            className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
              <div className="min-w-0 space-y-0.5">
                <p className="m-0 font-semibold text-red-900">
                  {t("aiFeedback.loadError", {
                    error: aiErrorMessage || "",
                  })}
                </p>
              </div>
            </div>
            {onRetryAiLoad && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={RotateCw}
                onClick={onRetryAiLoad}
              >
                {t("aiFeedback.retry")}
              </Button>
            )}
          </div>
        )}

        {isAiPendingOrProcessing && (
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-xs text-blue-950">
            <Loader2 className="size-4 shrink-0 animate-spin text-brand-600" />
            <span className="font-medium">
              {isAiPollingLong
                ? mentorText("writingAiEvaluatingLonger")
                : mentorText("writingAiEvaluating")}
            </span>
          </div>
        )}

        {isAiFailed && !isAiPendingOrProcessing && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="m-0 font-bold">
                  {mentorText("writingAiFailedTitle")}
                </p>
                <p className="m-0 text-amber-900">
                  {aiFeedback?.failureReason ||
                    mentorText("writingAiFailedDesc")}
                </p>
              </div>
            </div>
            {canReEvaluate && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={RefreshCw}
                onClick={onReEvaluate}
              >
                {mentorText("writingAiRetry")}
              </Button>
            )}
          </div>
        )}

        {/* Score Block */}
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="m-0 text-xs font-semibold text-ink-muted">
                {mentorText("aiSuggested")}
              </p>
              <div className="mt-1 flex items-baseline gap-2.5">
                <p className="m-0 text-3xl font-extrabold leading-none text-brand-900">
                  {aiFeedback?.suggestedScore != null
                    ? aiFeedback.suggestedScore
                    : isAiLoading || isAiPendingOrProcessing
                      ? "…"
                      : "—"}
                  <span className="text-base font-semibold text-ink-muted">
                    {" "}
                    / {assignment.maxScore}
                  </span>
                </p>
                {aiFeedback?.suggestedScore != null &&
                  score !== String(aiFeedback.suggestedScore) &&
                  gradable && (
                    <button
                      type="button"
                      onClick={() =>
                        onScoreChange(String(aiFeedback.suggestedScore))
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800 transition hover:bg-brand-100"
                    >
                      <ArrowDownToLine className="size-3" />
                      <span>{mentorText("applyAiScore")}</span>
                    </button>
                  )}
              </div>
            </div>

            <label className="grid gap-1.5 text-xs font-semibold text-ink-muted">
              <span>
                {mentorText("yourGrade")}
                <b className="text-[var(--red-700)]" aria-hidden="true">
                  {" "}
                  *
                </b>
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                max={assignment.maxScore}
                required
                disabled={busy || !gradable}
                value={score}
                onChange={(e) => onScoreChange(e.target.value)}
                className="h-11 w-28 rounded-xl border border-line-dark bg-surface px-3 py-2 text-base font-bold text-ink transition-[border-color,box-shadow] placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/15 disabled:cursor-not-allowed disabled:bg-surface-muted"
                placeholder="0.0"
              />
            </label>
          </div>

          {/* 4 Criteria Tiles */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="min-w-0 rounded-lg border border-line/60 bg-surface-muted px-3 py-2">
              <p className="m-0 text-xs text-ink-muted">
                {mentorText("criteriaContent")}
              </p>
              <p className="m-0 mt-0.5 truncate text-[13px] font-semibold text-ink">
                {criteria?.content ||
                  (isAiPendingOrProcessing ? "…" : mentorText("ratingGood"))}
              </p>
            </div>
            <div className="min-w-0 rounded-lg border border-line/60 bg-surface-muted px-3 py-2">
              <p className="m-0 text-xs text-ink-muted">
                {mentorText("criteriaGrammar")}
              </p>
              <p className="m-0 mt-0.5 truncate text-[13px] font-semibold text-ink">
                {criteria?.grammar ||
                  (isAiPendingOrProcessing
                    ? "…"
                    : allErrors.length > 0
                      ? mentorText("errorCountUnit", {
                          count: allErrors.length,
                        })
                      : mentorText("ratingGood"))}
              </p>
            </div>
            <div className="min-w-0 rounded-lg border border-line/60 bg-surface-muted px-3 py-2">
              <p className="m-0 text-xs text-ink-muted">
                {mentorText("criteriaVocabulary")}
              </p>
              <p className="m-0 mt-0.5 truncate text-[13px] font-semibold text-ink">
                {criteria?.vocabulary ||
                  (isAiPendingOrProcessing ? "…" : mentorText("ratingFair"))}
              </p>
            </div>
            <div className="min-w-0 rounded-lg border border-line/60 bg-surface-muted px-3 py-2">
              <p className="m-0 text-xs text-ink-muted">
                {mentorText("criteriaOrganization")}
              </p>
              <p className="m-0 mt-0.5 truncate text-[13px] font-semibold text-ink">
                {criteria?.organization ||
                  (isAiPendingOrProcessing ? "…" : mentorText("ratingGood"))}
              </p>
            </div>
          </div>
        </section>

        {/* Unified Feedback Editor */}
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-bold text-ink">
              {mentorText("feedbackForStudent")}
            </h3>
            {hasReturnedOrApproved ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="size-3 text-emerald-600" />
                <span>{mentorText("aiDraftSent")}</span>
              </span>
            ) : aiFeedback?.generationStatus === "Generated" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                <FileCheck2 className="size-3 text-brand-700" />
                <span>{mentorText("aiDraftNotSent")}</span>
              </span>
            ) : null}
          </div>

          <textarea
            value={feedback}
            disabled={busy || !gradable}
            onChange={(e) => onFeedbackChange(e.target.value)}
            rows={10}
            required
            placeholder={mentorText("feedbackEditHint")}
            className="min-h-[210px] max-h-[340px] w-full resize-y rounded-xl border border-line-dark bg-surface px-3 py-2.5 font-[inherit] text-sm leading-6 text-ink transition-[border-color,box-shadow] placeholder:text-ink-subtle focus:border-brand-600 focus:outline-none focus:ring-[3px] focus:ring-brand-600/15 disabled:cursor-not-allowed disabled:bg-surface-muted"
          />

          <p className="m-0 text-xs text-ink-muted">
            {mentorText("feedbackEditHint")}
          </p>

          {/* Reason for correction (when revising an existing grade) */}
          {requiresReason && (
            <div className="pt-1">
              <Field
                label={mentorText("correctionReason")}
                required
                hint={mentorText(
                  "explainTheCorrectionThePreviousGradeRemainsInHistory",
                )}
              >
                <AutoGrowTextarea
                  value={reason}
                  disabled={busy || !gradable}
                  onChange={(e) => onReasonChange(e.target.value)}
                  placeholder={mentorText(
                    "explainTheCorrectionThePreviousGradeRemainsInHistory",
                  )}
                  rows={2}
                  maxLength={500}
                  className="text-xs"
                />
              </Field>
            </div>
          )}

          {/* Main action bar */}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Button
              type="submit"
              form={formId}
              variant="primary"
              icon={Send}
              isLoading={busy}
              disabled={
                busy ||
                !gradable ||
                !scoreValid ||
                !feedback.trim() ||
                Boolean(requiresReason && !reason.trim())
              }
            >
              {submission.status === "Returned"
                ? mentorText("updateAndResendToStudent")
                : mentorText("sendToStudent")}
            </Button>

            {/* More Menu ⋯ (opens upward to stay cleanly above modal bottom edge) */}
            {(aiFeedback ||
              essayBreakdowns.length > 0 ||
              (onSaveDraft && submission.status !== "Returned")) && (
              <div className="relative" data-writing-more-menu>
                <button
                  type="button"
                  aria-label={t("aiFeedback.moreActions")}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line-dark bg-surface text-ink-muted transition hover:bg-surface-muted hover:text-ink"
                >
                  <MoreHorizontal className="size-4" />
                </button>

                {menuOpen && (
                  <div className="absolute bottom-full left-0 z-30 mb-1.5 grid min-w-52 gap-0.5 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
                    {aiFeedback && (
                      <button
                        type="button"
                        disabled={!canReEvaluate}
                        title={
                          hasReturnedOrApproved
                            ? mentorText("reEvaluateUnavailableAfterSend")
                            : undefined
                        }
                        onClick={() => {
                          setMenuOpen(false);
                          onReEvaluate();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshCw className="size-3.5 shrink-0 text-ink-muted" />
                        <span>{mentorText("reEvaluateWithAi")}</span>
                      </button>
                    )}

                    {essayBreakdowns.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setOriginalModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        <FileText className="size-3.5 shrink-0 text-ink-muted" />
                        <span>{mentorText("viewOriginalAi")}</span>
                      </button>
                    )}

                    {aiFeedback?.suggestedScore != null && gradable && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onScoreChange(String(aiFeedback.suggestedScore));
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        <ArrowDownToLine className="size-3.5 shrink-0 text-brand-600" />
                        <span>{mentorText("applyAiScore")}</span>
                      </button>
                    )}

                    {onSaveDraft && submission.status !== "Returned" && (
                      <button
                        type="button"
                        disabled={
                          busy ||
                          !gradable ||
                          !scoreValid ||
                          !feedback.trim() ||
                          Boolean(requiresReason && !reason.trim())
                        }
                        onClick={() => {
                          setMenuOpen(false);
                          onSaveDraft();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Save className="size-3.5 shrink-0 text-ink-muted" />
                        <span>{mentorText("saveDraftOnly")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Discussion / Comments */}
        {commentsNode}
      </div>

      {/* Modal: View Original AI Evaluation */}
      <Modal
        open={originalModalOpen}
        onClose={() => setOriginalModalOpen(false)}
        title={mentorText("originalAiModalTitle")}
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => setOriginalModalOpen(false)}
            >
              {mentorText("close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs leading-6">
          {aiFeedback?.suggestedScore != null && (
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="font-semibold text-ink-muted">
                {mentorText("aiSuggested")}
              </span>
              <span className="text-sm font-bold text-brand-900">
                {aiFeedback.suggestedScore} / {assignment.maxScore}
              </span>
            </div>
          )}

          {firstResult?.evaluationSummary && (
            <div>
              <p className="font-bold text-ink">
                {sectionLabel("sectionGeneralComments", feedbackLanguage)}
              </p>
              <p className="mt-0.5 text-ink-muted">
                {firstResult.evaluationSummary}
              </p>
            </div>
          )}

          {firstResult?.strengths && firstResult.strengths.length > 0 && (
            <div>
              <p className="font-bold text-emerald-800">
                {sectionLabel("sectionStrengths", feedbackLanguage)}
              </p>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-emerald-950">
                {firstResult.strengths.map((str, i) => (
                  <li key={i}>{str}</li>
                ))}
              </ul>
            </div>
          )}

          {allErrors.length > 0 && (
            <div>
              <p className="font-bold text-red-800">
                {sectionLabel("sectionErrorsToFix", feedbackLanguage)}
              </p>
              <ol className="mt-0.5 list-decimal space-y-1 pl-4 text-red-950">
                {allErrors.map((err, i) => (
                  <li key={i}>
                    <s>{err.original}</s> → <b>{err.correction}</b>:{" "}
                    {err.explanation}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {firstResult?.improvements && firstResult.improvements.length > 0 && (
            <div>
              <p className="font-bold text-amber-800">
                {sectionLabel("sectionUpgradeSuggestions", feedbackLanguage)}
              </p>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-amber-950">
                {firstResult.improvements.map((imp, i) => (
                  <li key={i}>{imp}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
