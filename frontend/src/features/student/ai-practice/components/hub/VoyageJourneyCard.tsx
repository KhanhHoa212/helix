import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Headphones,
  Loader2,
  Mic,
  Settings,
  Shuffle,
  Tag,
  Trophy,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { PondDolphin } from "@/features/student/pond/PondArt";
import { DEFAULT_EQUIPMENT } from "@/features/student/pond/pondCatalog";
import type { PondDolphin as PondDolphinData } from "@/features/student/pond/pondTypes";
import { SELF_STUDY_SKILL_ICONS } from "@/features/student/self-study/components/PracticeStage";
import { useSetDailyGoal } from "@/features/student/self-study/hooks/useDailyPlan";
import {
  opensMistakeReview,
  reviewTopicName,
} from "@/features/student/self-study/reviewTopic";
import {
  SESSION_SIZES,
  type SessionSize,
} from "@/features/student/self-study/sessionSize";
import {
  DAILY_GOALS,
  isSelfStudySkill,
  type DailyGoalMinutes,
  type DailyPlan,
  type DailyPlanSkill,
  type DailyPlanStep,
  type SelfStudySkill,
} from "@/features/student/self-study/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { AiScenarioPreset, ListeningVideo } from "../../types";

function stepIcon(skill: DailyPlanSkill) {
  if (isSelfStudySkill(skill)) return SELF_STUDY_SKILL_ICONS[skill];
  return skill === "Speaking" ? Mic : Headphones;
}

function canFireConfetti(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  return true;
}

export interface VoyageJourneyCardProps {
  plan: DailyPlan;
  dolphin?: PondDolphinData | null;
  isStarting: boolean;
  sessionSize: SessionSize;
  onSessionSizeChange: (size: SessionSize) => void;
  availableSelfStudySkills: SelfStudySkill[];
  speakingScenarios: AiScenarioPreset[];
  listeningVideos: ListeningVideo[];
  onStartSelfStudyStep: (step: {
    skill: SelfStudySkill;
    detailTag?: string | null;
    reason?: string | null;
    /** For a review step: where it opens. */
    target?: string | null;
  }) => void;
  onStartSpeakingStep: (scenario: AiScenarioPreset | null) => void;
  onStartListeningStep: (video: ListeningVideo | null) => void;
  onPracticeMore: () => void;
}

/**
 * Deep Focus Today's Plan Card (Tone 1 — Luminous Ocean-Mist):
 * Stays 100% synced with the Student Overview's daily journey (`dailyPlan`) while
 * shifting the Learning Hub's focus deeper — surfacing the exact weak point (`detailTag`),
 * why this step matters, 1-tap swap, pace settings, and the student's real PondDolphin.
 */
