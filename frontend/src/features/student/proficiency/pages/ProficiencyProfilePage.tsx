import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Compass,
  Headphones,
  Info,
  Mic,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { SELF_STUDY_SKILL_THEMES } from "@/features/student/self-study/levelProgressVisual";
import { SELF_STUDY_SKILL_ICONS } from "@/features/student/self-study/components/PracticeStage";
import { ProgressRing } from "@/features/student/self-study/components/ProgressRing";
import { DailyGoalPicker } from "@/features/student/self-study/components/DailyGoalPicker";
import { useLearningSnapshot } from "@/features/student/learning-snapshot/useLearningSnapshot";
import { useStartSelfStudy } from "@/features/student/self-study/hooks/useStartSelfStudy";
import {
  mistakeReviewPath,
  opensMistakeReview,
  reviewTopicName,
} from "@/features/student/self-study/reviewTopic";
import {
  isSelfStudySkill,
  type DailyPlanSkill,
  type DailyPlanStep,
  type SelfStudyRecommendation,
  type SelfStudySkill,
} from "@/features/student/self-study/types";
import { AttemptStatusChip } from "@/features/student/placement/components/AttemptStatusChip";
import { PlacementRetakePanel } from "@/features/student/placement/components/PlacementRetakePanel";
import { placementRoutes } from "@/features/student/placement/paths";
import { useWaitParts } from "@/features/student/placement/useWaitParts";
import { useTranslation } from "@/shared/i18n";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { CEFR_LEVELS, skillRows, splitSkills } from "../proficiencyModel";
import { LearningGoalsCard } from "../components/LearningGoalsCard";
import { ProficiencySummaryCard } from "../components/ProficiencySummaryCard";
import { SkillMatrixWorkspace } from "../components/SkillMatrixWorkspace";
import { useProficiencySummary } from "../useProficiencySummary";

const PAGE_SIZE = 10;
const INITIAL_VISIBLE_TESTS = 5;

const QUIET_SURFACE =
  "rounded-2xl border border-slate-900/[0.07] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.03)]";

/** The main button of the "Recommended next step" panel and the sentence that says why. */
interface NextStepAction {
  skill: DailyPlanSkill;
  reason: string;
  cta: string;
  /** The self-study skill the button starts a set of, so only that start shows the wait; null when it opens another screen. */
  starts: SelfStudySkill | null;
  open: () => void;
}

