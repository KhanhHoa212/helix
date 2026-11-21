import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { CheckCircle2, XCircle, Lightbulb, AlertCircle } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import ExerciseText from "@/components/common/ExerciseText";
import { matchesExerciseAnswer } from "@/components/common/exerciseAnswerFeedback";

interface AnswerQuestionProps {
  id: string;
  number: number;
  prompt: string;
  context: string;
  points: number;
  options: { id: string; text: string }[];
  multipleChoice?: boolean;
  multiline?: boolean;
  fillBlank?: boolean;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  imageUrl?: string;
  onImageLoad?: () => void;
  onImageError?: () => void;
  onRetryImage?: () => Promise<void> | void;
  // Practice Mode props
  practiceMode?: boolean;
  acceptedAnswers?: string[];
  explanation?: string | null;
  showAnswerKey?: boolean;
  /**
   * Hide the "Correct answer" note under choice options when the caller already shows
   * the per-question result elsewhere (the options themselves still mark the key).
   */
  hideOptionResultNote?: boolean;
  /** Server-evaluated correctness when answer keys are withheld (e.g. withdrawable attempt). */
  reviewIsCorrect?: boolean | null;
  /** Names the questions that share this passage, e.g. "Passage for questions 2–6". */
  contextLabel?: string;
}
export default function AnswerQuestion({
  id,
  number,
  prompt,
  context,
  points,
  options,
  multipleChoice,
  multiline,
  fillBlank,
  value,
  onChange,
  disabled,
  imageUrl,
  onImageLoad,
  onImageError,
  onRetryImage,
  practiceMode,
  acceptedAnswers,
  explanation,
  showAnswerKey,
  hideOptionResultNote = false,
  reviewIsCorrect = null,
  contextLabel,
}: AnswerQuestionProps) {
  const { t } = useTranslation();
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
      className="min-w-0 scroll-mt-32 rounded-2xl border border-line bg-surface p-4 shadow-2xs sm:p-5"
      disabled={disabled}
    >
      <legend className="sr-only">
        {t("common:exerciseUi.question")} {number} · {points}{" "}
        {t("common:exerciseUi.points")}{" "}
      </legend>
      <div
        className={cn(
          "min-w-0",
          longContext &&
            "xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start xl:gap-5",
        )}
      >
        {context &&
          (longContext ? (
            <details
              open
              className="mb-3.5 min-w-0 rounded-xl border border-line bg-surface-muted xl:sticky xl:top-20 xl:mb-0"
            >
              <summary className="cursor-pointer p-3 font-semibold text-ink text-sm">
                {contextLabel ?? t("common:exerciseUi.questionText")}{" "}
                <span className="text-xs font-normal text-ink-muted">
                  {t("common:exerciseUi.scrollToRead")}{" "}
                </span>
              </summary>
              <div
                role="region"
                aria-label={t("common:exerciseUi.questionReference", {
                  number,
                })}
                tabIndex={0}
                className="max-h-56 max-w-full overflow-y-auto whitespace-pre-wrap break-words border-t border-line p-3 text-sm leading-relaxed sm:max-h-72 xl:max-h-[calc(100vh-14rem)]"
              >
                <ExerciseText text={context} />
              </div>
            </details>
          ) : (
            <div className="mb-3 whitespace-pre-wrap break-words rounded-xl border border-line/60 bg-surface-muted/60 p-3 text-xs sm:text-sm leading-relaxed text-ink">
              {contextLabel && (
                <p className="mb-1.5 text-[11px] font-semibold text-ink-muted">
                  {contextLabel}
                </p>
              )}
              <ExerciseText text={context} />
            </div>
          ))}
        <div className="min-w-0">
          {imageUrl && (
            <div className="mb-3 space-y-1.5">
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
                alt={t("common:exerciseUi.questionImage", { number })}
                className={cn(
                  "max-h-[500px] max-w-full object-contain rounded-lg",
                  imageError && "hidden",
                )}
              />
              {imageError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1"
                >
                  <p className="font-semibold">
                    {t("common:exerciseUi.imageLoadFailed")}{" "}
                  </p>
                  <p className="text-xs text-red-700">
                    {t("common:exerciseUi.imageRetryHelp")}{" "}
                  </p>
                  {onRetryImage && (
                    <button
                      type="button"
                      disabled={retrying}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      onClick={async () => {
                        setRetrying(true);
                        try {
                          await onRetryImage();
                        } finally {
                          setRetrying(false);
                        }
                      }}
                    >
                      {retrying
                        ? t("common:exerciseUi.retrying")
                        : t("common:exerciseUi.retryImage")}
                    </button>
                  )}
                </div>
              )}
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs text-brand-700 underline"
              >
                {t("common:exerciseUi.fullImage")}{" "}
              </a>
            </div>
          )}
          {!fillBlank && (
            <p
              id={`${id}-prompt`}
              className="mb-3.5 whitespace-pre-wrap break-words text-sm sm:text-base font-semibold leading-relaxed text-ink"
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
                      aria-label={t("common:exerciseUi.questionBlank", {
                        number,
                        blank: index + 1,
                      })}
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
                  aria-label={t("common:exerciseUi.questionAnswer", { number })}
                  value={blankValues[0] ?? ""}
                  onChange={(event) => updateBlank(0, event.target.value)}
                  maxLength={2000}
                  className="mt-2 block w-full rounded-lg border border-line p-2 text-base"
                />
              )}
            </div>
          )}
          {(() => {
            const isRevealed = Boolean(
              practiceMode && (value || showAnswerKey),
            );
            const isAnswered = Boolean(value && value.trim().length > 0);

            const correct = matchesExerciseAnswer(
              multipleChoice
                ? "MultipleChoice"
                : fillBlank
                  ? "FillBlank"
                  : multiline
                    ? "Essay"
                    : options.length
                      ? "SingleChoice"
                      : "ShortAnswer",
              value,
              acceptedAnswers ?? [],
            );
            const showResultNote =
              correct !== null &&
              Boolean(acceptedAnswers?.length) &&
              isAnswered &&
              !(hideOptionResultNote && options.length > 0);

            return (
              <>
                {options.length ? (
                  <div className="grid gap-2">
                    {options.map((option, index) => {
                      const selectedList = multipleChoice
                        ? value
                          ? value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean)
                          : []
                        : [];
                      const isSelected = multipleChoice
                        ? selectedList.includes(option.id)
                        : value === option.id;
                      const hasKey = Boolean(acceptedAnswers?.length);
                      const isCorrectOption = Boolean(
                        acceptedAnswers?.includes(option.id),
                      );
                      const selectedCorrect = hasKey
                        ? isCorrectOption
                        : reviewIsCorrect === true;
                      const selectedWrong = hasKey
                        ? !isCorrectOption
                        : reviewIsCorrect === false;

                      const handleToggle = () => {
                        if (multipleChoice) {
                          const next = selectedList.includes(option.id)
                            ? selectedList.filter((x) => x !== option.id)
                            : [...selectedList, option.id].sort();
                          onChange(next.join(","));
                        } else {
                          onChange(option.id);
                        }
                      };

                      let optionContainerStyle =
                        "border-line hover:bg-surface-muted";
                      let letterBadgeStyle =
                        "border-line bg-surface-muted text-brand-800";

                      if (
                        practiceMode &&
                        isRevealed &&
                        (hasKey || reviewIsCorrect != null)
                      ) {
                        if (isSelected && selectedCorrect) {
                          optionContainerStyle =
                            "border-emerald-500 bg-emerald-50/90 text-emerald-950 shadow-2xs";
                          letterBadgeStyle =
                            "border-emerald-600 bg-emerald-600 text-white";
                        } else if (isSelected && selectedWrong) {
                          optionContainerStyle =
                            "border-rose-400 bg-rose-50/90 text-rose-950 shadow-2xs";
                          letterBadgeStyle =
                            "border-rose-600 bg-rose-600 text-white";
                        } else if (!isSelected && isCorrectOption) {
                          optionContainerStyle =
                            "border-emerald-400 border-dashed bg-emerald-50/40 text-emerald-950";
                          letterBadgeStyle =
                            "border-emerald-500 bg-emerald-100 text-emerald-800 font-bold";
                        } else {
                          optionContainerStyle =
                            "border-line bg-surface opacity-75";
                        }
                      } else if (isSelected) {
                        optionContainerStyle = "border-brand-600 bg-brand-50";
                        letterBadgeStyle =
                          "border-brand-700 bg-brand-700 text-white";
                      }

                      return (
                        <label
                          key={option.id}
                          className={cn(
                            "relative flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all text-sm focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-1",
                            optionContainerStyle,
                          )}
                        >
                          <input
                            type={multipleChoice ? "checkbox" : "radio"}
                            name={multipleChoice ? `${id}-${option.id}` : id}
                            value={option.id}
                            checked={isSelected}
                            onChange={handleToggle}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                          />
                          <span
                            aria-hidden="true"
                            className={cn(
                              "grid h-6 w-6 shrink-0 place-items-center text-xs font-bold transition-colors",
                              multipleChoice
                                ? "rounded-md border"
                                : "rounded-full border",
                              letterBadgeStyle,
                            )}
                          >
                            {/^[A-H]$/.test(option.id)
                              ? option.id
                              : String.fromCharCode(65 + index)}
                          </span>
                          <span className="flex-1 min-w-0 whitespace-pre-wrap break-words text-sm font-medium leading-snug">
                            <ExerciseText text={option.text} />
                          </span>

                          {practiceMode &&
                            isRevealed &&
                            (hasKey || reviewIsCorrect != null) && (
                              <div className="shrink-0 ml-2">
                                {isSelected && selectedCorrect && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                    <span>
                                      {" "}
                                      {t("common:exerciseUi.correct")}{" "}
                                    </span>
                                  </span>
                                )}
                                {isSelected && selectedWrong && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800">
                                    <XCircle className="h-3.5 w-3.5 text-rose-600" />
                                    <span>
                                      {" "}
                                      {t("common:exerciseUi.incorrect")}{" "}
                                    </span>
                                  </span>
                                )}
                                {!isSelected && isCorrectOption && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                    <span>
                                      {" "}
                                      {t("common:exerciseUi.correct")}{" "}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}
                        </label>
                      );
                    })}
                  </div>
                ) : fillBlank ? null : multiline ? (
                  <div className="space-y-1">
                    <textarea
                      aria-labelledby={`${id}-prompt`}
                      aria-describedby={`${id}-words`}
                      value={value}
                      onChange={(e) => onChange(e.target.value)}
                      maxLength={20000}
                      rows={6}
                      className="w-full rounded-lg border border-line p-2.5 text-sm leading-relaxed"
                    />
                    <p
                      id={`${id}-words`}
                      className="text-right text-[11px] text-ink-muted"
                    >
                      {t("common:exerciseUi.wordCount", {
                        count: value.trim()
                          ? value.trim().split(/\s+/).length
                          : 0,
                      })}
                    </p>
                  </div>
                ) : (
                  <input
                    aria-labelledby={`${id}-prompt`}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    maxLength={20000}
                    className="w-full rounded-lg border border-line p-2.5 text-sm"
                    placeholder={t("common:exerciseUi.enterAnswer")}
                  />
                )}

                {practiceMode &&
                  isRevealed &&
                  (showResultNote || explanation) && (
                    <div className="mt-3.5 space-y-2 pt-3 border-t border-line/60">
                      {showResultNote && (
                        <div
                          className={cn(
                            "flex items-center gap-2 rounded-lg p-2.5 text-xs",
                            correct
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-950"
                              : "border border-amber-200 bg-amber-50 text-amber-950",
                          )}
                        >
                          {correct ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                          )}
                          <span className="font-semibold">
                            {correct
                              ? t("common:exerciseUi.correctSentence")
                              : t("common:exerciseUi.correctAnswer", {
                                  // Choice keys are option IDs; show the option text students actually saw.
                                  answer: (acceptedAnswers ?? [])
                                    .map((key) => {
                                      const option = options.find(
                                        (o) => o.id === key,
                                      );
                                      return option
                                        ? /^[A-H]$/.test(option.id)
                                          ? `${option.id}. ${option.text}`
                                          : option.text
                                        : key;
                                    })
                                    .join(", "),
                                })}
                          </span>
                        </div>
                      )}

                      {explanation && (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/50 p-2.5 text-xs text-amber-950">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <strong className="font-bold uppercase tracking-wider text-[10px] text-amber-900">
                              {t("common:exerciseUi.explanation")}{" "}
                            </strong>
                            <p className="whitespace-pre-wrap leading-relaxed">
                              {explanation}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
              </>
            );
          })()}
        </div>
      </div>
    </fieldset>
  );
}
