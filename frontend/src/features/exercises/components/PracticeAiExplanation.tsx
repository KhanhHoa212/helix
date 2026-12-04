import { Lightbulb } from "lucide-react";
import { matchesExerciseAnswer } from "@/components/common/exerciseAnswerFeedback";
import { useTranslation } from "@/shared/i18n";
import { parseFeedbackContent } from "@/features/exercises/hooks/useExerciseAiFeedback";
import type {
  ExerciseQuestion,
  FeedbackItem,
} from "@/features/exercises/types";

/** Ids of the wrong options the student picked (mirrors the server review rule). */
function selectedWrongOptionIds(
  question: ExerciseQuestion,
  value: string,
): string[] {
  if (!question.options.length) return [];
  if (matchesExerciseAnswer(question.kind, value, question.acceptedAnswers)) {
    return [];
  }
  if (question.kind === "MultipleChoice") {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter((id) => id && !question.acceptedAnswers.includes(id));
  }
  if (question.kind === "SingleChoice" || question.kind === "TrueFalse") {
    return value.trim() ? [value.trim()] : [];
  }
  return [];
}

/**
 * Practice-mode explanation in the mentor preview. Shows only the approved AI
 * explanation record, the same source students see after submitting.
 */
export function PracticeAiExplanation({
  question,
  feedback,
  value,
}: {
  question: ExerciseQuestion;
  feedback: FeedbackItem | undefined;
  value: string;
}) {
  const { t } = useTranslation();
  const content =
    feedback?.status === "Approved"
      ? parseFeedbackContent(feedback.activeContentJson)
      : null;

  if (!content?.explanation?.trim()) {
    return (
      <p className="mt-2 text-xs italic text-ink-muted">
        {t("aiFeedback.practiceNoExplanation")}
      </p>
    );
  }

  const selectedExplanation = selectedWrongOptionIds(question, value)
    .map((id) => content.incorrectOptionExplanations?.[id]?.trim())
    .filter((text): text is string => Boolean(text))
    .join("; ");

  return (
    <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/50 p-2.5 text-xs text-amber-950">
      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
      <div className="min-w-0 space-y-1.5">
        <strong className="block text-[10px] font-bold uppercase tracking-wider text-amber-900">
          {t("common:exerciseUi.explanation")}
        </strong>
        {content.translation && (
          <p className="whitespace-pre-wrap leading-relaxed">
            <strong className="font-semibold">
              {t("aiFeedback.translationLabel")}{" "}
            </strong>
            {content.translation}
          </p>
        )}
        <p className="whitespace-pre-wrap leading-relaxed">
          {content.translation && (
            <strong className="font-semibold">
              {t("aiFeedback.analysisLabel")}{" "}
            </strong>
          )}
          {content.explanation}
        </p>
        {selectedExplanation && (
          <div className="rounded-md border border-amber-200/80 bg-amber-50/70 px-2.5 py-2">
            <p className="leading-relaxed">
              <strong className="font-semibold">
                {t("aiFeedback.practiceSelectedOption")}{" "}
              </strong>
              {selectedExplanation}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