export function VoyageJourneyCard({
  plan,
  dolphin = null,
  isStarting,
  sessionSize,
  onSessionSizeChange,
  availableSelfStudySkills,
  speakingScenarios,
  listeningVideos,
  onStartSelfStudyStep,
  onStartSpeakingStep,
  onStartListeningStep,
  onPracticeMore,
}: VoyageJourneyCardProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const setDailyGoal = useSetDailyGoal();
  const [gearOpen, setGearOpen] = useState(false);
  const gearRef = useRef<HTMLDivElement>(null);

  // Track which step the learner is inspecting; resets cleanly whenever the plan state changes.
  const defaultFocus =
    plan.nextStepIndex !== null ? plan.nextStepIndex : plan.steps.length;
  const planKey = `${plan.planDate}:${plan.goalMinutes}:${plan.nextStepIndex ?? "done"}:${plan.steps.length}`;
  const [selection, setSelection] = useState<{
    key: string;
    index: number;
  } | null>(null);
  const selectedIndex =
    selection?.key === planKey ? selection.index : defaultFocus;
  const setSelectedIndex = (index: number) =>
    setSelection({ key: planKey, index });
  const [swapOffset, setSwapOffset] = useState<Record<number, number>>({});

  // Celebrate once per calendar day when every step of today's plan is done.
  useEffect(() => {
    if (!plan.completed || !canFireConfetti()) return;
    const key = `helix.hub.confetti.${plan.planDate}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Blocked storage: still celebrate cleanly without throwing.
    }
    void confetti({
      particleCount: 65,
      spread: 70,
      origin: { y: 0.42 },
      colors: ["#38bdf8", "#10b981", "#fbbf24", "#0ea5e9", "#ffffff"],
      disableForReducedMotion: true,
    });
  }, [plan.completed, plan.planDate]);

  useEffect(() => {
    if (!gearOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (gearRef.current && !gearRef.current.contains(event.target as Node)) {
        setGearOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGearOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [gearOpen]);

  const isGoalSelected = selectedIndex >= plan.steps.length;
  const activeStep: DailyPlanStep | null = isGoalSelected
    ? null
    : (plan.steps[selectedIndex] ?? null);

  const resolvedStep = useMemo(() => {
    if (!activeStep) return null;
    const offset = swapOffset[selectedIndex] ?? 0;

    if (isSelfStudySkill(activeStep.skill)) {
      const pool =
        availableSelfStudySkills.length > 0
          ? [
              activeStep.skill,
              ...availableSelfStudySkills.filter((s) => s !== activeStep.skill),
            ]
          : [activeStep.skill];
      const skill = pool[offset % pool.length];
      const isOriginal = skill === activeStep.skill;
      const skillLabel = t(`selfStudy:skills.${skill}`);
      const detailTag = isOriginal ? (activeStep.detailTag ?? null) : null;
      // A review step names a topic by its code: the card shows the topic's name and the reason says why.
      const detailText = isOriginal
        ? (reviewTopicName(activeStep, language) ?? detailTag)
        : null;
      const mistakeReview = isOriginal && opensMistakeReview(activeStep);
      const title = mistakeReview
        ? t("selfStudy:reviewMistakes")
        : t("selfStudy:suggestTitle", { skill: skillLabel });
      const accessibleTitle = mistakeReview
        ? `${title}: ${detailText ?? skillLabel}`
        : detailText
          ? t("selfStudy:suggestTitleDetail", {
              skill: skillLabel,
              label: detailText,
            })
          : title;
      const reason = isOriginal
        ? t(`selfStudy:reasons.${activeStep.reason}`, {
            skill: skillLabel,
            topic: detailText ?? skillLabel,
          })
        : t("studentHome:hub.voyage.swappedSelfStudyReason", {
            skill: skillLabel,
          });
      return {
        kind: "self-study" as const,
        skill,
        detailTag: detailText,
        reason,
        title,
        accessibleTitle,
        // A review is about its topic: only a review of that topic finishes the step, so it offers no other skill.
        canSwap:
          activeStep.kind !== "Review" && pool.length > 1 && !activeStep.done,
        eyebrow: t("studentHome:hub.voyage.stepPill", {
          index: selectedIndex + 1,
          // A step that reviews speaking mistakes is not a self-study set.
          kind: t(
            mistakeReview
              ? "studentHome:hub.voyage.kindReview"
              : "studentHome:hub.voyage.kindSelfStudy",
          ),
        }),
        cta:
          plan.doneCount > 0 && selectedIndex === plan.nextStepIndex
            ? t("selfStudy:plan.continue")
            : mistakeReview
              ? t("selfStudy:reviewMistakes")
              : t("studentHome:hub.voyage.ctaSelfStudy", {
                  count: sessionSize,
                }),
        launch: () =>
          onStartSelfStudyStep({
            skill,
            detailTag,
            reason: isOriginal ? activeStep.reason : "StudentChoice",
            target: isOriginal ? (activeStep.target ?? null) : null,
          }),
      };
    }

    if (activeStep.skill === "Speaking") {
      const scenario =
        speakingScenarios.length > 0
          ? speakingScenarios[offset % speakingScenarios.length]
          : null;
      const scenarioTitle = scenario
        ? language.startsWith("vi") && scenario.titleVi
          ? scenario.titleVi
          : scenario.title
        : null;
      const character = scenario?.characterName ?? "AI";
      const title = scenarioTitle
        ? t("studentHome:hub.voyage.speakingStepTitle", {
            character,
            topic: scenarioTitle,
          })
        : t("selfStudy:suggestTitle", {
            skill: t("selfStudy:skills.Speaking"),
          });
      return {
        kind: "speaking" as const,
        skill: activeStep.skill,
        detailTag: null as string | null,
        reason: t("studentHome:hub.voyage.speakingStepReason"),
        title,
        accessibleTitle: title,
        canSwap: speakingScenarios.length > 1 && !activeStep.done,
        eyebrow: t("studentHome:hub.voyage.stepPill", {
          index: selectedIndex + 1,
          kind: t("studentHome:hub.voyage.kindSpeaking"),
        }),
        cta:
          plan.doneCount > 0 && selectedIndex === plan.nextStepIndex
            ? t("selfStudy:plan.continue")
            : t("studentHome:hub.voyage.ctaSpeaking", { character }),
        launch: () => onStartSpeakingStep(scenario),
      };
    }

    const video =
      listeningVideos.length > 0
        ? listeningVideos[offset % listeningVideos.length]
        : null;
    const title = video
      ? t("studentHome:hub.voyage.listeningStepTitle", { title: video.title })
      : t("selfStudy:suggestTitle", {
          skill: t("selfStudy:skills.Listening"),
        });
    return {
      kind: "listening" as const,
      skill: activeStep.skill,
      detailTag: null as string | null,
      reason: video
        ? t("studentHome:hub.voyage.listeningStepReasonWithLevel", {
            level: video.cefrLevel,
          })
        : t("studentHome:hub.voyage.listeningStepReason"),
      title,
      accessibleTitle: title,
      canSwap: listeningVideos.length > 1 && !activeStep.done,
      eyebrow: t("studentHome:hub.voyage.stepPill", {
        index: selectedIndex + 1,
        kind: t("studentHome:hub.voyage.kindListening"),
      }),
      cta:
        plan.doneCount > 0 && selectedIndex === plan.nextStepIndex
          ? t("selfStudy:plan.continue")
          : t("studentHome:hub.voyage.ctaListening"),
      launch: () => onStartListeningStep(video),
    };
  }, [
    activeStep,
    availableSelfStudySkills,
    language,
    listeningVideos,
    onStartListeningStep,
    onStartSelfStudyStep,
    onStartSpeakingStep,
    plan.doneCount,
    plan.nextStepIndex,
    selectedIndex,
    sessionSize,
    speakingScenarios,
    swapOffset,
    t,
  ]);

  const handleGoalChange = (minutes: DailyGoalMinutes) => {
    if (minutes === plan.goalMinutes || setDailyGoal.isPending) return;
    setDailyGoal.mutate(minutes);
  };

  return (
    <div
      data-daily-plan
      data-daily-plan-done={plan.completed ? "yes" : "no"}
      className="relative rounded-2xl border border-line bg-surface"
    >
      {/* 1. Flat Stepper Header + Quiet Pace Settings */}
      <div className="relative z-30 space-y-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink">
            {plan.completed ? (
              <CheckCircle2
                size={14}
                className="shrink-0 text-emerald-600"
                aria-hidden
              />
            ) : (
              <span
                className="size-1.5 shrink-0 rounded-full bg-[var(--hub-brand)]"
                aria-hidden
              />
            )}
            <span>{t("studentHome:hub.deepFocusLabel")}</span>
            <span className="truncate font-normal text-ink-muted tabular-nums">
              ·{" "}
              {t("selfStudy:plan.progress", {
                done: plan.doneCount,
                total: plan.steps.length,
              })}
            </span>
          </p>

          {/* Quiet Gear Trigger + Popover (always anchored top-right) */}
          <div ref={gearRef} className="relative shrink-0">
            <button
              type="button"
              data-hub-gear-trigger
              aria-expanded={gearOpen}
              aria-haspopup="dialog"
              aria-label={t("studentHome:hub.voyage.settingsButton")}
              onClick={() => setGearOpen((open) => !open)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="tabular-nums">
                {t("studentHome:hub.voyage.pacePill", {
                  minutes: plan.goalMinutes,
                })}
              </span>
              <Settings size={13} aria-hidden />
            </button>

            {gearOpen && (
              <div
                role="dialog"
                aria-label={t("studentHome:hub.voyage.settingsTitle")}
                className="hub-popover absolute right-0 z-50 mt-2.5 w-72 max-w-[calc(100vw-2rem)] space-y-3.5 rounded-2xl border p-3.5 shadow-2xl"
              >
                <div>
                  <p className="mb-2 text-xs font-extrabold text-ink">
                    {t("studentHome:hub.voyage.paceHeading")}
                  </p>
                  <div
                    role="radiogroup"
                    aria-label={t("selfStudy:plan.goalLabel")}
                    className="space-y-1.5"
                  >
                    {DAILY_GOALS.map((minutes) => {
                      const active = plan.goalMinutes === minutes;
                      return (
                        <button
                          key={minutes}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={t("selfStudy:plan.goalOptionLabel", {
                            count: minutes,
                          })}
                          data-daily-goal-option={minutes}
                          disabled={setDailyGoal.isPending}
                          onClick={() => handleGoalChange(minutes)}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                            active
                              ? "border-[var(--hub-brand)] bg-[var(--hub-brand-soft)]"
                              : "border-[var(--hub-border)] bg-[var(--hub-surface)] hover:border-[var(--hub-border-strong)]",
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-ink">
                              {t("selfStudy:plan.goalOption", { count: minutes })}
                            </p>
                            <p className="text-[11px] leading-snug text-ink-muted">
                              {t(`studentHome:hub.voyage.paceDesc.${minutes}`)}
                            </p>
                          </div>
                          <span
                            className={cn(
                              "grid size-5 shrink-0 place-items-center rounded-full text-white",
                              active
                                ? "bg-[var(--hub-brand)]"
                                : "border border-[var(--hub-border-strong)] bg-transparent",
                            )}
                            aria-hidden
                          >
                            {active && <Check size={12} strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[var(--hub-border)] pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-ink">
                      {t("studentHome:hub.voyage.sizeHeading")}
                    </p>
                    <span className="text-[11px] text-ink-subtle">
                      {t("studentHome:hub.voyage.sizeDefaultHint")}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t("selfStudy:size.label")}
                    className="grid grid-cols-4 gap-1.5"
                  >
                    {SESSION_SIZES.map((option) => {
                      const active = sessionSize === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={t("selfStudy:size.optionLabel", {
                            count: option,
                          })}
                          data-hub-session-size={option}
                          onClick={() => onSessionSizeChange(option)}
                          className={cn(
                            "cursor-pointer rounded-xl border py-1.5 text-center text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            active
                              ? "border-[var(--hub-brand)] bg-[var(--hub-brand)] text-white"
                              : "border-[var(--hub-border)] bg-[var(--hub-surface-2)] text-ink hover:border-[var(--hub-border-strong)]",
                          )}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Clean inline step switcher on its own aligned row */}
        <ol
          aria-label={t("selfStudy:plan.stepsLabel")}
          className="flex flex-wrap items-center gap-1"
        >
          {plan.steps.map((step, index) => {
            const Icon = stepIcon(step.skill);
            const isCurrent = index === plan.nextStepIndex;
            const isSelected = index === selectedIndex;
            const shortLabel = t(`selfStudy:skills.${step.skill}`);
            return (
              <li
                key={`${step.skill}-${index}`}
                data-plan-step={step.skill}
                data-plan-step-done={step.done ? "yes" : "no"}
                className="inline-flex items-center"
              >
                {index > 0 && (
                  <span aria-hidden className="mx-0.5 text-xs text-ink-subtle">
                    /
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIndex(index)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    step.done
                      ? "font-medium text-emerald-700 hover:bg-surface-muted"
                      : isSelected
                        ? "bg-[var(--hub-brand-soft)] font-bold text-[var(--hub-brand-ink)]"
                        : "font-medium text-ink-muted hover:bg-surface-muted hover:text-ink",
                  )}
                >
                  {step.done ? (
                    <Check size={12} strokeWidth={2.75} aria-hidden />
                  ) : (
                    <Icon size={12} strokeWidth={2} aria-hidden />
                  )}
                  <span>{shortLabel}</span>
                  <span className="sr-only">
                    {step.done
                      ? t("selfStudy:plan.stepDone")
                      : t("selfStudy:plan.stepTodo")}
                  </span>
                </button>
              </li>
            );
          })}

          {plan.completed && (
            <li className="inline-flex items-center">
              <span aria-hidden className="mx-0.5 text-xs text-ink-subtle">
                /
              </span>
              <button
                type="button"
                onClick={() => setSelectedIndex(plan.steps.length)}
                aria-label={t("studentHome:hub.voyage.goalNode")}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isGoalSelected
                    ? "bg-[var(--hub-amber-soft)] text-[var(--hub-amber)]"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                )}
              >
                <Trophy size={12} aria-hidden />
                <span>{t("studentHome:hub.voyage.goalNode")}</span>
              </button>
            </li>
          )}
        </ol>
      </div>

      {/* 2. Clean Primary Spotlight Focus Area (Single Dominant CTA on the page) */}
      <div className="relative z-10 p-4 sm:p-5">
        <motion.div
          key={`${selectedIndex}-${swapOffset[selectedIndex] ?? 0}-${plan.completed}`}
          initial={{ opacity: 0.78, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="space-y-4"
        >
          <div className="flex items-start gap-4">
            <div
              aria-hidden
              className="hidden shrink-0 self-center sm:block"
            >
              {dolphin ? (
                <PondDolphin
                  species={dolphin.species}
                  equipment={dolphin.equipment ?? DEFAULT_EQUIPMENT}
                  stage={dolphin.stage}
                  width={74}
                  swim
                  mood={
                    plan.completed || plan.doneCount > 0 ? "excited" : "happy"
                  }
                  className="h-auto"
                />
              ) : (
                <DolphinMascot
                  size={54}
                  mood={
                    plan.completed || plan.doneCount > 0 ? "excited" : "happy"
                  }
                  swim
                />
              )}
            </div>

            {isGoalSelected || !resolvedStep ? (
              <div className="min-w-0 flex-1 space-y-1">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hub-amber)]">
                  <Trophy size={13} aria-hidden />
                  <span>{t("studentHome:hub.voyage.goalNode")}</span>
                </p>
                <h2
                  id="today-title"
                  className="text-lg font-bold tracking-tight text-ink sm:text-xl"
                >
                  {plan.completed
                    ? t("selfStudy:plan.doneTitle")
                    : t("studentHome:hub.voyage.goalRemainingTitle", {
                        count: plan.steps.length - plan.doneCount,
                      })}
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  {plan.completed
                    ? t("selfStudy:plan.doneBody")
                    : t("studentHome:hub.voyage.goalRemainingBody")}
                </p>
              </div>
            ) : (
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 font-semibold",
                      activeStep?.done
                        ? "text-emerald-700"
                        : "text-[var(--hub-brand-ink)]",
                    )}
                  >
                    {activeStep?.done && (
                      <Check size={12} strokeWidth={2.75} aria-hidden />
                    )}
                    <span>{resolvedStep.eyebrow}</span>
                  </span>
                  <span aria-hidden>·</span>
                  <span className="tabular-nums">
                    {t("selfStudy:hub.minutesShort", {
                      count: activeStep?.minutes ?? 5,
                    })}
                  </span>
                </p>

                <h2
                  id="today-title"
                  aria-label={resolvedStep.accessibleTitle}
                  className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-lg font-bold tracking-tight text-ink sm:text-xl"
                >
                  <span>{resolvedStep.title}</span>
                  {resolvedStep.detailTag && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium tracking-normal text-ink-muted">
                      <Tag size={11} aria-hidden />
                      <span>{resolvedStep.detailTag}</span>
                    </span>
                  )}
                </h2>

                <p className="text-sm leading-relaxed text-ink-muted">
                  {resolvedStep.reason}
                </p>
              </div>
            )}
          </div>

          {/* Primary Action Row */}
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5 sm:pl-[90px]">
            {isGoalSelected || !resolvedStep ? (
              plan.completed ? (
                <button
                  type="button"
                  onClick={onPracticeMore}
                  className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{t("selfStudy:plan.practiseMore")}</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedIndex(plan.nextStepIndex ?? 0)}
                  className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--hub-brand)] px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{t("studentHome:hub.voyage.backToActiveStep")}</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
              )
            ) : (
              <>
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={resolvedStep.launch}
                  className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--hub-brand)] px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                >
                  {isStarting ? (
                    <Loader2 size={15} className="animate-spin" aria-hidden />
                  ) : (
                    <ArrowRight size={15} aria-hidden />
                  )}
                  <span>
                    {activeStep?.done
                      ? t("studentHome:hub.voyage.practiceAgain")
                      : resolvedStep.cta}
                  </span>
                </button>

                {resolvedStep.canSwap && (
                  <button
                    type="button"
                    data-hub-swap-step
                    onClick={() =>
                      setSwapOffset((prev) => ({
                        ...prev,
                        [selectedIndex]: (prev[selectedIndex] ?? 0) + 1,
                      }))
                    }
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Shuffle size={13} aria-hidden />
                    <span>{t("studentHome:hub.voyage.swapLesson")}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>
      </div>

      {/* Hidden sr-only numeric flow to keep NumberFlow progress accessible */}
      <span className="sr-only">
        <NumberFlow value={plan.doneCount} />
      </span>
    </div>
  );
}
