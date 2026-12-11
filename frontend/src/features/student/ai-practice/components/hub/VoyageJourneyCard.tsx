import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Mic,
  Settings,
  Shuffle,
  Tag,
  Trophy,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { SELF_STUDY_SKILL_ICONS } from "@/features/student/self-study/components/PracticeStage";
import { useSetDailyGoal } from "@/features/student/self-study/hooks/useDailyPlan";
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

interface WavePoint {
  x: number;
  y: number;
}

const LEAD_IN_START: WavePoint = { x: 18, y: 122 };
const SVG_W = 880;
const SVG_H = 192;

function getWavePoints(stepCount: number): WavePoint[] {
  if (stepCount <= 1) {
    return [
      { x: 260, y: 112 },
      { x: 640, y: 96 },
    ];
  }
  if (stepCount === 2) {
    return [
      { x: 200, y: 118 },
      { x: 465, y: 88 },
      { x: 730, y: 112 },
    ];
  }
  if (stepCount === 3) {
    return [
      { x: 150, y: 122 },
      { x: 365, y: 86 },
      { x: 580, y: 122 },
      { x: 788, y: 88 },
    ];
  }
  const total = stepCount + 1;
  return Array.from({ length: total }, (_, index) => ({
    x: Math.round(135 + ((800 - 135) * index) / (total - 1)),
    y: index % 2 === 0 ? 122 : 86,
  }));
}

