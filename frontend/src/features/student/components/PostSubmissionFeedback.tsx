import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type {
  EssayQuestionResult,
  SubmissionAiFeedback,
  SubmissionExerciseReview,
} from "@/features/submissions/types";
import {
  XCircle,
  HelpCircle,
  Sparkles,
  BookOpen,
  AlertTriangle,
  Lightbulb,
  Info,
  Lock,
} from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { studentText } from "@/features/student/i18n";

interface PostSubmissionFeedbackProps {
  submissionId: number;
  currentQuestionId?: string;
  review?: SubmissionExerciseReview;
  aiFeedback?: SubmissionAiFeedback;
  hideOverviewBanner?: boolean;
  pollExhausted?: boolean;
  /** The question already shows the teacher's explanation, so do not claim one is missing. */
  hasQuestionExplanation?: boolean;
}

export const PostSubmissionFeedback: React.FC<PostSubmissionFeedbackProps> = ({
  submissionId,
  currentQuestionId,
  review: initialReview,
  aiFeedback: initialAiFeedback,
  hideOverviewBanner = false,
  pollExhausted = false,
  hasQuestionExplanation = false,
}) => {
  // 1. Fetch deterministic exercise review (if not passed as prop)
  const { data: fetchedReview } = useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-review", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(submissionId, signal),
    enabled: !initialReview,
  });
  const review = initialReview ?? fetchedReview;
  const scoreVisible = review?.scoreVisible ?? true;
  const feedbackVisible = review?.feedbackVisible ?? true;
  const autoGradedPossiblePoints = review?.requiresManualGrading
    ? review.questions
        .filter(
          (question) =>
            question.kind !== "Essay" && question.kind !== "FillBlank",
        )
        .reduce((total, question) => total + question.points, 0)
    : (review?.possiblePoints ?? 0);

  // 2. Fetch AI essay feedback (with polling if pending, capped at 20 attempts ~ 60s)
  const [isTakingLonger, setIsTakingLonger] = React.useState(false);
  const pollCountRef = React.useRef(0);

  const { data: fetchedAiFeedback } = useQuery<SubmissionAiFeedback>({
    queryKey: ["submission-ai-feedback", submissionId],
    queryFn: ({ signal }) => {
      pollCountRef.current += 1;
      if (pollCountRef.current >= 20) {
        setIsTakingLonger(true);
      }
      return submissionAiFeedbackApi.getAiFeedback(submissionId, signal);
    },
    enabled: !initialAiFeedback,
    refetchInterval: (query) => {
      if (pollCountRef.current >= 20) return false;
      const status = query.state.data?.generationStatus;
      return status === "Pending" || status === "Processing" ? 3000 : false;
    },
  });
  const aiFeedback = initialAiFeedback ?? fetchedAiFeedback;
  const takingLonger = pollExhausted || isTakingLonger;

  const currentQReview = review?.questions.find(
    (q) => q.questionId === currentQuestionId,
  );

  let essayResult: EssayQuestionResult | null = null;
  if (aiFeedback?.perQuestionJson && currentQuestionId) {
    try {
      const items: EssayQuestionResult[] = JSON.parse(
        aiFeedback.perQuestionJson,
      );
      essayResult =
        items.find((i) => i.questionId === currentQuestionId) ?? null;
    } catch {
      // JSON parse fallback
    }
  }

  return (
    <div className="space-y-4">
      {/* Overview Banner Card (rendered only if not hidden by parent) */}
      {!hideOverviewBanner && review && (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {review.requiresManualGrading
                  ? studentText("exerciseAutoGradedScore")
                  : studentText("exerciseScoreSummary")}
              </span>
              {scoreVisible &&
              review.earnedPoints != null &&
              (!review.requiresManualGrading ||
                autoGradedPossiblePoints > 0) ? (
                <strong className="text-sm font-extrabold text-brand-900">
                  {studentText("exercisePointsOf", {
                    earned: review.earnedPoints,
                    possible: autoGradedPossiblePoints,
                  })}
                </strong>
              ) : (
                <strong className="text-xs font-bold text-amber-800">
                  {scoreVisible
                    ? studentText("exerciseEssayScorePending")
                    : studentText("exercisePendingMentorReturn")}
                </strong>
              )}
              {review.requiresManualGrading && scoreVisible && (
                <Badge tone="warning" className="text-[10px] font-bold">
                  {studentText("exerciseManualGrading")}
                </Badge>
              )}
            </div>

            {(aiFeedback?.generationStatus === "Pending" ||
              aiFeedback?.generationStatus === "Processing") && (
              <div
                className={cn(
                  "flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border",
                  takingLonger
                    ? "text-amber-800 bg-amber-50 border-amber-200"
                    : "text-blue-800 bg-blue-50 border-blue-200",
                )}
              >
                {takingLonger ? (
                  <>
                    <AlertTriangle
                      size={13}
                      className="text-amber-600 shrink-0"
                    />
                    <span>{studentText("exerciseAiTakingLonger")}</span>
                  </>
                ) : (
                  <>
                    <DolphinSpinner
                      size={13}
                      className="text-blue-600 shrink-0"
                    />
                    <span>{studentText("exerciseAiAnalyzing")}</span>
                  </>
                )}
              </div>
            )}

            {aiFeedback?.generationStatus === "Failed" && (
              <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                <AlertTriangle size={13} className="text-amber-600 shrink-0" />
                <span>{studentText("exerciseAiUnavailableManual")}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Current Question Educational Feedback Card */}
      {currentQReview && (
        <div className="space-y-3">
          {!scoreVisible ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 flex items-start gap-3">
              <Lock size={17} className="mt-0.5 shrink-0 text-amber-700" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-amber-950">
                  {studentText("exerciseReleasedAfterGrading")}
                </p>
                <p className="text-amber-900/90 leading-relaxed">
                  {studentText("exerciseWithheldUntilReturn")}
                </p>
              </div>
            </div>
          ) : currentQReview.isCorrect ===
            true ? null /* Correct: the green option badge and question list already say so. */ : currentQReview.isCorrect ===
            false ? (
            /* Incorrect Answer Display with Approved Explanations */
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-rose-900 font-bold text-sm">
                  <XCircle size={18} className="text-rose-600" />
                  <span>{studentText("exerciseLegendIncorrect")}</span>
                </div>
                <span className="text-xs font-extrabold text-rose-800 bg-white px-2.5 py-1 rounded-lg border border-rose-200">
                  {studentText("exercisePointsOf", {
                    earned: 0,
                    possible: currentQReview.points,
                  })}
                </span>
              </div>

              {!feedbackVisible ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 flex items-start gap-2">
                  <Lock size={14} className="mt-0.5 text-amber-700 shrink-0" />
                  <span>{studentText("exerciseFeedbackAfterReturn")}</span>
                </div>
              ) : currentQReview.feedback ? (
                <div className="rounded-lg border border-line bg-white p-3 text-xs space-y-2.5">
                  <span className="font-bold text-brand-900 uppercase tracking-wider text-[11px] flex items-center gap-1">
                    <BookOpen size={13} className="text-brand-700" />
                    {studentText("exerciseExplanation")}
                  </span>

                  {currentQReview.feedback.translation && (
                    <p className="text-ink leading-relaxed">
                      <strong className="font-semibold">
                        {studentText("exerciseTranslation")}{" "}
                      </strong>
                      {currentQReview.feedback.translation}
                    </p>
                  )}

                  <p className="text-ink leading-relaxed">
                    {currentQReview.feedback.translation && (
                      <strong className="font-semibold">
                        {studentText("exerciseAnalysis")}{" "}
                      </strong>
                    )}
                    {currentQReview.feedback.explanation}
                  </p>

                  {currentQReview.feedback.selectedOptionExplanation && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200/80 bg-amber-50/70 px-2.5 py-2 text-amber-950">
                      <Lightbulb
                        size={13}
                        className="mt-0.5 shrink-0 text-amber-700"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          {studentText("exerciseYourChoice")}{" "}
                        </strong>
                        {currentQReview.feedback.selectedOptionExplanation}
                      </p>
                    </div>
                  )}

                  {currentQReview.feedback.commonMisconceptions && (
                    <div className="flex items-start gap-2 rounded-md border border-rose-200/70 bg-rose-50/60 px-2.5 py-2 text-rose-950">
                      <AlertTriangle
                        size={13}
                        className="mt-0.5 shrink-0 text-rose-600"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          Common misconception:{" "}
                        </strong>
                        {currentQReview.feedback.commonMisconceptions}
                      </p>
                    </div>
                  )}

                  {currentQReview.feedback.relatedKnowledge && (
                    <div className="flex items-start gap-2 rounded-md border border-sky-200/80 bg-sky-50/60 px-2.5 py-2 text-sky-950">
                      <Sparkles
                        size={13}
                        className="mt-0.5 shrink-0 text-sky-600"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          Related knowledge:{" "}
                        </strong>
                        {currentQReview.feedback.relatedKnowledge}
                      </p>
                    </div>
                  )}
                </div>
              ) : hasQuestionExplanation ? null : (
                <div className="rounded-lg border border-line/60 bg-surface-muted/60 p-3 text-xs text-ink-muted flex items-center gap-2">
                  <Info size={14} className="text-ink-muted shrink-0" />
                  <span>{studentText("exerciseNoExplanationYet")}</span>
                </div>
              )}
            </div>
          ) : (
            /* Essay / Manual Grading Question */
            <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-ink font-bold text-sm">
                  <HelpCircle size={18} className="text-brand-600" />
                  <span>{studentText("exercisePendingMentorReview")}</span>
                </div>
                <span className="text-xs font-semibold text-ink-muted">
                  {studentText("exerciseMaxPoints", {
                    points: currentQReview.points,
                  })}
                </span>
              </div>

              {aiFeedback?.generationStatus === "Failed" ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle
                    size={14}
                    className="mt-0.5 text-amber-700 shrink-0"
                  />
                  <div>
                    <p className="font-semibold text-amber-900">
                      {studentText("exerciseAiUnavailableQuestion")}
                    </p>
                    <p className="mt-0.5 text-amber-800 leading-relaxed">
                      {studentText("exerciseAnswerRecordedManual")}
                    </p>
                  </div>
                </div>
              ) : essayResult && aiFeedback?.reviewStatus === "Approved" ? (
                /* Only mentor-approved text arrives here; AI points are never sent to students. */
                <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between font-bold text-brand-900">
                    <span className="flex items-center gap-1">
                      <Sparkles size={13} className="text-brand-700" />
                      {studentText("exerciseTeacherReviewedFeedback")}
                    </span>
                  </div>

                  <p className="text-ink leading-relaxed">
                    {essayResult.evaluationSummary}
                  </p>

                  {essayResult.strengths?.length > 0 && (
                    <div className="text-emerald-900 space-y-0.5">
                      <strong>{studentText("exerciseStrengths")}</strong>
                      <p>{essayResult.strengths.join(", ")}</p>
                    </div>
                  )}

                  {essayResult.improvements?.length > 0 && (
                    <div className="text-amber-900 space-y-0.5">
                      <strong>{studentText("exerciseSuggestions")}</strong>
                      <p>{essayResult.improvements.join(", ")}</p>
                    </div>
                  )}

                  {essayResult.grammarIssues?.length > 0 && (
                    <div className="text-red-900 space-y-0.5">
                      <strong>{studentText("exerciseGrammarNotes")}</strong>
                      <p>{essayResult.grammarIssues.join(", ")}</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">
                  {studentText("exerciseEssayRecorded")}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
