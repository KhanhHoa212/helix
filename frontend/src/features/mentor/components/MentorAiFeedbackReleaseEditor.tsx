import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { CheckCircle, EyeOff, Send } from "lucide-react";
import { Badge, Button, Field, InlineNotice } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { mentorText } from "@/features/mentor/i18n";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type {
  EssayQuestionResult,
  ReleasedEssayQuestionFeedback,
  SubmissionAiFeedback,
} from "@/features/submissions/types";

// Mirrors ApproveSubmissionAiFeedbackCommandValidator.
const MAX_OVERALL = 4000;
const MAX_SUMMARY = 2000;
const MAX_LIST_ITEMS = 15;
const MAX_LIST_ITEM = 500;

interface QuestionDraft {
  questionId: string;
  maxPoints: number;
  evaluationSummary: string;
  strengths: string;
  improvements: string;
  grammarIssues: string;
  vocabularyNotes: string;
}

const toLines = (items?: string[] | null) => (items ?? []).join("\n");
const fromLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function parseResults(json?: string | null): EssayQuestionResult[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as EssayQuestionResult[]) : [];
  } catch {
    return [];
  }
}

function toDraft(item: EssayQuestionResult): QuestionDraft {
  return {
    questionId: item.questionId,
    maxPoints: item.maxPoints,
    evaluationSummary: item.evaluationSummary ?? "",
    strengths: toLines(item.strengths),
    improvements: toLines(item.improvements),
    grammarIssues: toLines(item.grammarIssues),
    vocabularyNotes: toLines(item.vocabularyNotes),
  };
}

function listError(text: string): string | undefined {
  const items = fromLines(text);
  if (items.length > MAX_LIST_ITEMS)
    return mentorText("aiReleaseMaxLines", { max: MAX_LIST_ITEMS });
  if (items.some((item) => item.length > MAX_LIST_ITEM))
    return mentorText("aiReleaseMaxLineChars", { max: MAX_LIST_ITEM });
  return undefined;
}

interface MentorAiFeedbackReleaseEditorProps {
  submissionId: number;
  aiFeedback: SubmissionAiFeedback;
  aiResults: EssayQuestionResult[];
}

/**
 * Mentor review gate for AI essay feedback (BR-29): nothing AI-generated reaches the student
 * until the assigned mentor approves it here, optionally after editing. AI points are never
 * released; the mentor's grade is the only score the student sees.
 *
 * Mount with `key={aiFeedback.updatedAt}` so the draft resets when the server copy changes.
 */
export const MentorAiFeedbackReleaseEditor: React.FC<
  MentorAiFeedbackReleaseEditorProps