function buildWavePath(pts: WavePoint[]): string {
  if (pts.length === 0) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const mid = (p0.x + p1.x) / 2;
    d += ` C ${mid} ${p0.y}, ${mid} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function buildLeadInPath(firstStop: WavePoint): string {
  const mid = (LEAD_IN_START.x + firstStop.x) / 2;
  return `M ${LEAD_IN_START.x} ${LEAD_IN_START.y} C ${mid} ${LEAD_IN_START.y + 8}, ${mid} ${firstStop.y - 10}, ${firstStop.x} ${firstStop.y}`;
}

function phinPositionFor(
  pts: WavePoint[],
  doneCount: number,
  stepCount: number,
): WavePoint {
  const first = pts[0];
  if (doneCount <= 0) {
    return { x: Math.max(58, first.x - 86), y: first.y - 44 };
  }
  if (doneCount >= stepCount) {
    const goal = pts[pts.length - 1];
    return { x: goal.x - 74, y: goal.y - 36 };
  }
  const prev = pts[Math.min(doneCount - 1, pts.length - 1)];
  const next = pts[Math.min(doneCount, pts.length - 1)];
  return {
    x: (prev.x + next.x) / 2,
    y: (prev.y + next.y) / 2 - 28,
  };
}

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
  }) => void;
  onStartSpeakingStep: (scenario: AiScenarioPreset | null) => void;
  onStartListeningStep: (video: ListeningVideo | null) => void;
  onPracticeMore: () => void;
}

/**
 * Interactive Ocean Voyage Map (Tone 1 — Luminous Ocean-Mist) uniting the student's
 * 3-pillar daily journey (Self-Study → AI Speaking → Listening Video) with Phin
 * gliding along an animated ocean wave, a compact gear popover for pace & set length,
 * and a focused single-action Spotlight Dock with 1-tap swap.
 */
export function VoyageJourneyCard({
  plan,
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

  // Track which node the learner is previewing in the Spotlight Dock; resets cleanly whenever the plan state changes.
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
  // Per-step swap offsets so "Swap lesson" cycles cleanly among real skills/scenarios/videos.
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

  const pts = useMemo(
    () => getWavePoints(plan.steps.length),
    [plan.steps.length],
  );
  const wavePath = useMemo(() => buildWavePath(pts), [pts]);
  const leadInPath = useMemo(() => buildLeadInPath(pts[0]), [pts]);
  const phinPos = useMemo(
    () => phinPositionFor(pts, plan.doneCount, plan.steps.length),
    [pts, plan.doneCount, plan.steps.length],
  );
  const progressFraction =
    plan.steps.length > 0
      ? Math.min(1, plan.doneCount / plan.steps.length)
      : 0;

  const isGoalSelected = selectedIndex >= plan.steps.length;
  const activeStep: DailyPlanStep | null = isGoalSelected
    ? null
    : (plan.steps[selectedIndex] ?? null);

  // Resolve active step's live content (applying any student-initiated "Swap" cleanly).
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
      const title = t("selfStudy:suggestTitle", { skill: skillLabel });
      const accessibleTitle = detailTag
        ? t("selfStudy:suggestTitleDetail", {
            skill: skillLabel,
            label: detailTag,
          })
        : title;
      const reason = isOriginal
        ? t(`selfStudy:reasons.${activeStep.reason}`, { skill: skillLabel })
        : t("studentHome:hub.voyage.swappedSelfStudyReason", {
            skill: skillLabel,
          });
      return {
        kind: "self-study" as const,
        skill,
        detailTag,
        reason,
        title,
        accessibleTitle,
        canSwap: pool.length > 1 && !activeStep.done,
        eyebrow: t("studentHome:hub.voyage.stepPill", {
          index: selectedIndex + 1,
          kind: t("studentHome:hub.voyage.kindSelfStudy"),
        }),
        cta:
          plan.doneCount > 0 && selectedIndex === plan.nextStepIndex
            ? t("selfStudy:plan.continue")
            : t("studentHome:hub.voyage.ctaSelfStudy", { count: sessionSize }),
        launch: () =>
          onStartSelfStudyStep({
            skill,
            detailTag,
            reason: isOriginal ? activeStep.reason : "StudentChoice",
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

    // Listening pillar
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
      className="hub-voyage-shell relative rounded-[26px] border transition-colors"
    >
      {/* Ambient Ocean Mist Glow — clipped in its own backdrop so Gear Popover floats freely */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]"
      >
        <div className="absolute -right-12 -top-24 size-72 rounded-full bg-sky-400/15 blur-3xl" />
        <div className="absolute -bottom-24 -left-16 size-64 rounded-full bg-teal-400/15 blur-3xl" />
      </div>

      {/* 1. Top Status Pill + Gear Settings Popover (z-30 above map nodes) */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
        <p className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)]/90 px-3 py-1 text-[11px] font-bold tracking-wide text-ink backdrop-blur-xs sm:gap-2 sm:text-xs">
          {plan.completed ? (
            <CheckCircle2
              size={14}
              className="text-emerald-500"
              aria-hidden
            />
          ) : (
            <span
              className="size-2 animate-pulse rounded-full bg-amber-400"
              aria-hidden
            />
          )}
          <span className="uppercase">{t("selfStudy:plan.label")}</span>
          <span className="font-semibold normal-case tracking-normal text-ink-muted tabular-nums">
            ·{" "}
            {t("selfStudy:plan.progress", {
              done: plan.doneCount,
              total: plan.steps.length,
            })}
          </span>
        </p>

        {/* Gear Trigger + Popover (Pace 5/10/15 min + Self-Study Size 5/10/15/20 Qs) */}
        <div ref={gearRef} className="relative">
          <button
            type="button"
            data-hub-gear-trigger
            aria-expanded={gearOpen}
            aria-haspopup="dialog"
            aria-label={t("studentHome:hub.voyage.settingsButton")}
            onClick={() => setGearOpen((open) => !open)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)]/90 py-1.5 pl-3 pr-2 text-xs font-bold text-ink transition-colors hover:border-[var(--hub-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Clock
              size={13}
              className="text-[var(--hub-brand-ink)]"
              aria-hidden
            />
            <span className="tabular-nums">
              {t("studentHome:hub.voyage.pacePill", {
                minutes: plan.goalMinutes,
              })}
            </span>
            <span className="grid size-5 place-items-center rounded-full bg-[var(--hub-brand-soft)] text-[var(--hub-brand-ink)]">
              <Settings size={12} aria-hidden />
            </span>
          </button>

          {gearOpen && (
            <div
              role="dialog"
              aria-label={t("studentHome:hub.voyage.settingsTitle")}
              className="hub-popover absolute left-0 z-50 mt-2.5 w-72 max-w-[calc(100vw-2rem)] space-y-3.5 rounded-2xl border p-3.5 shadow-2xl sm:left-auto sm:right-0"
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

      {/* 2. Curved Ocean Wave Canvas + Swimming Phin + Stepping-Stone Nodes */}
      <div className="relative z-10 px-3 pb-3 pt-2 sm:px-6 sm:pb-2">
        <div className="relative mx-auto h-[168px] w-full max-w-[880px] sm:h-[192px]">
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="hubWaveProgress"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor="#10b981" />
                <stop offset="55%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#f59e0b" />
              </linearGradient>
              <linearGradient
                id="hubWaveLeadIn"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
                <stop offset="50%" stopColor="#0ea5e9" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.9" />
              </linearGradient>
            </defs>

            {/* Graceful Lead-in Wave so Phin always glides on illuminated water at 0/N */}
            <path
              d={leadInPath}
              fill="none"
              stroke="url(#hubWaveLeadIn)"
              strokeWidth="8"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {/* Base Wave Track */}
            <path
              d={wavePath}
              fill="none"
              stroke="var(--hub-map-track)"
              strokeWidth="9"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            {/* Flowing Current Dashes */}
            <path
              d={wavePath}
              fill="none"
              stroke="var(--hub-map-dash)"
              strokeWidth="2.5"
              strokeDasharray="6 12"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className="hub-flow-dash"
            />
            {/* Animated Completed Wave Fill */}
            <motion.path
              d={wavePath}
              fill="none"
              stroke="url(#hubWaveProgress)"
              strokeWidth="9"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: progressFraction }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>

          {/* Swimming Phin Mascot gliding directly ON the ocean wave (zero sticker outline!) */}
          <motion.div
            aria-hidden
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
            animate={{
              left: `${(phinPos.x / SVG_W) * 100}%`,
              top: `${(phinPos.y / SVG_H) * 100}%`,
            }}
            transition={{ type: "spring", stiffness: 120, damping: 18 }}
          >
            <div className="hub-phin-glide relative scale-75 sm:scale-100">
              <span className="absolute -left-2 top-[64%]">
                <span className="hub-spray-dot absolute size-1.5 rounded-full bg-sky-400/80" />
                <span
                  className="hub-spray-dot absolute size-1 rounded-full bg-teal-300/85"
                  style={{ animationDelay: "0.28s" }}
                />
                <span
                  className="hub-spray-dot absolute size-1.5 rounded-full bg-sky-300/80"
                  style={{ animationDelay: "0.56s" }}
                />
              </span>
              <DolphinMascot
                size={58}
                mood={
                  plan.completed || plan.doneCount > 0 ? "excited" : "happy"
                }
                swim
              />
            </div>
          </motion.div>

          {/* Stepping-Stone Nodes + Daily Goal Node */}
          <ol
            aria-label={t("selfStudy:plan.stepsLabel")}
            className="absolute inset-0 z-10 m-0 list-none p-0"
          >
            {plan.steps.map((step, index) => {
              const p = pts[index];
              const Icon = stepIcon(step.skill);
              const isCurrent = index === plan.nextStepIndex;
              const isSelected = index === selectedIndex;
              const shortLabel = t(`selfStudy:skills.${step.skill}`);

              return (
                <li
                  key={`${step.skill}-${index}`}
                  data-plan-step={step.skill}
                  data-plan-step-done={step.done ? "yes" : "no"}
                  className="absolute -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${(p.x / SVG_W) * 100}%`,
                    top: `${(p.y / SVG_H) * 100}%`,
                  }}
                >
                  <div className="relative flex flex-col items-center">
                    <div className="relative">
                      {isCurrent && (
                        <span
                          aria-hidden
                          className="hub-beacon-ring pointer-events-none absolute -inset-1.5 rounded-full border-2 border-amber-400/80"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedIndex(index)}
                        aria-current={isCurrent ? "step" : undefined}
                        className={cn(
                          "hub-map-node relative grid cursor-pointer place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isCurrent
                            ? "size-12 sm:size-[60px]"
                            : "size-11 sm:size-[52px]",
                          step.done
                            ? "border-b-[4px] border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 text-white shadow-[0_8px_18px_rgba(16,185,129,0.32)]"
                            : isCurrent
                              ? "border-b-[4px] border-amber-600 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_10px_24px_rgba(245,158,11,0.38)]"
                              : "border-[1.5px] border-b-[4px] border-[var(--hub-border-strong)] border-b-[var(--hub-border-lip)] bg-[var(--hub-surface)] text-ink-muted shadow-sm",
                          isSelected &&
                            "ring-4 ring-[var(--hub-brand)]/35 ring-offset-2 ring-offset-transparent",
                        )}
                      >
                        {step.done ? (
                          <Check size={22} strokeWidth={3} aria-hidden />
                        ) : (
                          <Icon size={20} strokeWidth={2.2} aria-hidden />
                        )}
                        <span className="sr-only">
                          {shortLabel}:{" "}
                          {step.done
                            ? t("selfStudy:plan.stepDone")
                            : t("selfStudy:plan.stepTodo")}
                        </span>
                      </button>
                    </div>

                    <span
                      className={cn(
                        "pointer-events-none absolute left-1/2 top-full mt-1.5 w-20 -translate-x-1/2 rounded-full px-1 py-0.5 text-center text-[11px] font-extrabold leading-tight transition-colors sm:mt-2 sm:w-auto sm:whitespace-nowrap sm:px-2.5 sm:text-xs",
                        isCurrent
                          ? "bg-[var(--hub-surface)] text-ink shadow-xs ring-1 ring-[var(--hub-border)]"
                          : step.done
                            ? "text-emerald-700"
                            : "text-ink-muted",
                      )}
                    >
                      {shortLabel}
                    </span>
                  </div>
                </li>
              );
            })}

            {/* Final Daily Goal Trophy Node */}
            {pts[plan.steps.length] && (
              <li
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${(pts[plan.steps.length].x / SVG_W) * 100}%`,
                  top: `${(pts[plan.steps.length].y / SVG_H) * 100}%`,
                }}
              >
                <div className="relative flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(plan.steps.length)}
                    aria-label={t("studentHome:hub.voyage.goalNode")}
                    className={cn(
                      "hub-map-node grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-[52px]",
                      plan.completed
                        ? "border-b-[4px] border-amber-600 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_10px_24px_rgba(245,158,11,0.38)]"
                        : "border-[1.5px] border-b-[4px] border-[var(--hub-border-strong)] border-b-[var(--hub-border-lip)] bg-[var(--hub-surface)] text-ink-muted shadow-sm",
                      isGoalSelected &&
                        "ring-4 ring-[var(--hub-brand)]/35 ring-offset-2 ring-offset-transparent",
                    )}
                  >
                    <Trophy size={20} strokeWidth={2.2} aria-hidden />
                  </button>
                  <span
                    className={cn(
                      "pointer-events-none absolute left-1/2 top-full mt-1.5 w-20 -translate-x-1/2 text-center text-[11px] font-extrabold leading-tight sm:mt-2 sm:w-auto sm:whitespace-nowrap sm:text-xs",
                      plan.completed
                        ? "text-[var(--hub-amber)]"
                        : "text-ink-muted",
                    )}
                  >
                    {t("studentHome:hub.voyage.goalNode")}
                  </span>
                </div>
              </li>
            )}
          </ol>
        </div>
      </div>

      {/* 3. Spotlight Action Dock */}
      <div className="relative z-10 mx-4 mb-4 rounded-2xl border border-[var(--hub-dock-border)] bg-[var(--hub-dock-bg)] p-4 backdrop-blur-md sm:mx-6 sm:mb-5">
        <motion.div
          key={`${selectedIndex}-${swapOffset[selectedIndex] ?? 0}-${plan.completed}`}
          initial={{ opacity: 0.7, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between"
        >
          {isGoalSelected || !resolvedStep ? (
            <>
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--hub-amber-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--hub-amber)]">
                  <Trophy size={12} aria-hidden />
                  <span>{t("studentHome:hub.voyage.goalNode")}</span>
                </span>
                <h2
                  id="today-title"
                  className="text-lg font-extrabold tracking-tight text-ink sm:text-xl"
                >
                  {plan.completed
                    ? t("selfStudy:plan.doneTitle")
                    : t("studentHome:hub.voyage.goalRemainingTitle", {
                        count: plan.steps.length - plan.doneCount,
                      })}
                </h2>
                <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">
                  {plan.completed
                    ? t("selfStudy:plan.doneBody")
                    : t("studentHome:hub.voyage.goalRemainingBody")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {plan.completed ? (
                  <button
                    type="button"
                    onClick={onPracticeMore}
                    className="hub-tactile-btn inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-b-[3px] border-emerald-700 bg-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t("selfStudy:plan.practiseMore")}</span>
                    <ArrowRight size={16} aria-hidden />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIndex(plan.nextStepIndex ?? 0)
                    }
                    className="hub-tactile-btn inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-b-[3px] border-[var(--hub-brand-lip)] bg-[var(--hub-brand)] px-5 py-2.5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t("studentHome:hub.voyage.backToActiveStep")}</span>
                    <ArrowRight size={16} aria-hidden />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      activeStep?.done
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-[var(--hub-brand-soft)] text-[var(--hub-brand-ink)]",
                    )}
                  >
                    {activeStep?.done && (
                      <Check size={11} strokeWidth={3} aria-hidden />
                    )}
                    <span>{resolvedStep.eyebrow}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-ink-subtle">
                    <Clock size={11} aria-hidden />
                    <span>
                      {t("selfStudy:hub.minutesShort", {
                        count: activeStep?.minutes ?? 5,
                      })}
                    </span>
                  </span>
                </div>

                <h2
                  id="today-title"
                  aria-label={resolvedStep.accessibleTitle}
                  className="flex flex-wrap items-center gap-2 text-lg font-extrabold tracking-tight text-ink sm:text-xl"
                >
                  <span>{resolvedStep.title}</span>
                  {resolvedStep.detailTag && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface-2)] px-2.5 py-0.5 text-xs font-semibold tracking-normal text-ink">
                      <Tag
                        size={11}
                        className="text-[var(--hub-amber)]"
                        aria-hidden
                      />
                      <span>{resolvedStep.detailTag}</span>
                    </span>
                  )}
                </h2>

                <p className="max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
                  {resolvedStep.reason}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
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
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--hub-border-strong)] bg-[var(--hub-surface)] px-3.5 py-2 text-xs font-bold text-ink transition-colors hover:bg-[var(--hub-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Shuffle size={14} aria-hidden />
                    <span>{t("studentHome:hub.voyage.swapLesson")}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isStarting}
                  onClick={resolvedStep.launch}
                  className="hub-tactile-btn inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-b-[3px] border-[var(--hub-brand-lip)] bg-[var(--hub-brand)] px-6 py-2.5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                >
                  {isStarting ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden />
                  ) : (
                    <ArrowRight size={16} aria-hidden />
                  )}
                  <span>
                    {activeStep?.done
                      ? t("studentHome:hub.voyage.practiceAgain")
                      : resolvedStep.cta}
                  </span>
                </button>
              </div>
            </>
          )}
        </motion.div>
      </div>

      {/* Hidden sr-only numeric flow to keep NumberFlow progress accessible */}
      <span className="sr-only">
        <NumberFlow value={plan.doneCount} />
      </span>
    </div>
  );
}
