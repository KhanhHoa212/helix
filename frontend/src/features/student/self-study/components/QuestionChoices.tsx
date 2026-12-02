import { Check, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/shared/utils/cn";

/** The letter an option is shown with: by its place, whatever key the bank gave it. */
export const optionLetter = (index: number): string =>
  String.fromCharCode(65 + index);

/** "B. went" for each key, in the order the question shows them. */
export const describeOptions = (
  options: { key: string; content: string }[],
  keys: string[],
): string =>
  options
    .map((option, index) =>
      keys.includes(option.key)
        ? `${optionLetter(index)}. ${option.content}`
        : null,
    )
    .filter(Boolean)
    .join(" / ");

interface QuestionChoicesProps {
  /** The question text, as the group's accessible name. */
  label: string;
  options: { key: string; content: string }[];
  multiple: boolean;
  selected: string[];
  /** Set once the answer was checked: the right options are marked and nothing can be changed. */
  correctKeys?: string[] | null;
  disabled?: boolean;
  /** Maximum option length that can use the 2-column compact grid (set lower in narrow layouts like Reading). */
  maxCompactLength?: number;
  onToggle: (key: string) => void;
}

export function QuestionChoices({
  label,
  options,
  multiple,
  selected,
  correctKeys,
  disabled = false,
  maxCompactLength = 38,
  onToggle,
}: QuestionChoicesProps) {
  const checked = Boolean(correctKeys);
  // Compact 2-column grid when every option is a brief word or phrase, saving vertical height without cramping long stems.
  const compactGrid =
    options.length >= 2 &&
    options.length <= 4 &&
    options.every(
      (option) =>
        option.content.trim().length <= maxCompactLength &&
        !option.content.includes("\n"),
    );

  return (
    <div
      className={cn(
        compactGrid ? "grid grid-cols-1 gap-2.5 sm:grid-cols-2" : "space-y-2.5",
      )}
      role={multiple ? "group" : "radiogroup"}
      aria-label={label}
    >
      {options.map((option, index) => {
        const isSelected = selected.includes(option.key);
        const isRight = Boolean(correctKeys?.includes(option.key));

        const card = !checked
          ? isSelected
            ? "border-brand-600 bg-brand-50/40 font-semibold text-brand-950 shadow-xs ring-2 ring-brand-500/20"
            : "border-slate-200/90 bg-white text-slate-800 hover:border-brand-400 hover:bg-brand-50/20"
          : isRight
            ? "border-emerald-500 bg-emerald-50/70 font-bold text-emerald-950 ring-1 ring-emerald-500/20"
            : isSelected
              ? "border-rose-400 bg-rose-50/70 text-rose-950 ring-1 ring-rose-400/20"
              : "border-slate-200/60 bg-slate-50/50 text-slate-500";
        const badge = !checked
          ? isSelected
            ? "border-brand-600 bg-brand-700 text-white"
            : "border-slate-200 bg-slate-100 text-slate-700"
          : isRight
            ? "border-emerald-500 bg-emerald-600 text-white"
            : isSelected
              ? "border-rose-400 bg-rose-500 text-white"
              : "border-slate-200 bg-slate-100 text-slate-500";

        return (
          <button
            key={option.key}
            type="button"
            role={multiple ? "checkbox" : "radio"}
            aria-checked={isSelected}
            disabled={checked || disabled}
            onClick={() => onToggle(option.key)}
            className={cn(
              "group flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default sm:p-3.5",
              card,
            )}
          >
            <span className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-xl border text-xs font-extrabold sm:text-sm",
                  badge,
                )}
              >
                {optionLetter(index)}
              </span>
              <span className="min-w-0 break-words text-sm font-medium leading-snug sm:text-base">
                {option.content}
              </span>
            </span>
            <span className="shrink-0">
              {checked && isRight && (
                <CheckCircle2
                  size={22}
                  className="text-emerald-600"
                  aria-hidden
                />
              )}
              {checked && isSelected && !isRight && (
                <XCircle size={22} className="text-rose-500" aria-hidden />
              )}
              {!checked &&
                (isSelected ? (
                  <span
                    className={cn(
                      "grid size-5 place-items-center bg-brand-600 text-white",
                      multiple ? "rounded-md" : "rounded-full",
                    )}
                  >
                    <Check size={12} strokeWidth={3} aria-hidden />
                  </span>
                ) : (
                  // A square says that several can be picked, a circle that only one can.
                  <span
                    aria-hidden
                    className={cn(
                      "block size-5 border-2 border-slate-300 transition-colors group-enabled:group-hover:border-brand-400",
                      multiple ? "rounded-md" : "rounded-full",
                    )}
                  />
                ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
