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
}) {
  const { t } = useTranslation();
  return (
    <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-b-[24px] border-t border-slate-100 bg-white/95 px-4 py-3 shadow-[0_-4px_14px_rgb(8,46,79,0.04)] backdrop-blur-sm max-md:bottom-[74px] sm:px-5">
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

/** One bar per question: where the student is, what was right, and a way to jump to any of them. */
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
    <div
      className="grid h-2 gap-2"
      // The number of questions is only known at run time.
      style={{
        gridTemplateColumns: `repeat(${segments.length}, minmax(0, 1fr))`,
      }}
    >
      {segments.map((segment, position) => {
        const current = position === index;
        return (
          <button
            key={segment.id}
            type="button"
            aria-label={t("selfStudy:player.progress", {
              current: position + 1,
              total: segments.length,
            })}
            aria-current={current ? "step" : undefined}
            onClick={() => onSelect(position)}
            className={cn(
              "h-full cursor-pointer rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              segment.state === "right"
                ? "bg-emerald-500"
                : segment.state === "wrong"
                  ? "bg-rose-400"
                  : current
                    ? "bg-brand-600"
                    : segment.state === "chosen"
                      ? "bg-brand-200"
                      : "bg-slate-100 hover:bg-slate-200",
              current && "ring-2 ring-brand-400 ring-offset-2",
            )}
          />
        );
      })}
    </div>
  );
}
