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
  Layers,
  RotateCcw,
  Trophy,
  XCircle,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { selfStudyApi } from "../api/selfStudyApi";
import { useDailyPlan } from "../hooks/useDailyPlan";
import type { ComboStep } from "../pages/SelfStudyPage";
import { isOffLevel } from "../types";
import type {
  SelfStudyItem,
  SelfStudySession,
  SelfStudySkill,
  StartSelfStudyInput,
} from "../types";
import { CompanionRail } from "./CompanionRail";
import { PlanStation, vietnamDay } from "./PlanStation";
import { PRACTICE_CARD, SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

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

function getHeroTheme(completed: boolean, share: number) {
  if (!completed) {
    return {
      card: "border-[var(--blue-100)] bg-white",
      iconBox: "bg-slate-100 text-slate-600",
      ringStroke: "stroke-slate-400",
      ringTrack: "stroke-slate-200/80",
      ringText: "text-slate-700",
      Icon: BookOpen,
    };
  }
  if (share >= 0.8) {
    return {
      card: "border-emerald-200/90 bg-gradient-to-b from-emerald-50/55 via-white to-white",
      iconBox: "bg-emerald-600 text-white shadow-md shadow-emerald-600/20",
      ringStroke: "stroke-emerald-600",
      ringTrack: "stroke-emerald-100",
      ringText: "text-emerald-700",
      Icon: Trophy,
    };
  }
  if (share >= 0.5) {
    return {
      card: "border-sky-200/90 bg-gradient-to-b from-sky-50/55 via-white to-white",
      iconBox: "bg-brand-600 text-white shadow-md shadow-brand-600/20",
      ringStroke: "stroke-brand-600",
      ringTrack: "stroke-sky-100",
      ringText: "text-brand-800",
      Icon: Award,
    };
  }
  return {
    card: "border-amber-200/90 bg-gradient-to-b from-amber-50/55 via-white to-white",
    iconBox: "bg-amber-500 text-white shadow-md shadow-amber-500/20",
    ringStroke: "stroke-amber-500",
    ringTrack: "stroke-amber-100",
    ringText: "text-amber-700",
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
          strokeWidth="6"
          className={trackClass}
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn("transition-all duration-500", strokeClass)}
        />
      </svg>
      <span
        className={cn(
          "absolute text-sm font-extrabold tabular-nums",
          textClass,
        )}
      >
        {clamped}%
      </span>
    </div>
  );
}

