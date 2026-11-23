import { useTranslation } from "@/shared/i18n";

import { mentorText } from "@/features/mentor/i18n";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X, Eye, BookOpen, AlertCircle, Sparkles } from "lucide-react";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { ExerciseAudioPlayer } from "@/features/exercises/components/ExerciseAudioPlayer";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import SourceCropPreview from "@/components/common/SourceCropPreview";
import { Modal } from "@/components/ui";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { normalizeApiError } from "@/shared/api/apiError";
import type {
  QuestionKind,
  ExerciseQuestion,
} from "@/features/exercises/types";

interface ExercisePreviewModalProps {
  assignmentId: number;
  title: string;
  isOpen: boolean;
  onClose: () => void;
}

export function ExercisePreviewModal({
  assignmentId,
  title,
  isOpen,
  onClose,
}: ExercisePreviewModalProps) {
  useTranslation("mentor");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [prevAssignmentId, setPrevAssignmentId] = useState(assignmentId);

  // Reset local preview answers during render when switching assignment
  if (prevAssignmentId !== assignmentId) {
    setPrevAssignmentId(assignmentId);
    setAnswers({});
  }

  const {
    data: review,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["exercise-preview", assignmentId],
    queryFn: ({ signal }) => exercisesApi.review(assignmentId, signal),
    enabled: isOpen && !!assignmentId,
  });

  if (!isOpen) return null;

  const questions: ExerciseQuestion[] = review?.draft?.questions || [];

  return (
    <Modal
      open
      title={title || mentorText("exercisePreview")}
      onClose={onClose}
      size="lg"
      hideHeader
      contentClassName="flex flex-col overflow-hidden p-0"
    >
      <div className="relative flex min-h-0 flex-1 flex-col w-full max-w-4xl rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-brand-50 text-brand-700 border border-brand-200/60">
              <Eye className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-700 bg-brand-50 px-2 py-0.5 rounded">
                  {mentorText("studentPreviewMode")}{" "}
                </span>
                {review?.maxScore && (
                  <span className="text-[11px] font-semibold text-ink-3">
                    {mentorText("maxScore2")} {review.maxScore}{" "}
                    {mentorText("pts")}{" "}
                  </span>
                )}
              </div>
              <h2
                id="preview-modal-title"
                className="text-base font-bold text-ink truncate mt-0.5"
              >
                {title || review?.title || mentorText("exercisePreview")}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={mentorText("closePreview")}
            className="p-1.5 rounded-lg text-ink-3 hover:text-ink hover:bg-surface-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Notice Bar */}
        <div className="flex items-center gap-2 px-6 py-2.5 bg-brand-50/70 border-b border-brand-100 text-xs text-brand-900 shrink-0">
          <Sparkles className="h-4 w-4 text-brand-600 shrink-0" />
          <span>
            {mentorText(
              "thisSimulatesTheStudentTestTakingInterfaceMentorsCanTestSelectingChoices",
            )}{" "}
          </span>
        </div>

        {/* Modal Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 space-y-6">
          {isLoading ? (
            <SkeletonState />
          ) : isError ? (
            <ErrorState
              error={normalizeApiError(error)}
              onRetry={() => void refetch()}
            />
          ) : questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-12 text-center">
              <BookOpen className="h-10 w-10 text-ink-3 mx-auto mb-2" />
              <div className="text-sm font-bold text-ink">
                {mentorText("noQuestionsCreatedYet")}{" "}
              </div>
              <p className="text-xs text-ink-2 mt-1 max-w-sm mx-auto">
                {mentorText(
                  "thisExerciseHasNoQuestionContentClickContinueEditingToAddMultiple",
                )}{" "}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {questions.map((q: ExerciseQuestion, idx: number) => {
                const qKind = (q.kind || "SingleChoice") as QuestionKind;
                const isFillBlank = qKind === "FillBlank";
                const isEssay = qKind === "Essay";
                const isMultipleChoice = qKind === "MultipleChoice";

                return (
                  <div
                    key={q.id || idx}
                    className="p-5 rounded-xl border border-line bg-surface shadow-2xs hover:border-brand-200 transition-colors"
                  >
                    {q.audio && (
                      <ExerciseAudioPlayer
                        assignmentId={assignmentId}
                        storageKey={q.audio.storageKey}
                      />
                    )}
                    {q.image &&
                      review?.pages.find(
                        (page) => page.number === q.image?.page,
                      )?.imageUrl && (
                        <SourceCropPreview
                          src={
                            review.pages.find(
                              (page) => page.number === q.image?.page,
                            )!.imageUrl
                          }
                          naturalSize={
                            review.pages.find(
                              (page) => page.number === q.image?.page,
                            )?.method === "docx-image"
                          }
                          {...q.image}
                        />
                      )}
                    <AnswerQuestion
                      id={q.id || String(idx)}
                      number={idx + 1}
                      prompt={q.prompt || ""}
                      context={q.context || ""}
                      points={q.points || 1}
                      options={q.options || []}
                      multiline={isEssay}
                      fillBlank={isFillBlank}
                      multipleChoice={isMultipleChoice}
                      value={answers[q.id || String(idx)] || ""}
                      onChange={(val) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id || String(idx)]: val,
                        }))
                      }
                    />

                    {q.explanation && (
                      <div className="mt-4 pt-3 border-t border-line/60 flex items-start gap-2 text-xs text-ink-2">
                        <AlertCircle className="h-3.5 w-3.5 text-accent-600 mt-0.5 shrink-0" />
                        <div>
                          <strong className="text-ink font-semibold">
                            {mentorText("mentorNoteExplanation")}{" "}
                          </strong>
                          <span>{q.explanation}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-line bg-surface-2/40 shrink-0">
          <span className="text-xs text-ink-3">
            {questions.length} {mentorText("questionsInThisExercise")}{" "}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold rounded-lg border border-line bg-surface text-ink hover:bg-surface-2 transition-colors"
          >
            {mentorText("closePreview")}{" "}
          </button>
        </div>
      </div>
    </Modal>
  );
}
