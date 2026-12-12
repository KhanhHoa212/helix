import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Layers,
  RotateCcw,
  TrendingUp,
  Trophy,
  XCircle,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { selfStudyApi } from "../api/selfStudyApi";
import { useDailyPlan } from "../hooks/useDailyPlan";
import type { ComboStep } from "../pages/SelfStudyPage";
import { isOffLevel, levelProgressText } from "../types";
import type {
  SelfStudyItem,
  SelfStudyOutcome,
  SelfStudySession,
  SelfStudySkill,
  StartSelfStudyInput,
} from "../types";
import { PlanStation, vietnamDay } from "./PlanStation";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

// The same key as the player's, so the first half of a combo is read from its cache when it is there.
const sessionQueryKey = (sessionId: number) =>
  ["self-study", "session", sessionId] as const;

const COLLAPSED_QUESTION_COUNT = 5;

type QuestionFilter = "all" | "incorrect" | "correct" | "skipped";

/** Wrong answers first, then the ones left out, then the right ones: what is worth a second look comes first. */
const reviewOrder = (item: SelfStudyItem) =>
  !item.answer ? 1 : item.answer.isCorrect ? 2 : 0;

const optionText = (item: SelfStudyItem, keys: string[]) =>
  keys
    .map(
      (key) =>
        item.options.find((option) => option.key === key)?.content ?? key,
    )
    .join(", ");

/** The other skills a result offers, in a fixed order. */
const OTHER_SKILLS: Record<SelfStudySkill, SelfStudySkill[]> = {
  Grammar: ["Vocabulary"],
  Vocabulary: ["Grammar"],
  Reading: ["Grammar", "Vocabulary"],
};

function getHeroTone(completed: boolean, share: number) {
  if (!completed) {
    return {
      iconBox: "bg-surface-muted text-ink-muted",
      ringStroke: "stroke-ink-subtle",
      ringTrack: "stroke-line",
      ringText: "text-ink",
      Icon: BookOpen,
    };
  }
  if (share >= 0.8) {
    return {
      iconBox: "bg-emerald-600 text-white",
      ringStroke: "stroke-emerald-500",
      ringTrack: "stroke-emerald-500/20",
      ringText: "text-emerald-600",
      Icon: Trophy,
    };
  }
  if (share >= 0.5) {
    return {
      iconBox: "bg-brand-600 text-white",
      ringStroke: "stroke-brand-600",
      ringTrack: "stroke-brand-600/20",
      ringText: "text-brand-600",
      Icon: Award,
    };
  }
  return {
    iconBox: "bg-amber-600 text-white",
    ringStroke: "stroke-amber-500",
    ringTrack: "stroke-amber-500/20",
    ringText: "text-amber-600",
    Icon: BookOpen,
  };
}

function ScoreRing({
  percent,
  strokeClass,
  trackClass,
  textClass,
}: {
  percent: number;
  strokeClass: string;
  trackClass: string;
  textClass: string;
}) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference * (1 - clamped / 100);
  return (
    <div
      aria-hidden
      className="relative grid size-16 shrink-0 place-items-center"
    >
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeWidth="5.5"
          className={trackClass}
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn("transition-all duration-500", strokeClass)}
        />
      </svg>
      <span
        className={cn("absolute text-sm font-bold tabular-nums", textClass)}
      >
        {clamped}%
      </span>
    </div>
  );
}

