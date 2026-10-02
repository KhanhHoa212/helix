import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import SourceCropPreview from "@/components/common/SourceCropPreview";
import type { ExerciseQuestion, SourcePage } from "@/features/exercises/types";
import { cn } from "@/shared/utils/cn";

interface ExercisePreviewProps {
  questions: ExerciseQuestion[];
  pages: SourcePage[];
  selected: number;
  values: Record<string, string>;
  onSelect: (index: number) => void;
  onAnswer: (questionId: string, value: string) => void;
}

export default function ExercisePreview({
  questions,
  pages,
  selected,
  values,
  onSelect,
  onAnswer,
}: ExercisePreviewProps) {
  const question = questions[selected];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:gap-8">
      <aside
        aria-label="Preview question controls"
        className="min-w-0 space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:p-6"
      >
        <h2 className="text-lg font-bold">
          {question
            ? `Question ${selected + 1} / ${questions.length}`
            : "No questions yet"}
        </h2>
        <p className="text-sm text-ink-muted">
          {question?.options.length ? "Choose one answer" : "Write your answer"}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={ArrowLeft}
            disabled={selected === 0}
            onClick={() => onSelect(selected - 1)}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={ArrowRight}
            disabled={selected >= questions.length - 1}
            onClick={() => onSelect(selected + 1)}
          >
            Next
          </Button>
        </div>
        <p className="border-t border-line pt-4 text-sm font-semibold">
          Question list
        </p>
        <nav
          aria-label="Preview question navigation"
          className="grid max-h-64 grid-cols-4 gap-2 overflow-auto p-1"
        >
          {questions.map((q, i) => (
            <button
              key={q.id}
              type="button"
              aria-label={`Preview question ${i + 1}`}
              aria-current={i === selected ? "step" : undefined}
              onClick={() => onSelect(i)}
              className={cn(
                "grid min-h-11 place-items-center rounded-lg border text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700",
                i === selected
                  ? "border-brand-700 bg-brand-700 text-white"
                  : values[q.id]?.trim()
                    ? "border-green-300 bg-green-50 text-green-800"
                    : "border-line hover:bg-brand-50",
              )}
            >
              {i + 1}
            </button>
          ))}
        </nav>
        <p className="text-xs text-ink-muted">
          Preview only · Answers are not submitted.
        </p>
      </aside>
      <section
        aria-label="Preview current question"
        className="min-w-0 space-y-4"
      >
        {question ? (
          <div key={question.id}>
            {question.image && (
              <SourceCropPreview
                src={
                  pages.find((p) => p.number === question.image!.page)
                    ?.imageUrl ?? ""
                }
                {...question.image}
              />
            )}
            <AnswerQuestion
              number={selected + 1}
              {...question}
              value={values[question.id] ?? ""}
              onChange={(value) => onAnswer(question.id, value)}
              multiline={question.kind === "Essay"}
              fillBlank={question.kind === "FillBlank"}
            />
          </div>
        ) : (
          <p className="rounded-2xl border border-line bg-surface p-6">
            Return to editing to add a question.
          </p>
        )}
      </section>
    </div>
  );
}
