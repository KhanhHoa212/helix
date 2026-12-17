import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Settings,
  Shuffle,
  Tag,
  Trophy,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { PondDolphin } from "@/features/student/pond/PondArt";
import { DEFAULT_EQUIPMENT } from "@/features/student/pond/pondCatalog";
import type { PondDolphin as PondDolphinData } from "@/features/student/pond/pondTypes";
import { useSetDailyGoal } from "@/features/student/self-study/hooks/useDailyPlan";
import { routeOrder } from "@/features/student/self-study/planRoute";
import {
  opensMistakeReview,
  reviewTopicName,
  stepTopicName,
} from "@/features/student/self-study/reviewTopic";
import type { SessionSize } from "@/features/student/self-study/sessionSize";
import {
  DAILY_GOALS,
  isSelfStudySkill,
  type DailyGoalMinutes,
  type DailyPlan,
  type DailyPlanStep,
  type SelfStudySkill,
} from "@/features/student/self-study/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { AiScenarioPreset, ListeningVideo } from "../../types";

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

  // The steps as walked today: the done ones first, then the open ones in the suggested order, numbered by their place on that route.
  const route = useMemo(() => routeOrder(plan.steps), [plan.steps]);
  const selectedPosition =
    route.find((entry) => entry.planIndex === selectedIndex)?.position ??
    selectedIndex + 1;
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
      // A review step names a topic by its code and a practice step a weak point by its question label: the card shows the topic's
      // name (the label only when the server names no topic) and the reason says why. The raw tag still starts the set.
      const detailText = isOriginal
        ? (reviewTopicName(activeStep, language) ??
          stepTopicName(activeStep, language) ??
          detailTag)
        : null;
      const mistakeReview = isOriginal && opensMistakeReview(activeStep);
      const reviewTitle = t("selfStudy:reviewMistakes");
      const title = mistakeReview
        ? (detailText ?? reviewTitle)
        : t("selfStudy:suggestTitle", { skill: skillLabel });
      const accessibleTitle = mistakeReview
        ? `${reviewTitle}: ${detailText ?? skillLabel}`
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
          index: selectedPosition,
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
              : skill === "Reading"
                ? t("studentHome:hub.voyage.ctaReadingPassage")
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
      // Review, then use: when today's written step reviews a topic, the call is the place to try it out. Worded so it holds whichever
      // step the student does first.
      const reviewedTopic = plan.steps
        .map((step) => reviewTopicName(step, language))
        .find((name): name is string => Boolean(name));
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
        reason: reviewedTopic
          ? t("studentHome:hub.voyage.speakingStepReasonTopic", {
              topic: reviewedTopic,
            })
          : t("studentHome:hub.voyage.speakingStepReason"),
        title,
        accessibleTitle: title,
        canSwap: speakingScenarios.length > 1 && !activeStep.done,
        eyebrow: t("studentHome:hub.voyage.stepPill", {
          index: selectedPosition,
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
        index: selectedPosition,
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
    plan.steps,
    selectedIndex,
    selectedPosition,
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
      style={{
        background: "var(--hub-map-bg)",
        boxShadow: "var(--hub-shadow)",
      }}
      className="relative rounded-2xl border border-[var(--hub-border-strong)]"
    >
      {/* 1. Luminous Ocean-Mist Header + Quiet Pace Settings (never clip popover with overflow-hidden) */}
      <div className="relative z-30 space-y-2.5 border-b border-[var(--hub-border)] px-5 py-3.5 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex min-w-0 items-center gap-2 text-xs font-semibold text-ink">
            {plan.completed ? (
              <CheckCircle2
                size={14}
                className="shrink-0 text-emerald-600"
                aria-hidden
              />
            ) : (
              <span
                className="size-2 shrink-0 rounded-full bg-[var(--hub-brand)]"
                aria-hidden
              />
            )}
            <span className="whitespace-nowrap">
              {t("studentHome:hub.deepFocusLabel")}
            </span>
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--hub-border)] bg-surface/80 px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="hub-popover absolute right-0 z-50 mt-2.5 w-72 max-w-[calc(100vw-2rem)] space-y-3.5 rounded-2xl border p-3.5 text-ink shadow-2xl"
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
              </div>
            )}
          </div>
        </div>

        {/* Numbered step pills — only shown when there are multiple steps or a completion trophy */}
        {(plan.steps.length > 1 || plan.completed) && (
          <ol
            aria-label={t("selfStudy:plan.stepsLabel")}
            className="flex flex-wrap items-center gap-1.5 sm:gap-1"
          >
            {route.map(({ item: step, planIndex: index, position }) => {
              const isCurrent = index === plan.nextStepIndex;
              const isSelected = index === selectedIndex;
              const isMistakeReviewStep =
                step.kind === "Review" && opensMistakeReview(step);
              const shortLabel = isMistakeReviewStep
                ? t("studentHome:hub.voyage.kindReview")
                : t(`selfStudy:skills.${step.skill}`);
              return (
                <li
                  key={`${step.skill}-${index}`}
                  data-plan-step={step.skill}
                  data-plan-step-done={step.done ? "yes" : "no"}
                  className="inline-flex items-center"
                >
                  {position > 1 && (
                    <ChevronRight
                      size={12}
                      strokeWidth={2}
                      aria-hidden
                      className="mx-0.5 hidden text-ink-subtle sm:block"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(index)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      step.done
                        ? "border-transparent bg-emerald-50 font-medium text-emerald-700 hover:opacity-90"
                        : isSelected
                          ? "border-[var(--hub-border-strong)] bg-surface font-bold text-[var(--hub-brand-ink)] shadow-2xs"
                          : "border-transparent font-medium text-ink-muted hover:bg-surface hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-bold tabular-nums",
                        step.done
                          ? "bg-emerald-600 text-white"
                          : isSelected
                            ? "bg-[var(--hub-brand)] text-white"
                            : "border border-line bg-surface text-ink-subtle",
                      )}
                    >
                      {step.done ? (
                        <Check size={10} strokeWidth={3} />
                      ) : (
                        position
                      )}
                    </span>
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
                <ChevronRight
                  size={12}
                  strokeWidth={2}
                  aria-hidden
                  className="mx-0.5 hidden text-ink-subtle sm:block"
                />
                <button
                  type="button"
                  onClick={() => setSelectedIndex(plan.steps.length)}
                  aria-label={t("studentHome:hub.voyage.goalNode")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isGoalSelected
                      ? "border-[var(--hub-border-strong)] bg-surface text-[var(--hub-amber)] shadow-2xs"
                      : "border-transparent text-ink-muted hover:bg-surface hover:text-ink",
                  )}
                >
                  <Trophy size={12} aria-hidden />
                  <span>{t("studentHome:hub.voyage.goalNode")}</span>
                </button>
              </li>
            )}
          </ol>
        )}
      </div>

      {/* 2. Harmonious Ocean-Mist Spotlight Stage (Single Filled Primary CTA on the Page) */}
      <div className="relative z-10 px-5 py-5 sm:px-6 sm:py-6">
        <motion.div
          key={`${selectedIndex}-${swapOffset[selectedIndex] ?? 0}-${plan.completed}`}
          initial={{ opacity: 0.78, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-8"
        >
          <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center sm:gap-5">
            <div
              aria-hidden
              className="hidden size-[80px] shrink-0 place-items-center rounded-2xl border border-[var(--hub-border)] bg-surface shadow-xs sm:grid"
            >
              {dolphin ? (
                <PondDolphin
                  species={dolphin.species}
                  equipment={dolphin.equipment ?? DEFAULT_EQUIPMENT}
                  stage={dolphin.stage}
                  width={68}
                  swim
                  mood={
                    plan.completed || plan.doneCount > 0 ? "excited" : "happy"
                  }
                  className="h-auto"
                />
              ) : (
                <DolphinMascot
                  size={52}
                  mood={
                    plan.completed || plan.doneCount > 0 ? "excited" : "happy"
                  }
                  swim
                />
              )}
            </div>

            {isGoalSelected || !resolvedStep ? (
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hub-amber)]">
                  <Trophy size={13} aria-hidden />
                  <span>{t("studentHome:hub.voyage.goalNode")}</span>
                </p>
                <h2
                  id="today-title"
                  className="text-xl font-extrabold leading-snug tracking-tight text-ink sm:text-2xl"
                >
                  {plan.completed
                    ? t("selfStudy:plan.doneTitle")
                    : t("studentHome:hub.voyage.goalRemainingTitle", {
                        count: plan.steps.length - plan.doneCount,
                      })}
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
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
                  {plan.steps.length > 1 && (
                    <>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">
                        {t("selfStudy:hub.minutesShort", {
                          count: activeStep?.minutes ?? 5,
                        })}
                      </span>
                    </>
                  )}
                </p>

                <h2
                  id="today-title"
                  aria-label={resolvedStep.accessibleTitle}
                  className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-xl font-extrabold leading-snug tracking-tight text-ink sm:text-2xl"
                >
                  <span>{resolvedStep.title}</span>
                  {/* Review step promotes the weak topic directly into the headline, so only show the tag pill on non-Review practice steps */}
                  {resolvedStep.detailTag && activeStep?.kind !== "Review" && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--hub-border)] bg-surface px-2 py-0.5 text-xs font-medium tracking-normal text-ink-muted">
                      <Tag size={11} aria-hidden />
                      <span>{resolvedStep.detailTag}</span>
                    </span>
                  )}
                </h2>

                <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
                  {resolvedStep.reason}
                </p>
              </div>
            )}
          </div>

          {/* Primary Action Column */}
          <div className="flex shrink-0 flex-wrap items-center gap-2.5 md:flex-col md:items-stretch">
            {isGoalSelected || !resolvedStep ? (
              plan.completed ? (
                <button
                  type="button"
                  onClick={onPracticeMore}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{t("selfStudy:plan.practiseMore")}</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedIndex(plan.nextStepIndex ?? 0)}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--hub-brand)] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--hub-brand)] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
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
                    className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--hub-border)] bg-surface/80 px-4 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Shuffle size={12} aria-hidden />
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