function InlineLevelProgress({
  progress,
  scoredCount,
}: {
  progress: NonNullable<SelfStudyOutcome["level"]>;
  scoredCount: number | null;
}) {
  const { t } = useTranslation();
  const ratio =
    progress.answered < progress.window
      ? progress.answered / Math.max(1, progress.window)
      : progress.correct / Math.max(1, progress.neededCorrect);
  const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));

  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <h2
          id="self-study-level"
          className="inline-flex items-center gap-1.5 font-semibold text-ink"
        >
          <TrendingUp
            size={13}
            className="text-brand-600"
            aria-hidden
          />
          <span>{t("selfStudy:result.levelTitle")}</span>
          {progress.nextLevel && (
            <span className="font-bold tabular-nums text-ink-muted">
              · {progress.level} → {progress.nextLevel}
            </span>
          )}
        </h2>
        {scoredCount !== null && (
          <span className="text-xs font-medium tabular-nums text-ink-muted">
            {t("selfStudy:companion.scored")}: {scoredCount}
          </span>
        )}
      </div>

      {progress.nextLevel && (
        <div
          aria-hidden
          className="h-2 w-full overflow-hidden rounded-full bg-surface"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${Math.max(percent > 0 ? 4 : 0, percent)}%` }}
          />
        </div>
      )}

      <p className="text-xs leading-relaxed text-ink-muted">
        {levelProgressText(progress, t)}
      </p>
    </div>
  );
}

export function SessionResult({
  session,
  combo,
  isStarting,
  onReview,
  onExit,
  onStart,
}: {
  session: SelfStudySession;
  combo: ComboStep;
  isStarting: boolean;
  onReview: (position: number) => void;
  onExit: () => void;
  onStart: (input: StartSelfStudyInput, step?: ComboStep) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<QuestionFilter>("all");
  const [expanded, setExpanded] = useState(false);
  const [showAllLabels, setShowAllLabels] = useState(false);
  // The student's own choice to show or hide the questions; until then a set with no mistake in a plan is folded away.
  const [questionsToggled, setQuestionsToggled] = useState<boolean | null>(
    null,
  );
  const [openExplanations, setOpenExplanations] = useState<
    Record<number, boolean>
  >({});

  // Share the cached planner recommendations so the result screen suggests the same next skill as the Hub and Profile.
  const overviewQuery = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    staleTime: 30000,
    retry: false,
  });

  // Only for the quiet streak chip in the header bar; fails silently when unavailable.
  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    staleTime: 30000,
    retry: false,
  });
  const streak = contextQuery.data?.streakDays ?? 0;

  const { plan } = useDailyPlan();

  const toggleExplanation = (itemId: number) =>
    setOpenExplanations((current) => ({
      ...current,
      [itemId]: !current[itemId],
    }));

  const completed = session.status === "Completed";
  const skill = t(`selfStudy:skills.${session.skill}`);
  const SkillIcon = SELF_STUDY_SKILL_ICONS[session.skill];
  const skipped = session.items.length - session.answeredCount;
  const mistakes = session.items.filter(
    (item) => item.answer && !item.answer.isCorrect,
  ).length;
  const correctCount = session.items.filter(
    (item) => item.answer?.isCorrect,
  ).length;
  const retrying = session.reason === "RetryMistakes";
  const outcome = session.outcome;
  const share =
    session.answeredCount > 0
      ? session.correctCount / session.answeredCount
      : 0;
  const accuracyPercent = Math.round(share * 100);
  const hero = getHeroTone(completed, share);
  const HeroIcon = hero.Icon;

  const ordered = session.items
    .map((item, position) => ({ item, position }))
    .sort(
      (a, b) =>
        reviewOrder(a.item) - reviewOrder(b.item) || a.position - b.position,
    );

  const filtered = ordered.filter(({ item }) => {
    if (filter === "incorrect")
      return Boolean(item.answer && !item.answer.isCorrect);
    if (filter === "correct") return Boolean(item.answer?.isCorrect);
    if (filter === "skipped") return !item.answer;
    return true;
  });

  const filterTabs: {
    key: QuestionFilter;
    label: string;
    count: number;
  }[] = [
      {
        key: "all",
        label: t("selfStudy:result.filterAll", { count: ordered.length }),
        count: ordered.length,
      },
      ...(mistakes > 0
        ? [
          {
            key: "incorrect" as const,
            label: t("selfStudy:result.filterIncorrect", { count: mistakes }),
            count: mistakes,
          },
        ]
        : []),
      ...(correctCount > 0
        ? [
          {
            key: "correct" as const,
            label: t("selfStudy:result.filterCorrect", { count: correctCount }),
            count: correctCount,
          },
        ]
        : []),
      ...(skipped > 0
        ? [
          {
            key: "skipped" as const,
            label: t("selfStudy:result.filterSkipped", { count: skipped }),
            count: skipped,
          },
        ]
        : []),
    ];
  const showFilterTabs = filterTabs.length >= 3;
  const canCollapse = filtered.length > COLLAPSED_QUESTION_COUNT;
  const visibleQuestions =
    expanded || !canCollapse
      ? filtered
      : filtered.slice(0, COLLAPSED_QUESTION_COUNT);

  const sortedLabels = outcome
    ? [...outcome.labels].sort((a, b) => {
      const wrongA = a.answered - a.correct;
      const wrongB = b.answered - b.correct;
      if (wrongB !== wrongA) return wrongB - wrongA;
      const ratioA = a.answered > 0 ? a.correct / a.answered : 1;
      const ratioB = b.answered > 0 ? b.correct / b.answered : 1;
      return ratioA - ratioB;
    })
    : [];

  const weakLabels = sortedLabels.filter((l) => l.correct < l.answered);
  const perfectLabels = sortedLabels.filter((l) => l.correct >= l.answered);
  const shouldFoldPerfectLabels =
    sortedLabels.length > 3 && weakLabels.length > 0 && !showAllLabels;
  const visibleLabels = shouldFoldPerfectLabels ? weakLabels : sortedLabels;

  // The first half of a combo, shown with the second.
  const previous = useQuery({
    queryKey: sessionQueryKey(combo.prev ?? 0),
    queryFn: () => selfStudyApi.getSession(combo.prev!),
    enabled: Boolean(combo.prev),
  });

  const inCombo = Boolean(combo.then || combo.prev);
  const plannedNextPractice = overviewQuery.data?.items.find(
    (item): item is typeof item & { skill: SelfStudySkill } =>
      item.target === "self-study" &&
      Boolean(item.skill) &&
      item.skill !== session.skill,
  );
  // A set finished today is a station of today's plan: the next step is one tap away. An older session opened from the history
  // is only looked at.
  const station =
    completed &&
      !inCombo &&
      !retrying &&
      plan !== null &&
      plan.steps.length > 0 &&
      Boolean(session.endedAt) &&
      vietnamDay(session.endedAt!) === plan.planDate
      ? plan
      : null;
  const nextStationSkill =
    station && station.nextStepIndex !== null
      ? station.steps[station.nextStepIndex]?.skill
      : null;

  // Avoid showing a duplicate skill button when today's plan station already features that exact skill.
  const others: SelfStudySkill[] = Array.from(
    new Set([
      ...(plannedNextPractice ? [plannedNextPractice.skill] : []),
      ...OTHER_SKILLS[session.skill],
    ]),
  ).filter((other) => other !== combo.then && other !== nextStationSkill);

  const practisedPastLevel =
    completed &&
    !combo.then &&
    (Boolean(outcome?.level?.readyForPlacementRetake) ||
      overviewQuery.data?.items[0]?.reason === "PracticeCeilingReached");
  const retakeAvailableAt = overviewQuery.data?.retakeAvailableAt ?? null;
  const shouldOfferRetake = practisedPastLevel && !retakeAvailableAt;
  // Ready for a higher level, but the wait after the last placement test has not passed: say when, instead of saying nothing.
  const retakeWaitsUntil = practisedPastLevel ? retakeAvailableAt : null;

  // The station's button is the single dominant CTA on the screen; the others give way to it.
  const mainVariant = station ? "outline" : "primary";
  const foldQuestions = station !== null && mistakes === 0 && skipped === 0;
  const questionsShown = questionsToggled ?? !foldQuestions;
  const showMistakes = () => {
    setFilter("incorrect");
    setExpanded(true);
    setQuestionsToggled(true);
    document
      .getElementById("self-study-questions")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const prioritizeRetry =
    completed && !combo.then && mistakes > 0 && share < 0.7;
  const levelMoved =
    completed && Boolean(outcome?.level && outcome.level.moved !== 0);

  const phinMood =
    share >= 0.8 ? "excited" : share >= 0.5 ? "happy" : "worried";
  const phinMessage = t(
    session.answeredCount > 0 && share >= 1
      ? "selfStudy:result.phinPerfect"
      : share >= 0.8
        ? "selfStudy:result.phinGreat"
        : share >= 0.5
          ? "selfStudy:result.phinGood"
          : "selfStudy:result.phinKeep",
  );

  const showLabelsCard = completed && sortedLabels.length > 0;
  const hasRightRail = Boolean(station || showLabelsCard);

  return (
    <div
      className={cn(
        "grid grid-cols-1 items-start gap-6",
        hasRightRail && "lg:grid-cols-12",
      )}
    >
      {/* LEFT MAIN STAGE: Unified Result Hero + Questions Review */}
      <div
        className={cn(
          "min-w-0 space-y-5",
          hasRightRail ? "lg:col-span-8" : "mx-auto w-full max-w-4xl",
        )}
      >
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          {/* Clean Top Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <SkillIcon
                  size={14}
                  className="text-brand-600"
                  aria-hidden
                />
                <span>{skill}</span>
              </span>
              <span aria-hidden className="text-ink-subtle">
                ·
              </span>
              <span className="font-medium text-ink-muted">
                {levelMoved && outcome?.level
                  ? t("selfStudy:result.levelMoveBadge", {
                    from: session.practiceLevel,
                    to: outcome.level.level,
                  })
                  : t("selfStudy:practisingLevel", {
                    level: session.practiceLevel,
                  })}
              </span>
              {inCombo && (
                <Badge tone="info">
                  {t("selfStudy:result.comboPart", {
                    part: combo.then ? 1 : 2,
                  })}
                </Badge>
              )}
            </div>

            {streak > 0 && (
              <span
                title={t("selfStudy:companion.streakLabel", { count: streak })}
                className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-amber-600"
              >
                <Flame size={13} aria-hidden />
                <span>{t("selfStudy:companion.streak", { count: streak })}</span>
              </span>
            )}
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            {/* 1. Focused Score + Mini Phin Cheer (zero duplicate 80% or duplicate Phin card) */}
            <header className="flex items-start gap-4">
              {completed ? (
                <ScoreRing
                  percent={accuracyPercent}
                  strokeClass={hero.ringStroke}
                  trackClass={hero.ringTrack}
                  textClass={hero.ringText}
                />
              ) : (
                <span
                  className={cn(
                    "grid size-12 shrink-0 place-items-center rounded-2xl",
                    hero.iconBox,
                  )}
                >
                  <HeroIcon size={22} aria-hidden />
                </span>
              )}

              <div className="min-w-0 flex-1 space-y-1.5">
                <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                  {completed
                    ? t("selfStudy:player.resultScore", {
                      correct: session.correctCount,
                      answered: session.answeredCount,
                    })
                    : t("selfStudy:player.closedTitle")}
                </h1>

                {completed && (
                  <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                    <span className="shrink-0" aria-hidden>
                      <DolphinMascot size={26} mood={phinMood} />
                    </span>
                    <span>{phinMessage}</span>
                  </p>
                )}

                <p
                  data-result-counted={outcome?.counted ? "yes" : "no"}
                  className="text-xs leading-relaxed text-ink-muted"
                >
                  {!completed
                    ? t("selfStudy:player.closedBody")
                    : retrying
                      ? t("selfStudy:result.retryNote")
                      : outcome?.counted
                        ? outcome.profileCounted
                          ? t("selfStudy:result.counted")
                          : t("selfStudy:result.countedLevelOnly")
                        : t("selfStudy:result.notCounted", {
                          min: 3,
                          scored: outcome?.scoredCount ?? 0,
                        })}
                </p>

                {completed && skipped > 0 && (
                  <p className="text-xs font-medium text-ink-muted">
                    {t("selfStudy:player.resultSkipped", { count: skipped })}
                  </p>
                )}
              </div>
            </header>

            {/* 2. Prominent Level-Up Progress Bar (Khan Academy clarity — right inside the result) */}
            {completed && !retrying && outcome?.level && (
              <InlineLevelProgress
                progress={outcome.level}
                scoredCount={outcome.scoredCount ?? 0}
              />
            )}

            {/* Combo 2-Part Summary */}
            {combo.prev && previous.data && (
              <section
                aria-label={t("selfStudy:result.comboSummary")}
                className="grid grid-cols-2 divide-x divide-line rounded-xl border border-line bg-surface-muted/40 py-3 text-center"
              >
                {[previous.data, session].map((part) => (
                  <div key={part.id} className="px-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                      {t(`selfStudy:skills.${part.skill}`)}
                    </p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-ink">
                      {part.correctCount} / {part.answeredCount}
                    </p>
                  </div>
                ))}
              </section>
            )}

            {/* 3. Clean, Non-Overlapping Next Actions */}
            <div
              aria-labelledby="self-study-next"
              className="space-y-3 border-t border-line pt-4"
            >
              <h2 id="self-study-next" className="sr-only">
                {t("selfStudy:result.nextTitle")}
              </h2>

              {retakeWaitsUntil && (
                <p
                  data-result-retake-wait="yes"
                  className="text-xs leading-relaxed text-ink-muted"
                >
                  {t("selfStudy:result.retakeWaiting", {
                    date: formatDateTime(retakeWaitsUntil),
                  })}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {combo.then ? (
                  <>
                    <Button
                      icon={ArrowRight}
                      isLoading={isStarting}
                      onClick={() =>
                        onStart({ skill: combo.then }, { prev: session.id })
                      }
                      className="rounded-xl"
                    >
                      {t("selfStudy:result.comboNext", {
                        skill: t(`selfStudy:skills.${combo.then}`),
                      })}
                    </Button>
                    {completed && mistakes > 0 && (
                      <Button
                        variant="outline"
                        icon={RotateCcw}
                        disabled={isStarting}
                        onClick={() =>
                          onStart({ retryOfSessionId: session.id })
                        }
                        className="rounded-xl"
                      >
                        {t("selfStudy:result.retry", { count: mistakes })}
                      </Button>
                    )}
                  </>
                ) : prioritizeRetry ? (
                  <>
                    <Button
                      variant={mainVariant}
                      icon={RotateCcw}
                      isLoading={isStarting}
                      onClick={() => onStart({ retryOfSessionId: session.id })}
                      className="rounded-xl"
                    >
                      {t("selfStudy:result.retry", { count: mistakes })}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={isStarting}
                      onClick={() => onStart({ skill: session.skill })}
                      className="rounded-xl"
                    >
                      {t("selfStudy:player.another", { skill })}
                    </Button>
                  </>
                ) : (
                  <>
                    {shouldOfferRetake ? (
                      <>
                        <Button
                          icon={ArrowRight}
                          onClick={() => navigate("/student/proficiency")}
                          className="rounded-xl"
                        >
                          {t("selfStudy:result.retakeForHigher")}
                        </Button>
                        <Button
                          variant="outline"
                          isLoading={isStarting}
                          onClick={() => onStart({ skill: session.skill })}
                          className="rounded-xl"
                        >
                          {t("selfStudy:player.another", { skill })}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant={mainVariant}
                        isLoading={isStarting}
                        onClick={() => onStart({ skill: session.skill })}
                        className="rounded-xl"
                      >
                        {t("selfStudy:player.another", { skill })}
                      </Button>
                    )}
                    {completed && mistakes > 0 && (
                      <Button
                        variant="outline"
                        icon={RotateCcw}
                        disabled={isStarting}
                        onClick={() =>
                          onStart({ retryOfSessionId: session.id })
                        }
                        className="rounded-xl"
                      >
                        {t("selfStudy:result.retry", { count: mistakes })}
                      </Button>
                    )}
                  </>
                )}

                {!completed && (
                  <Button variant="ghost" onClick={onExit}>
                    {t("selfStudy:backToSelfStudy")}
                  </Button>
                )}
              </div>

              {(others.length > 0 || !inCombo) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5 text-xs text-ink-muted">
                  <span className="font-medium text-ink-subtle">
                    {t("selfStudy:result.moreOptionsLabel")}
                  </span>
                  {others.map((other) => (
                    <button
                      key={other}
                      type="button"
                      disabled={isStarting}
                      onClick={() => onStart({ skill: other })}
                      className="cursor-pointer font-semibold text-ink-muted transition-colors hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      {t("selfStudy:result.other", {
                        skill: t(`selfStudy:skills.${other}`),
                      })}
                    </button>
                  ))}
                  {!inCombo && (
                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() =>
                        onStart({ skill: "Grammar" }, { then: "Vocabulary" })
                      }
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold text-ink-muted transition-colors hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <Layers size={12} aria-hidden />
                      <span>{t("selfStudy:result.combo")}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 4. Clean Questions Review List (Zero Yellow AI Badge Spam) */}
        {completed && (
          <section
            aria-labelledby="self-study-questions"
            className="overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2">
                <h2
                  id="self-study-questions"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-subtle"
                >
                  {t("selfStudy:result.questionsTitle")}
                </h2>
                <span className="text-xs font-semibold tabular-nums text-ink-muted">
                  ({ordered.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {showFilterTabs && (
                  <div
                    role="tablist"
                    aria-label={t("selfStudy:result.questionsTitle")}
                    className="inline-flex flex-wrap rounded-lg border border-line bg-surface-muted/60 p-0.5"
                  >
                    {filterTabs.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={filter === tab.key}
                        onClick={() => {
                          setFilter(tab.key);
                          setExpanded(false);
                        }}
                        className={cn(
                          "cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          filter === tab.key
                            ? "bg-surface text-ink shadow-2xs"
                            : "text-ink-muted hover:text-ink",
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}

                {canCollapse && expanded && (
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t("selfStudy:historyShowFewer")}</span>
                    <ChevronUp size={14} aria-hidden />
                  </button>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5">
              {foldQuestions && questionsShown === false && (
                <p data-questions-folded className="text-sm text-ink-muted">
                  {t("selfStudy:plan.station.perfect")}
                </p>
              )}
              {foldQuestions && (
                <button
                  type="button"
                  data-questions-toggle
                  onClick={() => setQuestionsToggled(!questionsShown)}
                  className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-600 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {questionsShown
                    ? t("selfStudy:plan.station.hideQuestions")
                    : t("selfStudy:plan.station.showQuestions")}
                </button>
              )}

              {questionsShown && (
                <>
                  <ol className="divide-y divide-line">
                    {visibleQuestions.map(({ item, position }) => {
                      const status = !item.answer
                        ? "skipped"
                        : item.answer.isCorrect
                          ? "correct"
                          : "incorrect";
                      const statusLabel =
                        status === "skipped"
                          ? t("selfStudy:player.skipped")
                          : status === "correct"
                            ? t("selfStudy:player.correct")
                            : t("selfStudy:player.incorrect");

                      const metaNotes: string[] = [];
                      if (item.isReview)
                        metaNotes.push(t("selfStudy:player.reviewBadge"));
                      if (isOffLevel(item))
                        metaNotes.push(
                          t("selfStudy:player.easierBadge", {
                            level: item.level,
                          }),
                        );
                      if (item.source === "AiDraft")
                        metaNotes.push(t("selfStudy:result.aiBadge"));

                      const canInlineExpand = Boolean(
                        !session.passage && item.answer,
                      );
                      const isExplanationOpen = Boolean(
                        openExplanations[item.id],
                      );

                      return (
                        <li key={item.id} className="py-3 first:pt-1 last:pb-1">
                          <div className="flex items-start gap-3">
                            <span
                              title={statusLabel}
                              className={cn(
                                "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums",
                                status === "incorrect"
                                  ? "border-rose-500/30 bg-rose-500/12 text-rose-600"
                                  : status === "correct"
                                    ? "border-emerald-500/25 bg-emerald-500/12 text-emerald-700"
                                    : "border-line bg-surface-muted text-ink-muted",
                              )}
                            >
                              {item.position}
                              <span className="sr-only">{statusLabel}</span>
                            </span>

                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-sm font-medium leading-relaxed text-ink [overflow-wrap:anywhere]">
                                {item.prompt}
                              </p>

                              {item.answer && !item.answer.isCorrect && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                  <span className="inline-flex items-center gap-1 font-medium text-rose-600 [overflow-wrap:anywhere]">
                                    <XCircle
                                      size={13}
                                      className="shrink-0"
                                      aria-hidden
                                    />
                                    {t("selfStudy:result.yourAnswer", {
                                      answer: optionText(
                                        item,
                                        item.answer.selectedKeys,
                                      ),
                                    })}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 [overflow-wrap:anywhere]">
                                    <CheckCircle2
                                      size={13}
                                      className="shrink-0"
                                      aria-hidden
                                    />
                                    {t("selfStudy:result.rightAnswer", {
                                      answer: optionText(
                                        item,
                                        item.answer.correctKeys,
                                      ),
                                    })}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {metaNotes.length > 0 && (
                                <span className="hidden text-[11px] font-medium text-ink-subtle sm:inline">
                                  {metaNotes.join(" · ")}
                                </span>
                              )}

                              {canInlineExpand ? (
                                <button
                                  type="button"
                                  aria-expanded={isExplanationOpen}
                                  onClick={() => toggleExplanation(item.id)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <span>
                                    {isExplanationOpen
                                      ? t("selfStudy:result.hideExplanation")
                                      : t("selfStudy:result.showExplanation")}
                                  </span>
                                  {isExplanationOpen ? (
                                    <ChevronUp size={13} aria-hidden />
                                  ) : (
                                    <ChevronDown size={13} aria-hidden />
                                  )}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onReview(position)}
                                  className="inline-flex cursor-pointer items-center rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  {t("selfStudy:player.reviewQuestion")}
                                </button>
                              )}
                            </div>
                          </div>

                          {canInlineExpand &&
                            isExplanationOpen &&
                            item.answer && (
                              <div
                                className={cn(
                                  "mt-2.5 ml-10 space-y-1.5 rounded-xl border border-line border-l-2 bg-surface-muted/50 p-3 text-xs leading-relaxed text-ink-muted",
                                  item.answer.isCorrect
                                    ? "border-l-emerald-500"
                                    : "border-l-rose-500",
                                )}
                              >
                                <p className="text-ink">
                                  {item.answer.explanation.rationale ||
                                    t("selfStudy:player.noExplanation")}
                                </p>
                                {item.answer.explanation.commonMistakeNote && (
                                  <p>
                                    <span className="font-semibold text-ink">
                                      {t("selfStudy:player.commonMistake")}{" "}
                                    </span>
                                    {item.answer.explanation.commonMistakeNote}
                                  </p>
                                )}
                                {(item.label || metaNotes.length > 0) && (
                                  <p className="pt-0.5 text-[11px] font-medium text-ink-subtle">
                                    {[
                                      item.label
                                        ? t("selfStudy:player.knowledgePoint", {
                                          label: item.label,
                                        })
                                        : null,
                                      ...metaNotes,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                )}
                              </div>
                            )}
                        </li>
                      );
                    })}
                  </ol>

                  {canCollapse && !expanded && (
                    <button
                      type="button"
                      onClick={() => setExpanded(true)}
                      className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-muted/40 px-3 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>
                        {t("selfStudy:result.showAllQuestions", {
                          count: filtered.length,
                        })}
                      </span>
                      <ChevronDown size={14} aria-hidden />
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        )}
      </div>

      {/* RIGHT RAIL (4/12): Daily Plan Station + Compact Review Topics (zero duplicate cards) */}
      {hasRightRail && (
        <aside className="space-y-4 lg:sticky lg:top-4 lg:col-span-4">
          {station && (
            <PlanStation
              plan={station}
              mistakes={mistakes}
              isStarting={isStarting}
              onStartStep={(step) => {
                if (step.skill === "Speaking") {
                  navigate("/student/learning?category=roleplay");
                  return;
                }
                if (step.skill === "Listening") {
                  navigate("/student/learning?category=listening");
                  return;
                }
                onStart({
                  skill: step.skill,
                  detailLabel: step.detailTag,
                  reason: step.reason,
                });
              }}
              onShowMistakes={showMistakes}
              onBackToHub={() => navigate("/student/learning")}
            />
          )}

          {showLabelsCard && (
            <section
              aria-labelledby="self-study-labels"
              className="overflow-hidden rounded-2xl border border-line bg-surface"
            >
              <div className="border-b border-line px-4 py-3">
                <h2
                  id="self-study-labels"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-subtle"
                >
                  {weakLabels.length > 0 && sortedLabels.length > 3
                    ? t("selfStudy:result.labelsToReviewTitle")
                    : t("selfStudy:result.labelsTitle")}
                </h2>
              </div>

              <ul className="divide-y divide-line">
                {visibleLabels.map((label) => {
                  const hasMiss = label.correct < label.answered;
                  const ratio =
                    label.answered > 0 ? label.correct / label.answered : 1;
                  return (
                    <li
                      key={label.label}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2 font-medium text-ink">
                        <span
                          aria-hidden
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            ratio >= 0.8
                              ? "bg-emerald-500"
                              : ratio >= 0.5
                                ? "bg-amber-500"
                                : "bg-rose-500",
                          )}
                        />
                        <span className="truncate">
                          {label.label} · {label.correct}/{label.answered}
                        </span>
                      </span>
                      {hasMiss && (
                        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-rose-600">
                          -{label.answered - label.correct}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {sortedLabels.length > 3 &&
                weakLabels.length > 0 &&
                perfectLabels.length > 0 && (
                  <div className="border-t border-line bg-surface-muted/35 px-4 py-2">
                    <button
                      type="button"
                      onClick={() => setShowAllLabels((open) => !open)}
                      className="inline-flex w-full cursor-pointer items-center justify-between text-xs font-semibold text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>
                        {showAllLabels
                          ? t("selfStudy:historyShowFewer")
                          : t("selfStudy:result.labelsAllGoodMore", {
                            count: perfectLabels.length,
                          })}
                      </span>
                      {showAllLabels ? (
                        <ChevronUp size={13} aria-hidden />
                      ) : (
                        <ChevronDown size={13} aria-hidden />
                      )}
                    </button>
                  </div>
                )}
            </section>
          )}
        </aside>
      )}
    </div>
  );
}