export default function ProficiencyProfilePage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const [inspectedSkill, setInspectedSkill] = useState<string>("");
  const student = user?.role === "Student";
  // Where the student stands, in one read shared with the Learning Hub and the overview, so the three screens never disagree.
  const snapshotQuery = useLearningSnapshot(student);
  const snapshot = snapshotQuery.data;
  const plan = snapshot?.dailyPlan.ready ? snapshot.dailyPlan : null;

  useEffect(() => {
    if (!goalsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGoalsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goalsOpen]);

  // The AI review: its overview card, and each skill's assessment inside the Master–Detail workspace.
  const review = useProficiencySummary(student);
  const reviewSkills = review.view?.content?.skills ?? [];
  const reviewBasis = review.view?.skillBasis ?? [];

  // The same one-tap start as the Learning Hub: the practice screen opens at once and waits there for the session, and a
  // new session's notice is shown the same way.
  const {
    start: startPractice,
    isStarting,
    startingSkill,
  } = useStartSelfStudy();

  const historyQuery = useQuery({
    queryKey: ["placement-history", user?.id, page],
    queryFn: () => adaptivePlacementApi.history(user!.id, undefined, page),
    enabled: student,
    staleTime: 60000,
    placeholderData: (previous) => previous,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });

  const availability = snapshot?.placement;
  const evidence = snapshot?.placementEvidence ?? null;
  const skillLevels = snapshot?.skills;
  const level = availability?.currentLevel ?? evidence?.estimatedCefr ?? null;
  const holding = availability?.levelHolding ?? false;
  const totalTests = historyQuery.data?.totalCount ?? 0;
  // A first test is started from the Learning Hub; "retake" only makes sense once a test exists.
  const hasTest = Boolean(
    level || availability?.latestResultAttemptId || totalTests > 0,
  );
  const loading = snapshotQuery.isLoading;
  // The placement is what this page is about: without it (the snapshot failed, or came without it) the page says so and offers a retry.
  const failed =
    (snapshotQuery.isError && !snapshot) || (!!snapshot && !availability);

  // The skills the test covers: the running policy's, else those of the last result, else the placement skills.
  const covered =
    availability?.policy?.skills ??
    evidence?.skills.map((skill) => skill.skillCode) ??
    null;
  const split = splitSkills(covered, skillLevels);
  const measuredRows = skillRows(skillLevels, split.measured);
  const otherRows = skillRows(skillLevels, split.other);
  const assessedCount = [...measuredRows, ...otherRows].filter(
    (r) => r.state === "measured" || r.state === "holding",
  ).length;

  const historyItems = historyQuery.data?.items ?? [];
  const visibleHistoryItems = historyExpanded
    ? historyItems
    : historyItems.slice(0, INITIAL_VISIBLE_TESTS);
  const hiddenHistoryCount = Math.max(
    0,
    historyItems.length - visibleHistoryItems.length,
  );
  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    setHistoryExpanded(false);
  };

  const overview = snapshot?.recommendations;
  const topRecommendation = overview?.items[0] ?? null;
  const recommendedPractice =
    overview?.items.find(
      (item): item is SelfStudyRecommendation & { skill: SelfStudySkill } =>
        item.target === "self-study" && Boolean(item.skill),
    ) ?? null;
  const ceilingRetake =
    topRecommendation?.reason === "PracticeCeilingReached"
      ? topRecommendation
      : null;
  const ceilingSkillLabel = ceilingRetake?.detailTag
    ? t(`selfStudy:skills.${ceilingRetake.detailTag as SelfStudySkill}`, {
        defaultValue: ceilingRetake.detailTag,
      })
    : "";
  const waitParts = useWaitParts(availability?.retakeAvailableAt);
  const isWaitingRetake = Boolean(
    availability?.retakeAvailableAt && waitParts !== null,
  );
  const retakeIsPrimary = Boolean(
    availability?.resumeAttemptId ||
      ceilingRetake ||
      (topRecommendation?.target === "placement" && !isWaitingRetake),
  );
  const prioritySkill =
    recommendedPractice?.skill ?? ceilingRetake?.detailTag ?? null;
  const allSkillRows = [...measuredRows, ...otherRows];
  const levelStep = level
    ? CEFR_LEVELS.indexOf(level as (typeof CEFR_LEVELS)[number]) + 1
    : 0;
  const levelPercent =
    levelStep > 0 ? Math.round((levelStep / CEFR_LEVELS.length) * 100) : 0;
  const nextCefrLevel =
    levelStep > 0 && levelStep < CEFR_LEVELS.length
      ? CEFR_LEVELS[levelStep]
      : null;
  const remainingPlanSkills = (plan?.steps ?? [])
    .filter((step, idx) => !step.done && idx !== plan?.nextStepIndex)
    .map((step) => step.skill);
  const showHeroActionPanel = Boolean((hasTest && availability) || plan);

  // What to do next. Today's plan leads, as on the Learning Hub and the overview, so the three screens name the same step: its next
  // step is the main button and opens where the Hub opens it, and "Up next" lists the rest. Without a plan, or once every step is
  // done, the Hub's first practice suggestion is the button.
  const skillName = (skill: DailyPlanSkill) => t(`selfStudy:skills.${skill}`);
  const practiseCta = (skill: DailyPlanSkill) =>
    t("assessments:adaptive.profile.practiceSkillCta", {
      skill: skillName(skill),
    });
  const planStepAction = (step: DailyPlanStep): NextStepAction | null => {
    if (step.skill === "Speaking")
      return {
        skill: step.skill,
        reason: t("studentHome:hub.voyage.speakingStepReason"),
        cta: practiseCta(step.skill),
        starts: null,
        open: () => navigate("/student/learning?category=roleplay"),
      };
    if (step.skill === "Listening")
      return {
        skill: step.skill,
        reason: t("studentHome:hub.voyage.listeningStepReason"),
        cta: t("studentHome:hub.voyage.ctaListening"),
        starts: null,
        open: () => navigate("/student/learning?category=listening"),
      };
    if (!isSelfStudySkill(step.skill)) return null;
    const skill = step.skill;
    // A review of a topic said wrong in calls opens the mistake review with that topic first; any other step starts a set.
    const mistakeReview = opensMistakeReview(step);
    return {
      skill,
      reason: t(`selfStudy:reasons.${step.reason}`, {
        skill: skillName(skill),
        topic: reviewTopicName(step, i18n.language) ?? skillName(skill),
      }),
      cta: mistakeReview ? t("selfStudy:reviewMistakes") : practiseCta(skill),
      starts: mistakeReview ? null : skill,
      open: mistakeReview
        ? () => navigate(mistakeReviewPath(step.detailTag))
        : () =>
            startPractice({
              skill,
              detailLabel: step.detailTag,
              reason: step.reason,
            }),
    };
  };
  const suggestionAction: NextStepAction | null =
    overview?.sessionsReady && recommendedPractice
      ? {
          skill: recommendedPractice.skill,
          reason: t(`selfStudy:reasons.${recommendedPractice.reason}`, {
            skill: skillName(recommendedPractice.skill),
            topic:
              reviewTopicName(recommendedPractice, i18n.language) ??
              skillName(recommendedPractice.skill),
          }),
          cta: practiseCta(recommendedPractice.skill),
          starts: recommendedPractice.skill,
          open: () =>
            startPractice({
              skill: recommendedPractice.skill,
              detailLabel: recommendedPractice.detailTag,
              reason: recommendedPractice.reason,
            }),
        }
      : null;
  const planNextStep =
    plan && plan.nextStepIndex !== null
      ? (plan.steps[plan.nextStepIndex] ?? null)
      : null;
  const nextAction =
    (planNextStep && planStepAction(planNextStep)) ?? suggestionAction;
  const showNextAction = !retakeIsPrimary && nextAction !== null;

  return (
    <main
      className="mx-auto max-w-6xl space-y-6 sm:space-y-7 px-4 sm:px-6 pt-4 sm:pt-5 pb-16"
      data-proficiency-page
    >
      {/* Clean Editorial Header & Breadcrumb */}
      <header className="space-y-2">
        <Link
          to={placementRoutes.hub}
          className="group inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 rounded-md"
        >
          <ArrowLeft
            size={14}
            strokeWidth={1.75}
            className="transition-transform duration-150 group-hover:-translate-x-0.5"
            aria-hidden
          />
          <span>{t("assessments:adaptive.backToHub")}</span>
        </Link>

        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-slate-950 leading-tight">
            {t("assessments:adaptive.profile.title")}
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            {t("assessments:adaptive.profile.intro")}
          </p>
        </div>
      </header>

      {loading ? (
        <div role="status" className="space-y-6">
          <span className="sr-only">{t("assessments:adaptive.loading")}</span>
          <div className="grid gap-6 lg:grid-cols-12">
            <div
              aria-hidden
              className="lg:col-span-8 h-60 animate-pulse rounded-2xl bg-slate-100/90 border border-slate-200/60"
            />
            <div
              aria-hidden
              className="lg:col-span-4 h-60 animate-pulse rounded-2xl bg-slate-100/90 border border-slate-200/60"
            />
          </div>
          <div
            aria-hidden
            className="h-64 animate-pulse rounded-2xl bg-slate-100/90 border border-slate-200/60"
          />
        </div>
      ) : failed ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200/80 bg-red-50/70 p-6 shadow-2xs"
        >
          <p className="text-sm font-medium text-red-800">
            {t("assessments:adaptive.profile.loadError")}
          </p>
          <Button
            variant="outline"
            className="bg-white"
            onClick={() => {
              void snapshotQuery.refetch();
            }}
          >
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      ) : (
        <>
          {/* TIER 1 + 2: Compact Full-Width Ocean Hero uniting "Where I stand" & "What to study next" */}
          <section
            aria-labelledby="proficiency-current"
            className="ocean-hero-banner relative overflow-hidden rounded-[24px] border p-5 sm:p-6 text-white shadow-[0_14px_36px_rgb(8,46,79,0.16)]"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -right-14 -top-14 size-52 rounded-full bg-sky-300/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -left-10 bottom-0 size-44 rounded-full bg-cyan-300/10 blur-2xl"
            />

            <div
              className={cn(
                "relative grid gap-5 lg:items-center",
                showHeroActionPanel ? "lg:grid-cols-12" : "grid-cols-1",
              )}
            >
              {/* Left Half: "Where I stand" — compact CEFR ring, inline 7-dot trail, trust & goals chips */}
              <div
                className={cn(
                  "space-y-3",
                  showHeroActionPanel ? "lg:col-span-6" : "max-w-2xl",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    id="proficiency-current"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-100"
                  >
                    {t("assessments:adaptive.profile.currentLevel")}
                  </p>
                  {level && nextCefrLevel && (
                    <span className="inline-flex items-center rounded-full border border-sky-300/30 bg-sky-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-100">
                      {t("assessments:adaptive.profile.nextTargetShort", {
                        level: nextCefrLevel,
                      })}
                    </span>
                  )}
                </div>

                {level ? (
                  <div className="flex items-center gap-4">
                    <ProgressRing
                      percent={levelPercent}
                      size={74}
                      strokeWidth={6}
                      trackClassName="stroke-white/20"
                      fillClassName="stroke-sky-300"
                    >
                      <span className="text-base font-extrabold tracking-tight text-white leading-none tabular-nums">
                        {level}
                      </span>
                      <span className="mt-0.5 text-[10px] font-bold text-sky-200 tabular-nums">
                        {levelStep}/{CEFR_LEVELS.length}
                      </span>
                    </ProgressRing>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <p
                          data-current-level={level}
                          className="text-2xl sm:text-[26px] font-extrabold tracking-[-0.025em] leading-none text-white"
                        >
                          {t("assessments:adaptive.levelLabel", { level })}
                        </p>
                        <span className="text-xs font-semibold text-sky-200">
                          ·{" "}
                          {t(
                            `assessments:adaptive.profile.levelTitle.${level}`,
                            { defaultValue: level },
                          )}
                        </span>
                      </div>

                      {/* Compact inline 7-dot CEFR position strip (eliminates the redundant 130px rail) */}
                      <div
                        className="flex items-center gap-1.5 pt-0.5"
                        aria-hidden
                      >
                        {CEFR_LEVELS.map((cefr, idx) => {
                          const current = idx + 1 === levelStep;
                          const done = idx + 1 < levelStep;
                          return (
                            <span
                              key={cefr}
                              title={cefr}
                              className={cn(
                                "rounded-full transition-all",
                                current
                                  ? "h-2.5 w-6 bg-white shadow-[0_0_0_2px_rgba(125,211,252,0.5)]"
                                  : done
                                    ? "size-2 bg-sky-300"
                                    : "size-2 bg-white/25",
                              )}
                            />
                          );
                        })}
                      </div>

                      <p className="text-xs leading-5 text-sky-100/90 line-clamp-2">
                        {t(`assessments:adaptive.profile.canDo.${level}`, {
                          defaultValue: "",
                        })}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="hidden shrink-0 sm:grid size-18 place-items-center rounded-full border border-white/20 bg-white/10">
                      <DolphinMascot size={54} mood="happy" swim pop />
                    </div>
                    <div className="space-y-1.5">
                      <p
                        data-current-level="none"
                        className="text-2xl sm:text-[26px] font-extrabold tracking-[-0.025em] leading-tight text-white"
                      >
                        {t("assessments:adaptive.profile.notMeasured")}
                      </p>
                      <p className="text-xs sm:text-sm leading-relaxed text-sky-100/90">
                        {t("assessments:adaptive.profile.notMeasuredHelp")}
                      </p>
                    </div>
                  </div>
                )}

                {holding && level && (
                  <div
                    role="note"
                    data-level-holding
                    className="flex items-start gap-2 rounded-xl border-l-[3px] border-l-amber-300 bg-amber-400/20 px-3 py-2 text-xs text-amber-50 backdrop-blur-xs"
                  >
                    <Clock
                      size={14}
                      strokeWidth={1.75}
                      className="mt-0.5 shrink-0 text-amber-300"
                      aria-hidden
                    />
                    <span className="font-medium leading-5">
                      {t("assessments:adaptive.levelHolding", {
                        level,
                        latest: availability?.latestLevel ?? "",
                      })}
                    </span>
                  </div>
                )}

                {/* Compact utility chips: Evidence trust popover + Goals slide-over drawer trigger */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {level && (totalTests > 0 || evidence) && (
                    <button
                      type="button"
                      aria-expanded={trustOpen}
                      onClick={() => setTrustOpen((prev) => !prev)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-sky-50 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <Info size={12} className="text-sky-200" aria-hidden />
                      <span>
                        {totalTests > 0
                          ? t("assessments:adaptive.profile.trustChip", {
                              count: totalTests,
                            })
                          : t(
                              "assessments:adaptive.profile.measuredSkillsCount",
                              {
                                measured: assessedCount,
                                total: allSkillRows.length,
                              },
                            )}
                      </span>
                    </button>
                  )}

                  {student && user && (
                    <button
                      type="button"
                      data-goals-trigger
                      aria-expanded={goalsOpen}
                      onClick={() => setGoalsOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <SlidersHorizontal size={12} aria-hidden />
                      <span>{t("assessments:adaptive.profile.goalsChip")}</span>
                    </button>
                  )}

                  {!level && !availability?.resumeAttemptId && (
                    <button
                      type="button"
                      onClick={() => navigate(placementRoutes.hub)}
                      className="ocean-hero-cta inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border-b-[3px] px-4 py-1.5 text-xs font-extrabold shadow-[0_6px_18px_rgba(4,24,43,0.28)] transition-all hover:-translate-y-0.5 active:translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      <Compass size={13} aria-hidden />
                      <span>{t("assessments:adaptive.profile.goToHub")}</span>
                    </button>
                  )}
                </div>

                {/* Expandable inline trust details (keeps CEFR average explanation & dates 1 click away) */}
                {trustOpen && level && (
                  <div className="rounded-xl border border-white/20 bg-[#06233d]/55 p-3 text-xs leading-5 text-sky-100 space-y-1 backdrop-blur-xs">
                    {evidence && (
                      <p className="font-semibold text-white tabular-nums">
                        {t("assessments:adaptive.profile.measuredOn", {
                          date: formatDateTime(evidence.completedAt),
                        })}{" "}
                        ·{" "}
                        {t("assessments:adaptive.profile.measuredSkillsCount", {
                          measured: assessedCount,
                          total: allSkillRows.length,
                        })}
                      </p>
                    )}
                    <p className="text-sky-100/85">
                      {t("assessments:adaptive.profile.overallHelp")}
                    </p>
                  </div>
                )}
              </div>

              {/* Right Half: "What to study next" — single high-contrast white action panel from Planner/DailyPlan */}
              {showHeroActionPanel && (
                <div className="lg:col-span-6">
                  <div className="rounded-2xl bg-white p-4 sm:p-5 text-slate-900 shadow-[0_10px_28px_rgba(4,24,43,0.22)] space-y-3.5">
                    {showNextAction &&
                      nextAction &&
                      (() => {
                        const SkillIcon = isSelfStudySkill(nextAction.skill)
                          ? SELF_STUDY_SKILL_ICONS[nextAction.skill]
                          : nextAction.skill === "Speaking"
                            ? Mic
                            : Headphones;
                        const skillTheme = isSelfStudySkill(nextAction.skill)
                          ? SELF_STUDY_SKILL_THEMES[nextAction.skill]
                          : null;
                        return (
                          <div
                            className="space-y-3"
                            data-next-step-skill={nextAction.skill}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-700">
                                <span
                                  className={cn(
                                    "grid size-6 place-items-center rounded-lg",
                                    skillTheme
                                      ? [skillTheme.iconBg, skillTheme.iconText]
                                      : "bg-slate-100 text-slate-700",
                                  )}
                                >
                                  <SkillIcon size={13} aria-hidden />
                                </span>
                                <span>
                                  {t(
                                    "assessments:adaptive.profile.practiceNowTitle",
                                  )}
                                </span>
                              </span>
                              {plan && <DailyGoalPicker compact plan={plan} />}
                            </div>

                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <p className="min-w-0 text-xs sm:text-[13px] font-medium leading-5 text-slate-700">
                                {nextAction.reason}
                              </p>
                              <Button
                                variant="primary"
                                icon={ArrowRight}
                                isLoading={
                                  isStarting &&
                                  nextAction.starts !== null &&
                                  startingSkill === nextAction.starts
                                }
                                disabled={isStarting}
                                className="w-full justify-center whitespace-nowrap text-xs font-bold sm:w-auto sm:shrink-0 sm:px-5"
                                onClick={nextAction.open}
                              >
                                {nextAction.cta}
                              </Button>
                            </div>

                            {remainingPlanSkills.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-semibold">
                                  {t(
                                    "assessments:adaptive.profile.planThenLabel",
                                  )}
                                </span>
                                {remainingPlanSkills.map((skill, idx) => (
                                  <span
                                    key={`${skill}-${idx}`}
                                    data-plan-up-next-step={skill}
                                    className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700"
                                  >
                                    {t(`selfStudy:skills.${skill}`)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    {!showNextAction && plan && (
                      <div className="flex items-center justify-end">
                        <DailyGoalPicker compact plan={plan} />
                      </div>
                    )}

                    {hasTest && availability && (
                      <div
                        className={cn(
                          showNextAction && "border-t border-slate-100 pt-3",
                        )}
                      >
                        <PlacementRetakePanel
                          availability={availability}
                          layout="inline"
                          buttonVariant={
                            retakeIsPrimary ? "primary" : "outline"
                          }
                          readyTitle={
                            ceilingRetake
                              ? t(
                                  "assessments:adaptive.profile.ceilingRetakeTitle",
                                )
                              : undefined
                          }
                          readyBody={
                            ceilingRetake
                              ? t(
                                  "assessments:adaptive.profile.ceilingRetakeBody",
                                  {
                                    skill: ceilingSkillLabel,
                                  },
                                )
                              : undefined
                          }
                          buttonLabel={
                            ceilingRetake
                              ? t(
                                  "assessments:adaptive.profile.ceilingRetakeCta",
                                )
                              : undefined
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Slide-over Drawer for Learning Goals & Focus Skills (keeps settings out of the first viewport) */}
          {student && user && goalsOpen && (
            <div className="fixed inset-0 z-[75] flex justify-end">
              <div
                aria-hidden
                onClick={() => setGoalsOpen(false)}
                className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
              />
              <aside
                aria-label={t("assessments:adaptive.profile.goals.title")}
                className="relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl"
              >
                <div className="mb-3 flex justify-end">
                  <button
                    type="button"
                    aria-label={t(
                      "assessments:adaptive.profile.goalsDrawerClose",
                    )}
                    onClick={() => setGoalsOpen(false)}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35"
                  >
                    <X size={16} aria-hidden />
                  </button>
                </div>
                <LearningGoalsCard
                  userId={user.id}
                  prioritySkill={prioritySkill}
                  showDailyGoal={false}
                  embedded
                />
              </aside>
            </div>
          )}

          {/* TIER 2: Unified AI Coach Summary & 3-Column Horizontal Next Steps */}
          {student && <ProficiencySummaryCard state={review} />}

          {/* TIER 3: Master–Detail 7-Skill Workspace */}
          <SkillMatrixWorkspace
            measuredRows={measuredRows}
            otherRows={otherRows}
            reviewSkills={reviewSkills}
            reviewBasis={reviewBasis}
            writing={review.writing && review.view?.status !== "Unavailable"}
            selfStudySkills={overview?.skills}
            // This page only ever starts one of the self-study skills.
            startingSkill={startingSkill as SelfStudySkill | null}
            selectedSkill={inspectedSkill || undefined}
            onSelectSkill={setInspectedSkill}
            onStartPractice={
              overview?.sessionsReady
                ? (skill) => startPractice({ skill })
                : undefined
            }
          />
        </>
      )}

      {/* TIER 4: Collapsible 1-line Test History (expands to full paged table on click) */}
      <section
        aria-labelledby="proficiency-history"
        className={cn(QUIET_SURFACE, "overflow-hidden")}
      >
        {historyItems.length > 0 ? (
          <button
            type="button"
            data-history-toggle
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/35"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <h2
                id="proficiency-history"
                className="text-sm sm:text-[15px] font-semibold tracking-[-0.015em] text-slate-950"
              >
                {t("assessments:adaptive.profile.historyTitle")}
              </h2>
              {totalTests > 0 && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                  {totalTests}
                </span>
              )}
              {!historyOpen && historyItems[0] && (
                <span className="inline-flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span aria-hidden>·</span>
                  <span>
                    {t("assessments:adaptive.profile.historyLatestCompact", {
                      date: formatDateTime(historyItems[0].testedAt),
                    })}
                  </span>
                  <AttemptStatusChip row={historyItems[0]} />
                </span>
              )}
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 shrink-0">
              <span>
                {historyOpen
                  ? t("assessments:adaptive.profile.historyToggleClose")
                  : t("assessments:adaptive.profile.historyToggleOpen")}
              </span>
              <ChevronDown
                size={14}
                strokeWidth={2}
                className={cn(
                  "transition-transform duration-150",
                  historyOpen && "rotate-180",
                )}
                aria-hidden
              />
            </span>
          </button>
        ) : (
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-3.5 sm:px-6">
            <h2
              id="proficiency-history"
              className="text-sm sm:text-[15px] font-semibold tracking-[-0.015em] text-slate-950"
            >
              {t("assessments:adaptive.profile.historyTitle")}
            </h2>
          </div>
        )}

        {historyQuery.isLoading ? (
          <p
            role="status"
            className="border-t border-slate-100 px-6 py-6 text-center text-sm text-slate-500"
          >
            {t("assessments:adaptive.loading")}
          </p>
        ) : historyQuery.isError && !historyQuery.data ? (
          <div
            role="alert"
            className="border-t border-slate-100 px-6 py-5 space-y-2"
          >
            <p className="text-sm text-red-800">
              {t("assessments:adaptive.historyError")}
            </p>
            <Button
              variant="outline"
              onClick={() => void historyQuery.refetch()}
            >
              {t("assessments:adaptive.retry")}
            </Button>
          </div>
        ) : !historyItems.length ? (
          <p className="border-t border-slate-100 px-6 py-5 text-center text-xs sm:text-sm text-slate-500">
            {t("assessments:adaptive.profile.historyEmpty")}
          </p>
        ) : historyOpen ? (
          <>
            {/* Desktop Table Column Headers */}
            <div className="hidden sm:grid sm:grid-cols-[minmax(155px,1.15fr)_minmax(120px,0.9fr)_minmax(215px,1.45fr)_auto] items-center gap-4 border-y border-slate-100 bg-slate-50/60 px-6 py-2.5 text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
              <span>{t("assessments:adaptive.profile.historyCols.date")}</span>
              <span>
                {t("assessments:adaptive.profile.historyCols.result")}
              </span>
              <span>
                {t("assessments:adaptive.profile.historyCols.accuracy")}
              </span>
              <span className="text-right">
                {t("assessments:adaptive.profile.historyCols.action")}
              </span>
            </div>

            <ul className="divide-y divide-slate-100" data-test-history>
              {visibleHistoryItems.map((row) => {
                const scorePct =
                  row.totalScore !== null && row.maxScore && row.maxScore > 0
                    ? Math.round((row.totalScore / row.maxScore) * 100)
                    : null;
                const barTone =
                  scorePct === null
                    ? "bg-slate-300"
                    : scorePct >= 75
                      ? "bg-emerald-500"
                      : scorePct >= 40
                        ? "bg-brand-500"
                        : "bg-amber-400";

                return (
                  <li
                    key={row.attemptId}
                    className="grid grid-cols-1 sm:grid-cols-[minmax(155px,1.15fr)_minmax(120px,0.9fr)_minmax(215px,1.45fr)_auto] items-center gap-y-2 gap-x-4 px-5 py-3.5 sm:px-6 hover:bg-slate-50/65 transition-colors"
                  >
                    {/* Col 1: Date & Time (clean typography, no repeated icons) */}
                    <div className="min-w-0">
                      <span className="text-[13px] font-medium text-slate-800 tabular-nums">
                        {formatDateTime(row.testedAt)}
                      </span>
                    </div>

                    {/* Col 2: Result Chip */}
                    <div className="flex items-center">
                      <AttemptStatusChip row={row} />
                    </div>

                    {/* Col 3: Strictly aligned Accuracy Bar, Score & Percentage */}
                    <div className="flex items-center gap-2.5 text-xs text-slate-600 tabular-nums">
                      {row.totalScore !== null && row.maxScore !== null ? (
                        <>
                          {scorePct !== null && (
                            <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-[width] duration-300 ease-out",
                                  barTone,
                                )}
                                style={{
                                  width: `${Math.min(100, Math.max(scorePct, row.totalScore > 0 ? 5 : 0))}%`,
                                }}
                              />
                            </div>
                          )}
                          <span className="w-[78px] shrink-0 text-right font-medium text-slate-700 whitespace-nowrap">
                            {t("assessments:adaptive.historyScore", {
                              earned: row.totalScore,
                              max: row.maxScore,
                            })}
                          </span>
                          {scorePct !== null && (
                            <span className="w-9 shrink-0 text-right font-semibold text-slate-400">
                              {scorePct}%
                            </span>
                          )}
                        </>
                      ) : row.answeredItems !== null ? (
                        <span className="text-slate-500">
                          {t("assessments:adaptive.historyAnswered", {
                            count: row.answeredItems,
                          })}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </div>

                    {/* Col 4: Tactile Action Link */}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`${t("assessments:adaptive.viewResult")} ${formatDate(row.testedAt)}`}
                        onClick={() =>
                          navigate(
                            `/student/placement/adaptive/${row.attemptId}`,
                          )
                        }
                        className="group inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100/80 hover:text-brand-700 active:scale-[0.985] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35"
                      >
                        <span>
                          {t("assessments:adaptive.profile.viewDetails")}
                        </span>
                        <ArrowRight
                          size={13}
                          strokeWidth={1.75}
                          className="transition-transform duration-150 group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {historyItems.length > INITIAL_VISIBLE_TESTS && (
              <div className="flex justify-center border-t border-slate-100 bg-slate-50/35 px-5 py-2">
                <button
                  type="button"
                  onClick={() => setHistoryExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100/80 hover:text-brand-700 active:scale-[0.985] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35"
                >
                  <span>
                    {historyExpanded
                      ? t("assessments:adaptive.profile.historyShowLess")
                      : t("assessments:adaptive.profile.historyShowMore", {
                          count: hiddenHistoryCount,
                        })}
                  </span>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.75}
                    className={cn(
                      "transition-transform duration-150",
                      historyExpanded && "rotate-180",
                    )}
                    aria-hidden
                  />
                </button>
              </div>
            )}

            {historyQuery.data && historyQuery.data.totalPages > 1 && (
              <div className="border-t border-slate-100 px-5 py-3 sm:px-6">
                <Pagination
                  page={page}
                  totalPages={historyQuery.data.totalPages}
                  totalCount={historyQuery.data.totalCount}
                  pageSize={PAGE_SIZE}
                  onChange={handlePageChange}
                  className="border-0 bg-transparent p-0 shadow-none"
                />
              </div>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}
