import { cn } from "@/shared/utils/cn";
import ExerciseText from "@/components/common/ExerciseText";

interface AnswerQuestionProps {
  id: string;
  number: number;
  prompt: string;
  context: string;
  points: number;
  options: { id: string; text: string }[];
  multiline?: boolean;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  imageUrl?: string;
  onImageLoad?: () => void;
  onImageError?: () => void;
}
export default function AnswerQuestion({
  id,
  number,
  prompt,
  context,
  points,
  options,
  multiline,
  value,
  onChange,
  disabled,
  imageUrl,
  onImageLoad,
  onImageError,
}: AnswerQuestionProps) {
  return (
    <fieldset
      id={`question-${id}`}
      className="min-w-0 scroll-mt-32 rounded-2xl border border-line bg-surface p-5 sm:p-6"
      disabled={disabled}
    >
      <legend className="px-2 text-sm font-bold text-brand-800">
        Question {number} · {points} points
      </legend>
      {context && (
        <div className="mb-4 whitespace-pre-wrap break-words rounded-xl bg-surface-muted p-4 text-sm leading-7">
          <ExerciseText text={context} />
        </div>
      )}
      {imageUrl && (
        <img
          key={imageUrl}
          src={imageUrl}
          onLoad={onImageLoad}
          onError={onImageError}
          alt={`Source image/context for question ${number}`}
          className="mb-4 max-h-[650px] max-w-full object-contain"
        />
      )}
      <p
        id={`${id}-prompt`}
        className="mb-4 whitespace-pre-wrap break-words font-semibold leading-7"
      >
        <ExerciseText text={prompt} />
      </p>
      {options.length ? (
        <div className="grid gap-3">
          {options.map((option) => (
            <label
              key={option.id}
              className={cn(
                "flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-4",
                value === option.id
                  ? "border-brand-600 bg-brand-50"
                  : "border-line hover:bg-surface-muted",
              )}
            >
              <input
                type="radio"
                name={id}
                value={option.id}
                checked={value === option.id}
                onChange={() => onChange(option.id)}
                className="mt-1 h-4 w-4 shrink-0 accent-brand-700"
              />
              <span className="min-w-0 whitespace-pre-wrap break-words text-sm leading-6">
                {/^[A-H]$/.test(option.id) && (
                  <span className="mr-2 font-semibold">{option.id}.</span>
                )}
                <ExerciseText text={option.text} />
              </span>
            </label>
          ))}
        </div>
      ) : multiline ? (
        <textarea
          aria-labelledby={`${id}-prompt`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={20000}
          rows={6}
          className="w-full rounded-xl border border-line p-3"
        />
      ) : (
        <input
          aria-labelledby={`${id}-prompt`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={20000}
          className="w-full rounded-xl border border-line p-3"
          placeholder="Enter your answer…"
        />
      )}
    </fieldset>
  );
}