function getTopicChipTone(correct: number, answered: number) {
  const ratio = answered > 0 ? correct / answered : 0;
  if (ratio >= 0.8) return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (ratio >= 0.5) return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-rose-200 bg-rose-50 text-rose-800";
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
  const hero = getHeroTheme(completed, share);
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
  const others: SelfStudySkill[] = Array.from(
    new Set([
      ...(plannedNextPractice ? [plannedNextPractice.skill] : []),
      ...OTHER_SKILLS[session.skill],
    ]),
  ).filter((other) => other !== combo.then);
  const practisedPastLevel =
    completed &&
    !combo.then &&
    (Boolean(outcome?.level?.readyForPlacementRetake) ||
      overviewQuery.data?.items[0]?.reason === "PracticeCeilingReached");
  const retakeAvailableAt = overviewQuery.data?.retakeAvailableAt ?? null;
  const shouldOfferRetake = practisedPastLevel && !retakeAvailableAt;
  // Ready for a higher level, but the wait after the last placement test has not passed: say when, instead of saying nothing.
  const retakeWaitsUntil = practisedPastLevel ? retakeAvailableAt : null;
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
  // The station's button is the main one; the others give way to it.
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

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="min-w-0 space-y-5 lg:col-span-8">
        <section
          className={cn(
            "space-y-5 rounded-[24px] border p-5 shadow-[0_1px_3px_rgb(8,46,79,0.04),0_12px_28px_rgb(8,46,79,0.06)] sm:p-6",
            hero.card,
          )}
        >
          <header className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/90 px-2.5 py-0.5 text-xs font-bold text-brand-900">
                <SkillIcon size={13} className="text-brand-600" aria-hidden />
                {skill} ·{" "}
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

            <div className="flex items-center gap-4">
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
                  <HeroIcon size={24} aria-hidden />
                </span>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="text-xl font-extrabold tracking-tight text-[var(--blue-950)] sm:text-2xl">
                  {completed
                    ? t("selfStudy:player.resultScore", {
                        correct: session.correctCount,
                        answered: session.answeredCount,
                      })
                    : t("selfStudy:player.closedTitle")}
                </h1>
                <p
                  data-result-counted={outcome?.counted ? "yes" : "no"}
                  className="text-sm leading-relaxed text-ink-muted"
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
            </div>
          </header>

          {combo.prev && previous.data && (
            <section
              aria-label={t("selfStudy:result.comboSummary")}
              className="grid grid-cols-2 gap-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 text-center"
            >
              {[previous.data, session].map((part) => (
                <div key={part.id}>
                  <p className="text-xs font-bold uppercase tracking-wider text-sky-900">
                    {t(`selfStudy:skills.${part.skill}`)}
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900">
                    {part.correctCount} / {part.answeredCount}
                  </p>
                </div>
              ))}
            </section>
          )}

          <div
            aria-labelledby="self-study-next"
            className="space-y-2.5 border-t border-slate-100/90 pt-4"
          >
            <h2
              id="self-study-next"
              className="text-xs font-bold uppercase tracking-wider text-slate-500"
            >
              {t("selfStudy:result.nextTitle")}
            </h2>
            {retakeWaitsUntil && (
              <p
                data-result-retake-wait="yes"
                className="text-sm leading-relaxed text-ink-muted"
              >
                {t("selfStudy:result.retakeWaiting", {
                  date: formatDateTime(retakeWaitsUntil),
                })}
              </p>
            )}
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
            <div className="flex flex-wrap gap-2.5">
              {combo.then ? (
                <Button
                  icon={ArrowRight}
                  isLoading={isStarting}
                  onClick={() =>
                    onStart({ skill: combo.then }, { prev: session.id })
                  }
                >
                  {t("selfStudy:result.comboNext", {
                    skill: t(`selfStudy:skills.${combo.then}`),
                  })}
                </Button>
              ) : prioritizeRetry ? (
                <>
                  <Button
                    variant={mainVariant}
                    icon={RotateCcw}
                    isLoading={isStarting}
                    onClick={() => onStart({ retryOfSessionId: session.id })}
                  >
                    {t("selfStudy:result.retry", { count: mistakes })}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={isStarting}
                    onClick={() => onStart({ skill: session.skill })}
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
                      >
                        {t("selfStudy:result.retakeForHigher")}
                      </Button>
                      <Button
                        variant="outline"
                        isLoading={isStarting}
                        onClick={() => onStart({ skill: session.skill })}
                      >
                        {t("selfStudy:player.another", { skill })}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant={mainVariant}
                      isLoading={isStarting}
                      onClick={() => onStart({ skill: session.skill })}
                    >
                      {t("selfStudy:player.another", { skill })}
                    </Button>
                  )}
                  {completed && mistakes > 0 && (
                    <Button
                      variant="outline"
                      icon={RotateCcw}
                      disabled={isStarting}
                      onClick={() => onStart({ retryOfSessionId: session.id })}
                    >
                      {t("selfStudy:result.retry", { count: mistakes })}
                    </Button>
                  )}
                </>
              )}
              {combo.then && completed && mistakes > 0 && (
                <Button
                  variant="outline"
                  icon={RotateCcw}
                  disabled={isStarting}
                  onClick={() => onStart({ retryOfSessionId: session.id })}
                >
                  {t("selfStudy:result.retry", { count: mistakes })}
                </Button>
              )}
              {others.map((other) => (
                <Button
                  key={other}
                  variant="outline"
                  disabled={isStarting}
                  onClick={() => onStart({ skill: other })}
                >
                  {t("selfStudy:result.other", {
                    skill: t(`selfStudy:skills.${other}`),
                  })}
                </Button>
              ))}
              {!inCombo && (
                <Button
                  variant="outline"
                  icon={Layers}
                  disabled={isStarting}
                  onClick={() =>
                    onStart({ skill: "Grammar" }, { then: "Vocabulary" })
                  }
                >
                  {t("selfStudy:result.combo")}
                </Button>
              )}
              {!completed && (
                <Button variant="ghost" onClick={onExit}>
                  {t("selfStudy:backToSelfStudy")}
                </Button>
              )}
            </div>
          </div>

          {completed && sortedLabels.length > 0 && (
            <section
              aria-labelledby="self-study-labels"
              className="space-y-2.5 border-t border-slate-100/90 pt-4"
            >
              <h2
                id="self-study-labels"
                className="text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                {t("selfStudy:result.labelsTitle")}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {sortedLabels.map((label) => (
                  <li
                    key={label.label}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-semibold tabular-nums",
                      getTopicChipTone(label.correct, label.answered),
                    )}
                  >
                    {label.label} · {label.correct}/{label.answered}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>

        {completed && (
          <section
            aria-labelledby="self-study-questions"
            className={cn(PRACTICE_CARD, "space-y-3.5 p-5 sm:p-6")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <h2
                  id="self-study-questions"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  {t("selfStudy:result.questionsTitle")}
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-ink-muted">
                  {ordered.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {showFilterTabs && (
                  <div
                    role="tablist"
                    aria-label={t("selfStudy:result.questionsTitle")}
                    className="inline-flex flex-wrap rounded-xl border border-slate-200/80 bg-slate-50 p-0.5"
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
                          "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          filter === tab.key
                            ? "bg-white text-[var(--blue-950)] shadow-2xs"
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
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t("selfStudy:historyShowFewer")}</span>
                    <ChevronUp size={14} aria-hidden />
                  </button>
                )}
              </div>
            </div>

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
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {questionsShown
                  ? t("selfStudy:plan.station.hideQuestions")
                  : t("selfStudy:plan.station.showQuestions")}
              </button>
            )}
            {questionsShown && (
              <>
                <ol className="divide-y divide-slate-100">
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
                    const hasMeta =
                      item.isReview ||
                      isOffLevel(item) ||
                      item.source === "AiDraft";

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
                              "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold tabular-nums ring-1",
                              status === "incorrect"
                                ? "bg-rose-600 text-white ring-rose-600"
                                : status === "correct"
                                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                                  : "bg-slate-100 text-slate-600 ring-slate-200",
                            )}
                          >
                            {item.position}
                            <span className="sr-only">{statusLabel}</span>
                          </span>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-sm font-medium leading-relaxed text-slate-800 [overflow-wrap:anywhere]">
                              {item.prompt}
                            </p>

                            {item.answer && !item.answer.isCorrect && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                <span className="inline-flex items-center gap-1 font-medium text-rose-700 [overflow-wrap:anywhere]">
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

                            {hasMeta && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {item.isReview && (
                                  <span className="rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                                    {t("selfStudy:player.reviewBadge")}
                                  </span>
                                )}
                                {isOffLevel(item) && (
                                  <span className="rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                                    {t("selfStudy:player.easierBadge", {
                                      level: item.level,
                                    })}
                                  </span>
                                )}
                                {item.source === "AiDraft" && (
                                  <span className="rounded-md border border-amber-200/70 bg-amber-50/70 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                    {t("selfStudy:result.aiBadge")}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {canInlineExpand ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-expanded={isExplanationOpen}
                              onClick={() => toggleExplanation(item.id)}
                              className="shrink-0"
                            >
                              {isExplanationOpen
                                ? t("selfStudy:result.hideExplanation")
                                : t("selfStudy:result.showExplanation")}
                              {isExplanationOpen ? (
                                <ChevronUp size={14} aria-hidden />
                              ) : (
                                <ChevronDown size={14} aria-hidden />
                              )}
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onReview(position)}
                              className="shrink-0"
                            >
                              {t("selfStudy:player.reviewQuestion")}
                            </Button>
                          )}
                        </div>

                        {canInlineExpand &&
                          isExplanationOpen &&
                          item.answer && (
                            <div
                              className={cn(
                                "mt-2.5 ml-10 space-y-1.5 rounded-xl border p-3 text-xs leading-relaxed",
                                item.answer.isCorrect
                                  ? "border-emerald-200/80 bg-emerald-50/60 text-slate-700"
                                  : "border-rose-200/80 bg-rose-50/60 text-slate-700",
                              )}
                            >
                              <p>
                                {item.answer.explanation.rationale ||
                                  t("selfStudy:player.noExplanation")}
                              </p>
                              {item.answer.explanation.commonMistakeNote && (
                                <p>
                                  <span className="font-bold text-slate-800">
                                    {t("selfStudy:player.commonMistake")}{" "}
                                  </span>
                                  {item.answer.explanation.commonMistakeNote}
                                </p>
                              )}
                              {item.label && (
                                <div className="pt-0.5">
                                  <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                    {t("selfStudy:player.knowledgePoint", {
                                      label: item.label,
                                    })}
                                  </span>
                                </div>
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
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs font-bold text-brand-700 transition-colors hover:border-brand-200 hover:bg-brand-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          </section>
        )}
      </div>

      <CompanionRail
        className="space-y-4 lg:sticky lg:top-4 lg:col-span-4"
        mood={share >= 0.8 ? "excited" : share >= 0.5 ? "happy" : "worried"}
        message={t(
          session.answeredCount > 0 && share >= 1
            ? "selfStudy:result.phinPerfect"
            : share >= 0.8
              ? "selfStudy:result.phinGreat"
              : share >= 0.5
                ? "selfStudy:result.phinGood"
                : "selfStudy:result.phinKeep",
        )}
        resultSummary={
          completed
            ? {
                accuracyPercent,
                scoredCount: retrying ? null : (outcome?.scoredCount ?? 0),
                mistakesCount: mistakes,
                levelProgress: !retrying ? outcome?.level : null,
              }
            : undefined
        }
        tip={t(`selfStudy:tips.${session.skill}`)}
      />
    </div>
  );
}