> = ({ submissionId, aiFeedback, aiResults }) => {
  const queryClient = useQueryClient();
  const isApproved = aiFeedback.reviewStatus === "Approved";

  const initialQuestions = React.useMemo(() => {
    // Re-editing starts from what the student currently sees; first review starts from AI.
    const released = isApproved
      ? parseResults(aiFeedback.releasedPerQuestionJson)
      : [];
    const source = released.length > 0 ? released : aiResults;
    return source.map(toDraft);
  }, [isApproved, aiFeedback.releasedPerQuestionJson, aiResults]);

  const [isEditing, setIsEditing] = React.useState(false);
  const [overall, setOverall] = React.useState(
    (isApproved
      ? aiFeedback.releasedOverallFeedback
      : aiFeedback.overallFeedback) ?? "",
  );
  const [questions, setQuestions] =
    React.useState<QuestionDraft[]>(initialQuestions);
  const [showErrors, setShowErrors] = React.useState(false);

  const updateQuestion = (
    index: number,
    field: keyof Omit<QuestionDraft, "questionId" | "maxPoints">,
    value: string,
  ) =>
    setQuestions((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    );

  const overallError =
    overall.length > MAX_OVERALL
      ? mentorText("aiReleaseMaxChars", { max: MAX_OVERALL })
      : undefined;
  const questionErrors = questions.map((q) => ({
    evaluationSummary: !q.evaluationSummary.trim()
      ? mentorText("aiReleaseSummaryRequired")
      : q.evaluationSummary.length > MAX_SUMMARY
        ? mentorText("aiReleaseMaxChars", { max: MAX_SUMMARY })
        : undefined,
    strengths: listError(q.strengths),
    improvements: listError(q.improvements),
    grammarIssues: listError(q.grammarIssues),
    vocabularyNotes: listError(q.vocabularyNotes),
  }));
  const isEmpty = !overall.trim() && questions.length === 0;
  const hasErrors =
    Boolean(overallError) ||
    isEmpty ||
    questionErrors.some((errors) => Object.values(errors).some(Boolean));

  const approve = useMutation({
    mutationFn: () => {
      const payload: ReleasedEssayQuestionFeedback[] = questions.map((q) => ({
        questionId: q.questionId,
        evaluationSummary: q.evaluationSummary.trim(),
        strengths: fromLines(q.strengths),
        improvements: fromLines(q.improvements),
        grammarIssues: fromLines(q.grammarIssues),
        vocabularyNotes: fromLines(q.vocabularyNotes),
        // Not shown to or editable by the mentor here, so never released.
        contentAnalysis: null,
      }));
      return submissionAiFeedbackApi.approveAiFeedback(submissionId, {
        overallFeedback: overall.trim() || null,
        questions: payload,
        expectedUpdatedAt: aiFeedback.updatedAt ?? "",
      });
    },
    onSuccess: async () => {
      toast.success(mentorText("aiReleaseSuccess"));
      setIsEditing(false);
      await queryClient.invalidateQueries({
        queryKey: ["submission-ai-feedback", submissionId],
      });
    },
  });

  const handleApprove = () => {
    setShowErrors(true);
    if (hasErrors || approve.isPending) return;
    approve.mutate();
  };

  const handleCancel = () => {
    setOverall(
      (isApproved
        ? aiFeedback.releasedOverallFeedback
        : aiFeedback.overallFeedback) ?? "",
    );
    setQuestions(initialQuestions);
    setShowErrors(false);
    approve.reset();
    setIsEditing(false);
  };

  const apiError = approve.isError ? normalizeApiError(approve.error) : null;

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isApproved ? (
            <CheckCircle
              size={14}
              className="text-emerald-600"
              aria-hidden="true"
            />
          ) : (
            <EyeOff size={14} className="text-amber-600" aria-hidden="true" />
          )}
          <strong className="text-ink">{mentorText("aiReleaseTitle")}</strong>
          {isApproved ? (
            <Badge tone="success">{mentorText("aiReleaseShared")}</Badge>
          ) : (
            <Badge tone="warning">{mentorText("aiReleaseNotShared")}</Badge>
          )}
        </div>
        {!isEditing && (
          <Button
            type="button"
            size="sm"
            variant={isApproved ? "secondary" : "primary"}
            icon={Send}
            onClick={() => setIsEditing(true)}
          >
            {isApproved
              ? mentorText("aiReleaseEditAction")
              : mentorText("aiReleaseReviewAction")}
          </Button>
        )}
      </div>

      <p className="text-ink-muted leading-relaxed">
        {isApproved
          ? `${mentorText("aiReleaseApprovedBy", {
              name: aiFeedback.reviewedByName ?? "—",
              date: formatDateTime(aiFeedback.reviewedAt),
            })} ${mentorText("aiReleaseApprovedNote")}`
          : mentorText("aiReleasePendingNote")}
      </p>

      {isEditing && (
        <div className="space-y-3">
          {apiError && (
            <InlineNotice
              tone="danger"
              title={mentorText("aiReleaseFailedTitle")}
            >
              {apiError.message}
            </InlineNotice>
          )}

          <Field
            label={mentorText("aiReleaseOverall")}
            error={showErrors ? overallError : undefined}
            hint={mentorText("aiReleaseOverallHint")}
          >
            <AutoGrowTextarea
              rows={3}
              value={overall}
              onChange={(event) => setOverall(event.target.value)}
            />
          </Field>

          {questions.map((question, index) => {
            const errors = questionErrors[index];
            return (
              <fieldset
                key={question.questionId}
                className="rounded-md border border-line p-3 space-y-2.5"
              >
                <legend className="px-1 font-bold text-ink">
                  {mentorText("aiReleaseQuestionLegend", {
                    id: question.questionId,
                    points: question.maxPoints,
                  })}
                </legend>
                <Field
                  label={mentorText("aiReleaseSummary")}
                  required
                  error={showErrors ? errors.evaluationSummary : undefined}
                >
                  <AutoGrowTextarea
                    rows={2}
                    value={question.evaluationSummary}
                    onChange={(event) =>
                      updateQuestion(
                        index,
                        "evaluationSummary",
                        event.target.value,
                      )
                    }
                  />
                </Field>
                <div className="grid gap-2.5 md:grid-cols-2">
                  <Field
                    label={mentorText("aiReleaseStrengths")}
                    hint={mentorText("aiReleaseOnePerLine")}
                    error={showErrors ? errors.strengths : undefined}
                  >
                    <AutoGrowTextarea
                      rows={2}
                      value={question.strengths}
                      onChange={(event) =>
                        updateQuestion(index, "strengths", event.target.value)
                      }
                    />
                  </Field>
                  <Field
                    label={mentorText("aiReleaseImprovements")}
                    hint={mentorText("aiReleaseOnePerLine")}
                    error={showErrors ? errors.improvements : undefined}
                  >
                    <AutoGrowTextarea
                      rows={2}
                      value={question.improvements}
                      onChange={(event) =>
                        updateQuestion(
                          index,
                          "improvements",
                          event.target.value,
                        )
                      }
                    />
                  </Field>
                  <Field
                    label={mentorText("aiReleaseGrammar")}
                    hint={mentorText("aiReleaseOnePerLine")}
                    error={showErrors ? errors.grammarIssues : undefined}
                  >
                    <AutoGrowTextarea
                      rows={2}
                      value={question.grammarIssues}
                      onChange={(event) =>
                        updateQuestion(
                          index,
                          "grammarIssues",
                          event.target.value,
                        )
                      }
                    />
                  </Field>
                  <Field
                    label={mentorText("aiReleaseVocabulary")}
                    hint={mentorText("aiReleaseOnePerLine")}
                    error={showErrors ? errors.vocabularyNotes : undefined}
                  >
                    <AutoGrowTextarea
                      rows={2}
                      value={question.vocabularyNotes}
                      onChange={(event) =>
                        updateQuestion(
                          index,
                          "vocabularyNotes",
                          event.target.value,
                        )
                      }
                    />
                  </Field>
                </div>
              </fieldset>
            );
          })}

          {showErrors && isEmpty && (
            <p className="text-[var(--red-700)]" role="alert">
              {mentorText("aiReleaseEmpty")}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleCancel}
              disabled={approve.isPending}
            >
              {mentorText("aiReleaseCancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              icon={CheckCircle}
              isLoading={approve.isPending}
              disabled={approve.isPending}
              onClick={handleApprove}
            >
              {mentorText("aiReleaseApproveAction")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
