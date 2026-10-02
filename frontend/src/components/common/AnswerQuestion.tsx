import { useState } from "react";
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
  onRetryImage?: () => Promise<void> | void;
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
  onRetryImage,
}: AnswerQuestionProps) {
  const [prevImageUrl, setPrevImageUrl] = useState(imageUrl);
  const [imageError, setImageError] = useState(false);
  const [retrying, setRetrying] = useState(false);

  if (prevImageUrl !== imageUrl) {
    setPrevImageUrl(imageUrl);
    setImageError(false);
  }
  const fragments = fillBlank
    ? prompt
        .replace(/<u>(_{4,}|…[.…]*)<\/u>/g, "$1")
        .split(/(?:_{4,}|…[.…]*|\.{5,})/g)
    : [];
  const blankValues = value.split("\n");
  const longContext = context.length > 600 || context.split("\n").length > 8;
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
      <div
        className={cn(
          "min-w-0",
          longContext &&
            "xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start xl:gap-6",
        )}
      >
        {context &&
          (longContext ? (
            <details
              open
              className="mb-5 min-w-0 rounded-xl border border-line bg-surface-muted xl:sticky xl:top-24 xl:mb-0"
            >
              <summary className="cursor-pointer p-4 font-semibold text-ink">
                Text for this question{" "}
                <span className="text-sm font-normal text-ink-muted">
                  · Scroll to read all
                </span>
              </summary>
              <div
                role="region"
                aria-label={`Reference text for question ${number}`}
                tabIndex={0}
                className="max-h-64 max-w-full overflow-y-auto whitespace-pre-wrap break-words border-t border-line p-4 text-base leading-8 sm:max-h-80 xl:max-h-[calc(100vh-14rem)]"
              >
                <ExerciseText text={context} />
              </div>
            </details>
          ) : (
            <div className="mb-4 whitespace-pre-wrap break-words rounded-xl bg-surface-muted p-4 text-sm leading-7">
              <ExerciseText text={context} />
            </div>
          ))}
        <div className="min-w-0">
          {imageUrl && (
            <div className="mb-4 space-y-2">
              <img
                key={imageUrl}
                src={imageUrl}
                onLoad={() => {
                  setImageError(false);
                  onImageLoad?.();
                }}
                onError={() => {
                  setImageError(true);
                  onImageError?.();
                }}
                alt={`Source image/context for question ${number}`}
                className={cn(
                  "max-h-[650px] max-w-full object-contain",
                  imageError && "hidden",
                )}
              />
              {imageError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2"
                >
                  <p className="font-semibold">
                    Unable to load question image.
                  </p>
                  <p className="text-xs text-red-700">
                    This question requires an image to answer accurately. Please
                    check your connection and retry.
                  </p>
                  {onRetryImage && (
                    <button
                      type="button"
                      disabled={retrying}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      onClick={async () => {
                        setRetrying(true);
                        try {
                          await onRetryImage();
                        } finally {
                          setRetrying(false);
                        }
                      }}
                    >
                      {retrying ? "Retrying…" : "Retry loading image"}
                    </button>
                  )}
                </div>
              )}
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-sm text-brand-700 underline"
              >
                Open full image
              </a>
            </div>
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
                      onChange={(event) =>
                        updateBlank(index, event.target.value)
                      }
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
        </div>
      </div>
    </fieldset>
  );
}
