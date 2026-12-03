import { useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Library,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import type { SelfStudySkill } from "../types";

export const SELF_STUDY_SKILL_ICONS: Record<SelfStudySkill, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Library,
  Reading: BookOpenText,
};

/** The white cards of the practice screens: the question stage and the panels beside it. */
export const PRACTICE_CARD =
  "rounded-[24px] border border-[var(--blue-100)] bg-white shadow-[0_1px_3px_rgb(8,46,79,0.04),0_12px_28px_rgb(8,46,79,0.06)]";

/** Shared sticky footer inside the practice card so Check / Next stays reachable without scrolling. */
export function QuestionFooterBar({
  canPrevious,
  onPrevious,
  showActionButton,
  canCheck,
  isChecking = false,
  onCheck,
  nextLabel,
  onNext,
  hideShortcutHint = false,
  docked = false,
}: {
  canPrevious: boolean;
  onPrevious: () => void;
  showActionButton: "check" | "next";
  canCheck: boolean;
  isChecking?: boolean;
  onCheck: () => void;
  nextLabel: string;
  onNext: () => void;
  hideShortcutHint?: boolean;
  /** Docks cleanly inside a fixed-height split pane on desktop while staying sticky on mobile. */
  docked?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-b-[24px] border-t border-slate-100 bg-white/95 px-4 py-3 shadow-[0_-4px_14px_rgb(8,46,79,0.04)] backdrop-blur-sm max-md:bottom-[74px] sm:px-5",
        docked && "lg:static lg:bottom-auto lg:shrink-0",
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        icon={ArrowLeft}
        disabled={!canPrevious}
        onClick={onPrevious}
      >
        {t("selfStudy:player.previous")}
      </Button>

      <div className="flex items-center gap-3">
        {!hideShortcutHint && (
          <span className="hidden text-[11px] font-medium text-slate-400 lg:inline">
            {t("selfStudy:player.shortcutHint")}
          </span>
        )}
        {showActionButton === "check" ? (
          <Button disabled={!canCheck} isLoading={isChecking} onClick={onCheck}>
            {t("selfStudy:player.check")}
          </Button>
        ) : (
          <Button icon={ArrowRight} onClick={onNext}>
            {nextLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Shared keyboard shortcuts (1-4 / A-D to pick an option, Enter to check or continue) for practice players. */
export function useQuestionKeyboardShortcuts({
  enabled,
  optionKeys,
  answered,
  disabled,
  canCheck,
  onSelectOption,
  onCheck,
  onNext,
}: {
  enabled: boolean;
  optionKeys: string[];
  answered: boolean;
  disabled: boolean;
  canCheck: boolean;
  onSelectOption: (key: string) => void;
  onCheck: () => void;
  onNext: () => void;
}) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "Enter") {
        const insideActionButton =
          target?.closest("button, a") &&
          !target.closest('[role="radiogroup"], [role="group"]');
        if (insideActionButton) return;
        if (!answered && !disabled && canCheck) {
          event.preventDefault();
          onCheck();
        } else if (answered) {
          event.preventDefault();
          onNext();
        }
        return;
      }

      if (answered || disabled) return;

      let pickedIndex = -1;
      if (/^[1-9]$/.test(event.key)) {
        pickedIndex = Number(event.key) - 1;
      } else if (/^[a-z]$/i.test(event.key)) {
        pickedIndex = event.key.toUpperCase().charCodeAt(0) - 65;
      }
      if (pickedIndex >= 0 && pickedIndex < optionKeys.length) {
        event.preventDefault();
        onSelectOption(optionKeys[pickedIndex]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    enabled,
    optionKeys,
    answered,
    disabled,
    canCheck,
    onSelectOption,
    onCheck,
    onNext,
  ]);
}

/** "Question 1 of 5 • Grammar", with how many answers were checked and how many were right. */
export function StageHeader({
  current,
  total,
  subject,
  answered,
  correct,
}: {
  current: number;
  total: number;
  subject?: string | null;
  answered: number;
  correct: number;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm font-extrabold text-brand-900">
          {t("selfStudy:player.progress", { current, total })}
        </span>
        {subject && (
          <>
            <span className="text-slate-300" aria-hidden>
              •
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {subject}
            </span>
          </>
        )}
      </p>
      <p className="rounded-full border border-slate-200/60 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
        {t("studentHome:practice.questionsAnswered", {
          count: answered,
          total,
        })}
        {" · "}
        {t("studentHome:practice.correctCount", { count: correct })}
      </p>
    </div>
  );
}

export type SegmentState = "right" | "wrong" | "chosen" | "empty";

const BLANK_PATTERN = /_{2,}/;

/**
 * Renders a question prompt and fills the first `___` blank inline with the student's choice or verdict
 * so learners read a complete English sentence in context. Prompts without blanks render unchanged.
 */
export function PromptWithBlank({
  prompt,
  selectedText,
  correctText,
  isAnswered,
  isCorrect,
}: {
  prompt: string;
  selectedText?: string | null;
  correctText?: string | null;
  isAnswered: boolean;
  isCorrect?: boolean;
}) {
  const match = BLANK_PATTERN.exec(prompt);
  if (!match || match.index === undefined) {
    return <>{prompt}</>;
  }

  const before = prompt.slice(0, match.index);
  const after = prompt.slice(match.index + match[0].length);

  let blankNode;
  if (isAnswered && isCorrect) {
    blankNode = (
      <span className="rounded-sm border-b-2 border-emerald-500 bg-emerald-50/75 px-1.5 pb-0.5 font-bold text-emerald-700">
        {correctText || selectedText || match[0]}
      </span>
    );
  } else if (isAnswered && !isCorrect) {
    blankNode = (
      <span className="inline-flex flex-wrap items-baseline gap-1.5">
        {selectedText && (
          <span className="px-0.5 font-semibold text-rose-600/90 line-through decoration-rose-400">
            {selectedText}
          </span>
        )}
        {correctText && (
          <span className="rounded-sm border-b-2 border-emerald-500 bg-emerald-50/75 px-1.5 pb-0.5 font-bold text-emerald-700">
            {correctText}
          </span>
        )}
      </span>
    );
  } else if (selectedText) {
    blankNode = (
      <span className="rounded-sm border-b-2 border-brand-500 bg-brand-50/75 px-1.5 pb-0.5 font-bold text-brand-700">
        {selectedText}
      </span>
    );
  } else {
    blankNode = (
      <span
        aria-hidden
        className="inline-block min-w-[3.75rem] border-b-2 border-dashed border-slate-300 align-baseline text-transparent select-none"
      >
        ___
      </span>
    );
  }

  return (
    <>
      {before}
      {blankNode}
      {after}
    </>
  );
}

/** Uniform numbered question stepper: crisp equal-size pills with clear status color + dot cues. */
export function ProgressSegments({
  segments,
  index,
  onSelect,
}: {
  segments: { id: string | number; state: SegmentState }[];
  index: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {segments.map((segment, position) => {
        const current = position === index;
        const number = position + 1;
        return (
          <button
            key={segment.id}
            type="button"
            aria-label={t("selfStudy:player.progress", {
              current: number,
              total: segments.length,
            })}
            aria-current={current ? "step" : undefined}
            onClick={() => onSelect(position)}
            className={cn(
              "relative inline-flex size-7 cursor-pointer items-center justify-center rounded-full border text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              segment.state === "right"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80"
                : segment.state === "wrong"
                  ? "border-rose-300 bg-rose-100/90 text-rose-700 hover:bg-rose-200/80"
                  : current
                    ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                    : segment.state === "chosen"
                      ? "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100"
                      : "border-slate-200/80 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600",
              current &&
                segment.state === "right" &&
                "border-emerald-500 ring-2 ring-emerald-500/20",
              current &&
                segment.state === "wrong" &&
                "border-rose-500 ring-2 ring-rose-500/20",
              current &&
                segment.state !== "right" &&
                segment.state !== "wrong" &&
                "ring-2 ring-brand-500/25",
            )}
          >
            <span>{number}</span>
            {segment.state === "wrong" && (
              <span
                aria-hidden
                className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-rose-500 ring-2 ring-white"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
