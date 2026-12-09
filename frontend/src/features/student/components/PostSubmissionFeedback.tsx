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
  BookOpen,
  AlertTriangle,
  Lightbulb,
  Info,
  Lock,
  CheckCircle2,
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
  const { data: fetchedReview } = useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-review", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(submissionId, signal),
    enabled: !initialReview,
    staleTime: 30_000,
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
    staleTime: 30_000,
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
      {!hideOverviewBanner && review && (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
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
                <strong className="text-sm font-extrabold tabular-nums text-brand-700">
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
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
                  takingLonger
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-sky-200 bg-sky-50 text-sky-800",
                )}
              >
                {takingLonger ? (
                  <>
                    <AlertTriangle
                      size={13}
                      className="shrink-0 text-amber-600"
                    />
                    <span>{studentText("exerciseAiTakingLonger")}</span>
                  </>
                ) : (
                  <>
                    <DolphinSpinner
                      size={13}
                      className="shrink-0 text-sky-600"
                    />
                    <span>{studentText("exerciseAiAnalyzing")}</span>
                  </>
                )}
              </div>
            )}

            {aiFeedback?.generationStatus === "Failed" && (
              <div className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                <AlertTriangle size={13} className="shrink-0 text-amber-600" />
                <span>{studentText("exerciseAiUnavailableManual")}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {currentQReview && (
        <div className="space-y-3">
          {!scoreVisible ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
              <Lock size={17} className="mt-0.5 shrink-0 text-amber-700" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-ink">
                  {studentText("exerciseReleasedAfterGrading")}
                </p>
                <p className="leading-relaxed text-ink-muted">
                  {studentText("exerciseWithheldUntilReturn")}
                </p>
              </div>
            </div>
          ) : currentQReview.isCorrect ===
            true ? null : currentQReview.isCorrect === false ? (
            <div className="space-y-3 rounded-2xl border border-rose-200/80 bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-700">
                  <XCircle size={18} className="shrink-0 text-rose-600" />
                  <span>{studentText("exerciseLegendIncorrect")}</span>
                </div>
                <span className="rounded-lg border border-rose-200/80 bg-rose-50 px-2.5 py-1 text-xs font-bold tabular-nums text-rose-800">
                  {studentText("exercisePointsOf", {
                    earned: 0,
                    possible: currentQReview.points,
                  })}
                </span>
              </div>

              {!feedbackVisible ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs text-ink">
                  <Lock size={14} className="mt-0.5 shrink-0 text-amber-700" />
                  <span>{studentText("exerciseFeedbackAfterReturn")}</span>
                </div>
              ) : currentQReview.feedback ? (
                <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/45 p-3.5 text-xs">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                    <BookOpen size={13} className="shrink-0" />
                    {studentText("exerciseExplanation")}
                  </span>

                  {currentQReview.feedback.translation && (
                    <p className="leading-relaxed text-ink">
                      <strong className="font-semibold">
                        {studentText("exerciseTranslation")}{" "}
                      </strong>
                      {currentQReview.feedback.translation}
                    </p>
                  )}

                  <p className="leading-relaxed text-ink">
                    {currentQReview.feedback.translation && (
                      <strong className="font-semibold">
                        {studentText("exerciseAnalysis")}{" "}
                      </strong>
                    )}
                    {currentQReview.feedback.explanation}
                  </p>

                  {currentQReview.feedback.selectedOptionExplanation && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200/70 bg-amber-50/50 px-3 py-2 text-ink">
                      <Lightbulb
                        size={13}
                        className="mt-0.5 shrink-0 text-amber-600"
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
                    <div className="flex items-start gap-2 rounded-lg border border-rose-200/70 bg-rose-50/50 px-3 py-2 text-ink">
                      <AlertTriangle
                        size={13}
                        className="mt-0.5 shrink-0 text-rose-600"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          {studentText("exerciseCommonMisconception")}{" "}
                        </strong>
                        {currentQReview.feedback.commonMisconceptions}
                      </p>
                    </div>
                  )}

                  {currentQReview.feedback.relatedKnowledge && (
                    <div className="flex items-start gap-2 rounded-lg border border-sky-200/70 bg-sky-50/50 px-3 py-2 text-ink">
                      <BookOpen
                        size={13}
                        className="mt-0.5 shrink-0 text-sky-600"
                      />
                      <p className="leading-relaxed">
                        <strong className="font-semibold">
                          {studentText("exerciseRelatedKnowledge")}{" "}
                        </strong>
                        {currentQReview.feedback.relatedKnowledge}
                      </p>
                    </div>
                  )}
                </div>
              ) : hasQuestionExplanation ? null : (
                <div className="flex items-center gap-2 rounded-xl border border-line/60 bg-surface-muted/50 p-3 text-xs text-ink-muted">
                  <Info size={14} className="shrink-0 text-ink-muted" />
                  <span>{studentText("exerciseNoExplanationYet")}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <HelpCircle size={18} className="shrink-0 text-brand-600" />
                  <span>{studentText("exercisePendingMentorReview")}</span>
                </div>
                <span className="text-xs font-semibold tabular-nums text-ink-muted">
                  {studentText("exerciseMaxPoints", {
                    points: currentQReview.points,
                  })}
                </span>
              </div>

              {aiFeedback?.generationStatus === "Failed" ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 text-xs text-ink">
                  <AlertTriangle
                    size={14}
                    className="mt-0.5 shrink-0 text-amber-700"
                  />
                  <div>
                    <p className="font-semibold">
                      {studentText("exerciseAiUnavailableQuestion")}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-ink-muted">
                      {studentText("exerciseAnswerRecordedManual")}
                    </p>
                  </div>
                </div>
              ) : essayResult && aiFeedback?.reviewStatus === "Approved" ? (
                <div className="space-y-2 rounded-xl border border-brand-200/80 bg-brand-50/40 p-3.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-brand-700">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 size={13} className="shrink-0" />
                      {studentText("exerciseTeacherReviewedFeedback")}
                    </span>
                  </div>

                  <p className="leading-relaxed text-ink">
                    {essayResult.evaluationSummary}
                  </p>

                  {essayResult.strengths?.length > 0 && (
                    <div className="space-y-0.5 text-emerald-800">
                      <strong>{studentText("exerciseStrengths")}</strong>
                      <p>{essayResult.strengths.join(", ")}</p>
                    </div>
                  )}

                  {essayResult.improvements?.length > 0 && (
                    <div className="space-y-0.5 text-amber-800">
                      <strong>{studentText("exerciseSuggestions")}</strong>
                      <p>{essayResult.improvements.join(", ")}</p>
                    </div>
                  )}

                  {essayResult.grammarIssues?.length > 0 && (
                    <div className="space-y-0.5 text-red-800">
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
