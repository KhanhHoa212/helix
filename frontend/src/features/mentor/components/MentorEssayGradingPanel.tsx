import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Badge } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type {
  EssayQuestionResult,
  SubmissionAiFeedback,
} from "@/features/submissions/types";
import {
  FileCheck2,
  CheckCircle,
  AlertCircle,
  BookOpen,
  ArrowDownToLine,
} from "lucide-react";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import { MentorAiFeedbackReleaseEditor } from "@/features/mentor/components/MentorAiFeedbackReleaseEditor";
import { MentorAiReEvaluateControl } from "@/features/mentor/components/MentorAiReEvaluateControl";

interface MentorEssayGradingPanelProps {
  submissionId: number;
  onApplyScore?: (score: number) => void;
  onAppendFeedback?: (feedback: string) => void;
}

export const MentorEssayGradingPanel: React.FC<
  MentorEssayGradingPanelProps
> = ({ submissionId, onApplyScore, onAppendFeedback }) => {
  const [isTakingLonger, setIsTakingLonger] = React.useState(false);
  const pollCountRef = React.useRef(0);
  const restartPolling = () => {
    pollCountRef.current = 0;
    setIsTakingLonger(false);
  };
  const {
    data: aiFeedback,
    isLoading,
    isError,
    error,
  } = useQuery<SubmissionAiFeedback>({
    queryKey: ["submission-ai-feedback", submissionId],
    queryFn: ({ signal }) => {
      pollCountRef.current += 1;
      if (pollCountRef.current >= 20) {
        setIsTakingLonger(true);
      }
      return submissionAiFeedbackApi.getAiFeedback(submissionId, signal);
    },
    retry: 1,
    refetchInterval: (query) => {
      if (pollCountRef.current >= 20) return false;
      const status = query.state.data?.generationStatus;
      return status === "Pending" || status === "Processing" ? 3000 : false;
    },
  });

  if (isLoading) {
    return (
      <div className="rounded-xl border border-line bg-surface-muted p-3 text-xs text-ink-muted flex items-center gap-2">
        <DolphinSpinner size={15} className="text-brand-600" />
        <span>Loading AI essay assessment...</span>
      </div>
    );
  }

  if (isError) {
    const apiError = normalizeApiError(error);
    if (apiError.status === 404) {
      return null;
    }
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
        <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">AI Essay Evaluation Unavailable</p>
          <p className="mt-0.5 text-amber-800">{apiError.message}</p>
        </div>
      </div>
    );
  }

  if (!aiFeedback) {
    return null;
  }

  if (aiFeedback.generationStatus === "Failed") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
        <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">AI Essay Evaluation Failed</p>
          <p className="mt-0.5 text-amber-800">
            {aiFeedback.failureReason ||
              "AI could not analyze essay answers for this submission. Please grade manually."}
          </p>
          <div className="mt-2">
            <MentorAiReEvaluateControl
              submissionId={submissionId}
              aiFeedback={aiFeedback}
              onReEvaluationRequested={restartPolling}
            />
          </div>
        </div>
      </div>
    );
  }

  if (
    aiFeedback.generationStatus === "Pending" ||
    aiFeedback.generationStatus === "Processing"
  ) {
    return (
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 flex items-center gap-2">
        {isTakingLonger ? (
          <AlertCircle size={15} className="text-amber-600 shrink-0" />
        ) : (
          <DolphinSpinner size={15} className="text-blue-600 shrink-0" />
        )}
        <span>
          {isTakingLonger
            ? "AI essay evaluation is taking longer than expected. Please check back later or grade manually."
            : "AI is currently evaluating essay answers... Please refresh shortly."}
        </span>
      </div>
    );
  }

  let essayBreakdowns: EssayQuestionResult[] = [];
  if (aiFeedback.perQuestionJson) {
    try {
      essayBreakdowns = JSON.parse(aiFeedback.perQuestionJson);
    } catch {
      // JSON parse fallback
    }
  }

  if (essayBreakdowns.length === 0 && !aiFeedback.failureReason) {
    return null;
  }

  return (
    <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-200/70 pb-2.5">
        <div className="flex items-center gap-2">
          <FileCheck2 size={16} className="text-brand-700" />
          <strong className="text-xs font-bold text-brand-900">
            AI Provisional Essay Evaluation
          </strong>
          <Badge tone="info" className="text-[10px] font-bold">
            PROVISIONAL
          </Badge>
        </div>

        {aiFeedback.suggestedScore != null && onApplyScore && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={ArrowDownToLine}
            onClick={() => onApplyScore(aiFeedback.suggestedScore!)}
            className="text-xs text-brand-700 hover:bg-brand-100/70"
          >
            Apply Suggested Score ({aiFeedback.suggestedScore})
          </Button>
        )}
      </div>

      <MentorAiReEvaluateControl
        submissionId={submissionId}
        aiFeedback={aiFeedback}
        onReEvaluationRequested={restartPolling}
      />

      {aiFeedback.failureReason && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex items-start gap-2">
          <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
          <span>
            {aiFeedback.failureReason} Suggested score may omit unevaluated
            essay question(s); please review manually.
          </span>
        </div>
      )}

      {aiFeedback.suggestedScore != null && (
        <div className="text-xs text-brand-950 flex items-center justify-between">
          <span>AI Suggested Total:</span>
          <span className="font-bold text-sm text-brand-900">
            {aiFeedback.suggestedScore} pts
          </span>
        </div>
      )}

      {/* Per-essay breakdown */}
      {essayBreakdowns.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {essayBreakdowns.map((item) => (
            <div
              key={item.questionId}
              className="space-y-2 rounded-xl border border-brand-200/60 bg-surface p-3 text-xs"
            >
              <div className="flex items-center justify-between font-bold text-ink">
                <span>Question {item.questionId}</span>
                <span className="text-brand-800">
                  {item.suggestedPoints ?? "—"} / {item.maxPoints} pts
                </span>
              </div>

              <p className="text-ink-muted leading-relaxed">
                {item.evaluationSummary}
              </p>

              {item.strengths?.length > 0 && (
                <div className="space-y-0.5">
                  <span className="font-semibold text-emerald-800 flex items-center gap-1">
                    <CheckCircle size={12} /> Strengths:
                  </span>
                  <ul className="list-disc list-inside text-emerald-950 pl-1 space-y-0.5">
                    {item.strengths.map((str, i) => (
                      <li key={i}>{str}</li>
                    ))}
                  </ul>
                </div>
              )}

              {item.improvements?.length > 0 && (
                <div className="space-y-0.5">
                  <span className="font-semibold text-amber-800 flex items-center gap-1">
                    <AlertCircle size={12} /> Areas for Improvement:
                  </span>
                  <ul className="list-disc list-inside text-amber-950 pl-1 space-y-0.5">
                    {item.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>
              )}

              {item.grammarIssues?.length > 0 && (
                <div className="space-y-0.5">
                  <span className="font-semibold text-red-800 flex items-center gap-1">
                    <BookOpen size={12} /> Grammar / Accuracy:
                  </span>
                  <ul className="list-disc list-inside text-red-950 pl-1 space-y-0.5">
                    {item.grammarIssues.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}

              {onAppendFeedback && (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      onAppendFeedback(
                        `[Question ${item.questionId} Feedback]: ${item.evaluationSummary}\n- Strengths: ${item.strengths?.join(", ")}\n- Suggestions: ${item.improvements?.join(", ")}`,
                      )
                    }
                    className="text-[11px] text-brand-700 hover:underline font-semibold"
                  >
                    + Copy to feedback field
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {aiFeedback.overallFeedback && essayBreakdowns.length === 0 && (
        <p className="text-xs text-brand-950 whitespace-pre-wrap">
          {aiFeedback.overallFeedback}
        </p>
      )}

      <MentorAiFeedbackReleaseEditor
        key={aiFeedback.updatedAt ?? "initial"}
        submissionId={submissionId}
        aiFeedback={aiFeedback}
        aiResults={essayBreakdowns}
      />

      <p className="text-[11px] text-ink-muted italic">
        * AI assessment is strictly assistive (BR-29). The mentor always
        determines and submits the official grade.
      </p>
    </div>
  );
};
