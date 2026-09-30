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
  fillBlank?: boolean;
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
  fillBlank,
  value,
  onChange,
  disabled,
  imageUrl,
  onImageLoad,
  onImageError,
}: AnswerQuestionProps) {
  const fragments = fillBlank
    ? prompt
        .replace(/<u>(_{4,}|…[.…]*)<\/u>/g, "$1")
        .split(/(?:_{4,}|…[.…]*|\.{5,})/g)
    : [];
  const blankValues = value.split("\n");
  const updateBlank = (index: number, next: string) => {
    const values = Array.from(
      { length: Math.max(1, fragments.length - 1) },
      (_, i) => blankValues[i] ?? "",
    );
    values[index] = next;
    onChange(values.join("\n"));
  };
  return (
    <fieldset
      id={`question-${id}`}
      className="min-w-0 scroll-mt-32 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8"
      disabled={disabled}
    >
      <legend className="sr-only">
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
      {!fillBlank && (
        <p
          id={`${id}-prompt`}
          className="mb-6 whitespace-pre-wrap break-words text-lg font-medium leading-8"
        >
          <ExerciseText text={prompt} />
        </p>
      )}
      {fillBlank && (
        <div
          id={`${id}-prompt`}
          className="mb-6 whitespace-pre-wrap break-words text-lg font-medium leading-10"
        >
          {fragments.map((part, index) => (
            <span key={index}>
              <ExerciseText text={part} />
              {index < fragments.length - 1 && (
                <input
                  aria-label={`Question ${number}, blank ${index + 1}`}
                  value={blankValues[index] ?? ""}
                  onChange={(event) => updateBlank(index, event.target.value)}
                  maxLength={2000}
                  className="mx-1 inline-block w-36 max-w-full rounded-lg border border-line bg-surface px-2 py-1 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700"
                />
              )}
            </span>
          ))}
          {fragments.length === 1 && (
            <input
              aria-label={`Question ${number}, answer`}
              value={blankValues[0] ?? ""}
              onChange={(event) => updateBlank(0, event.target.value)}
              maxLength={2000}
              className="mt-2 block w-full rounded-lg border border-line p-2 text-base"
            />
          )}
        </div>
      )}
      {options.length ? (
        <div className="grid gap-3">
          {options.map((option, index) => (
            <label
              key={option.id}
              className={cn(
                "relative flex min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2",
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
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-full border text-sm font-semibold",
                  value === option.id
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-line bg-surface-muted text-brand-800",
                )}
              >
                {String.fromCharCode(65 + index)}
              </span>
              <span className="min-w-0 whitespace-pre-wrap break-words text-base leading-7">
                <ExerciseText text={option.text} />
              </span>
            </label>
          ))}
        </div>
      ) : fillBlank ? null : multiline ? (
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
