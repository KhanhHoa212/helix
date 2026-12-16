import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Info,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { ProgressRing } from "@/features/student/self-study/components/ProgressRing";
import { useLearningSnapshot } from "@/features/student/learning-snapshot/useLearningSnapshot";
import { useStartSelfStudy } from "@/features/student/self-study/hooks/useStartSelfStudy";
import type {
  SelfStudyRecommendation,
  SelfStudySkill,
} from "@/features/student/self-study/types";
import { AttemptStatusChip } from "@/features/student/placement/components/AttemptStatusChip";
import { PlacementRetakePanel } from "@/features/student/placement/components/PlacementRetakePanel";
import { placementRoutes } from "@/features/student/placement/paths";
import { useWaitParts } from "@/features/student/placement/useWaitParts";
import { useTranslation } from "@/shared/i18n";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { formatNumber } from "@/shared/i18n/formatting";
import { cn } from "@/shared/utils/cn";
import { CEFR_LEVELS, skillRows, splitSkills } from "../proficiencyModel";
import { LearningGoalsCard } from "../components/LearningGoalsCard";
import { ProficiencySummaryCard } from "../components/ProficiencySummaryCard";
import { SkillMatrixWorkspace } from "../components/SkillMatrixWorkspace";
import { useProficiencySummary } from "../useProficiencySummary";

const PAGE_SIZE = 10;
const INITIAL_VISIBLE_TESTS = 5;

function compactPages(page: number, totalPages: number): Array<number | "gap"> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (page <= 3) return [1, 2, 3, 4, "gap", totalPages];
  if (page >= totalPages - 2) {
    return [1, "gap", totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "gap", page - 1, page, page + 1, "gap", totalPages];
}

export default function ProficiencyProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const [inspectedSkill, setInspectedSkill] = useState<string>("");
  const student = user?.role === "Student";

  // Single shared snapshot with Learning Hub and Overview so all three screens agree.
  const snapshotQuery = useLearningSnapshot(student);
  const snapshot = snapshotQuery.data;

  useEffect(() => {
    if (!goalsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGoalsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goalsOpen]);

  const review = useProficiencySummary(student);
  const reviewSkills = review.view?.content?.skills ?? [];
  const reviewBasis = review.view?.skillBasis ?? [];

  const { start: startPractice, startingSkill } = useStartSelfStudy();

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
  // A first test starts from Learning Hub; retake appears once a test exists.
  const hasTest = Boolean(
    level || availability?.latestResultAttemptId || totalTests > 0,
  );
  const loading = snapshotQuery.isLoading;
  const failed =
    (snapshotQuery.isError && !snapshot) || (!!snapshot && !availability);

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
  // Plain ready retake sits cleanly in the top-right action bar; urgent/waiting/resume states expand inline below.
  const showHeaderRetake = Boolean(
    hasTest &&
      availability &&
      !retakeIsPrimary &&
      !isWaitingRetake &&
      availability.available,
  );
  const showBannerRetake = Boolean(
    hasTest && availability && !showHeaderRetake,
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

  const totalPages = historyQuery.data?.totalPages ?? 1;
  const startItem = (page - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(page * PAGE_SIZE, totalTests);

  return (
    <main
      className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pt-4 pb-16 sm:px-6 sm:pt-5"
      data-proficiency-page
    >
      {/* Clean 1-line Workspace Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Link
            to={placementRoutes.hub}
            className="group inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft
              size={14}
              strokeWidth={1.75}
              className="transition-transform duration-150 group-hover:-translate-x-0.5"
              aria-hidden
            />
            <span>{t("assessments:adaptive.backToHub")}</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[26px]">
            {t("assessments:adaptive.profile.title")}
          </h1>
        </div>

        {!loading && !failed && (
          <div className="flex flex-wrap items-center gap-2">
            {student && user && (
              <button
                type="button"
                data-goals-trigger
                aria-expanded={goalsOpen}
                onClick={() => setGoalsOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <SlidersHorizontal
                  size={13}
                  className="text-ink-muted"
                  aria-hidden
                />
                <span>{t("assessments:adaptive.profile.goalsChip")}</span>
              </button>
            )}
            {showHeaderRetake && availability && (
              <PlacementRetakePanel
                availability={availability}
                layout="inline"
                buttonOnly
                buttonVariant="outline"
              />
            )}
          </div>
        )}
      </header>

      {loading ? (
        <div role="status" className="space-y-5">
          <span className="sr-only">{t("assessments:adaptive.loading")}</span>
          <div
            aria-hidden
            className="h-44 animate-pulse rounded-2xl border border-line bg-surface-muted"
          />
          <div
            aria-hidden
            className="h-80 animate-pulse rounded-2xl border border-line bg-surface-muted"
          />
        </div>
      ) : failed ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-red-200 bg-red-50/70 p-6"
        >
          <p className="text-sm font-medium text-red-800">
            {t("assessments:adaptive.profile.loadError")}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void snapshotQuery.refetch();
            }}
          >
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      ) : (
        <>
          {/* TIER 1: Single Unified CEFR Level Card + Placement State + Concise AI Summary */}
          <section
            aria-labelledby="proficiency-current"
            className="overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <div className="space-y-4 p-5 sm:p-6">
              {level ? (
                <>
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    {/* Left: CEFR Ring + Level Name + Short Can-Do */}
                    <div className="flex min-w-0 items-center gap-4">
                      <ProgressRing
                        percent={levelPercent}
                        size={70}
                        strokeWidth={6}
                        trackClassName="stroke-brand-600/15"
                        fillClassName="stroke-brand-600"
                      >
                        <span className="text-base font-extrabold leading-none tracking-tight text-ink tabular-nums">
                          {level}
                        </span>
                        <span className="mt-0.5 text-[10px] font-semibold text-ink-muted tabular-nums">
                          {levelStep}/{CEFR_LEVELS.length}
                        </span>
                      </ProgressRing>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            id="proficiency-current"
                            className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle"
                          >
                            {t("assessments:adaptive.profile.currentLevel")}
                          </p>
                          {nextCefrLevel && (
                            <span className="inline-flex items-center rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                              {t(
                                "assessments:adaptive.profile.nextTargetShort",
                                { level: nextCefrLevel },
                              )}
                            </span>
                          )}
                          {(totalTests > 0 || evidence) && (
                            <button
                              type="button"
                              aria-expanded={trustOpen}
                              onClick={() => setTrustOpen((prev) => !prev)}
                              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <Info
                                size={12}
                                className="shrink-0 text-ink-subtle"
                                aria-hidden
                              />
                              <span className="tabular-nums">
                                {totalTests > 0
                                  ? t(
                                      "assessments:adaptive.profile.trustChip",
                                      { count: totalTests },
                                    )
                                  : t(
                                      "assessments:adaptive.profile.measuredSkillsCount",
                                      {
                                        measured: assessedCount,
                                        total: allSkillRows.length,
                                      },
                                    )}
                              </span>
                              <ChevronDown
                                size={12}
                                className={cn(
                                  "text-ink-subtle transition-transform duration-150",
                                  trustOpen && "rotate-180",
                                )}
                                aria-hidden
                              />
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <p
                            data-current-level={level}
                            className="text-2xl font-extrabold leading-tight tracking-tight text-ink sm:text-[26px]"
                          >
                            {t("assessments:adaptive.levelLabel", { level })}
                          </p>
                          <span className="text-sm font-medium text-ink-muted">
                            ·{" "}
                            {t(
                              `assessments:adaptive.profile.levelTitle.${level}`,
                              { defaultValue: level },
                            )}
                          </span>
                        </div>

                        <p className="max-w-xl text-sm leading-relaxed text-ink-muted">
                          {t(`assessments:adaptive.profile.canDo.${level}`, {
                            defaultValue: "",
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Right: Modern Continuous 7-Step CEFR Capsule Gauge (single liquid fill + sheen + next-step flow + hover tooltips) */}
                    <div
                      aria-hidden
                      className="relative w-full pt-1 lg:max-w-[540px] lg:flex-1"
                    >
                      {/* Continuous recessed capsule track spanning center-to-center (PreA1 → C2) */}
                      <div className="pointer-events-none absolute left-[7.1428%] right-[7.1428%] top-[18px] z-0 -translate-y-1/2">
                        <div className="proficiency-track-bed relative w-full">
                          {levelStep > 1 && (
                            <div
                              className="proficiency-track-fill absolute inset-y-0 left-0"
                              style={{
                                width: `${((levelStep - 1) / (CEFR_LEVELS.length - 1)) * 100}%`,
                              }}
                            />
                          )}
                          {levelStep < CEFR_LEVELS.length && (
                            <div
                              className="proficiency-next-beam absolute inset-y-0"
                              style={{
                                left: `${((levelStep - 1) / (CEFR_LEVELS.length - 1)) * 100}%`,
                                width: `${(1 / (CEFR_LEVELS.length - 1)) * 100}%`,
                              }}
                            />
                          )}
                        </div>
                      </div>

                      {/* 7 Milestone Nodes + Interactive Micro-Tooltips + Aligned Labels */}
                      <div className="relative z-10 grid w-full grid-cols-7">
                        {CEFR_LEVELS.map((cefr, idx) => {
                          const isCurrent = idx + 1 === levelStep;
                          const isPast = idx + 1 < levelStep;
                          const isNext = idx + 1 === levelStep + 1;
                          const cefrTitle = t(
                            `assessments:adaptive.profile.levelTitle.${cefr}`,
                            { defaultValue: cefr },
                          );
                          return (
                            <div
                              key={cefr}
                              className="group relative flex flex-col items-center gap-2.5"
                            >
                              <span className="pointer-events-none absolute -top-7 left-1/2 z-20 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-ink opacity-0 shadow-sm transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                                {cefrTitle}
                              </span>

                              <div className="relative flex h-7 w-full items-center justify-center">
                                {isCurrent ? (
                                  <span className="proficiency-current-orb relative z-10 grid size-6 place-items-center rounded-full transition-transform duration-200 group-hover:scale-110">
                                    <span
                                      aria-hidden
                                      className="proficiency-beacon-ring pointer-events-none absolute inset-0 rounded-full bg-brand-500/40"
                                    />
                                    <span className="proficiency-orb-core relative size-2 rounded-full" />
                                  </span>
                                ) : isPast ? (
                                  <span className="proficiency-past-dot relative z-10 size-2.5 rounded-full transition-transform duration-200 group-hover:scale-125" />
                                ) : isNext ? (
                                  <span className="relative z-10 grid size-[18px] place-items-center rounded-full border-2 border-brand-500 bg-surface shadow-sm transition-transform duration-200 group-hover:scale-110">
                                    <span className="proficiency-target-dot size-1.5 rounded-full bg-brand-600" />
                                  </span>
                                ) : (
                                  <span className="relative z-10 size-2 rounded-full border border-line bg-surface transition-transform duration-200 group-hover:scale-125 group-hover:border-ink-subtle" />
                                )}
                              </div>

                              <span
                                className={cn(
                                  "text-[11px] leading-none tabular-nums transition-colors",
                                  isCurrent
                                    ? "rounded-full bg-brand-600 px-2.5 py-1 font-bold text-white shadow-sm"
                                    : isNext
                                      ? "py-1 font-semibold text-brand-700"
                                      : isPast
                                        ? "py-1 font-medium text-ink"
                                        : "py-1 font-medium text-ink-subtle group-hover:text-ink-muted",
                                )}
                              >
                                {cefr}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {trustOpen && (
                    <div className="space-y-1 rounded-xl border border-line bg-surface-muted/55 p-3 text-xs leading-5 text-ink-muted">
                      {evidence && (
                        <p className="font-semibold text-ink tabular-nums">
                          {t("assessments:adaptive.profile.measuredOn", {
                            date: formatDateTime(evidence.completedAt),
                          })}{" "}
                          ·{" "}
                          {t(
                            "assessments:adaptive.profile.measuredSkillsCount",
                            {
                              measured: assessedCount,
                              total: allSkillRows.length,
                            },
                          )}
                        </p>
                      )}
                      <p>{t("assessments:adaptive.profile.overallHelp")}</p>
                    </div>
                  )}

                  {holding && (
                    <div
                      role="note"
                      data-level-holding
                      className="flex items-start gap-2 rounded-xl border-l-[3px] border-l-amber-500 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                    >
                      <Clock
                        size={14}
                        strokeWidth={1.75}
                        className="mt-0.5 shrink-0 text-amber-600"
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
                </>
              ) : (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-4">
                    <div className="hidden shrink-0 sm:block">
                      <DolphinMascot size={56} mood="happy" swim />
                    </div>
                    <div className="space-y-1">
                      <p
                        id="proficiency-current"
                        className="text-xs font-semibold uppercase tracking-wider text-ink-subtle"
                      >
                        {t("assessments:adaptive.profile.currentLevel")}
                      </p>
                      <p
                        data-current-level="none"
                        className="text-2xl font-extrabold leading-tight tracking-tight text-ink"
                      >
                        {t("assessments:adaptive.profile.notMeasured")}
                      </p>
                      <p className="max-w-lg text-sm leading-relaxed text-ink-muted">
                        {t("assessments:adaptive.profile.notMeasuredHelp")}
                      </p>
                    </div>
                  </div>

                  {!availability?.resumeAttemptId && (
                    <Button
                      variant="primary"
                      icon={Compass}
                      onClick={() => navigate(placementRoutes.hub)}
                      className="w-full justify-center whitespace-nowrap sm:w-auto sm:shrink-0"
                    >
                      {t("assessments:adaptive.profile.goToHub")}
                    </Button>
                  )}
                </div>
              )}

              {/* Placement status strip: shown inline when resuming, waiting cooldown, ceiling reached, or placement stale */}
              {showBannerRetake && availability && (
                <div className="rounded-xl border border-line bg-surface-muted/40 p-3.5 sm:px-4">
                  <PlacementRetakePanel
                    availability={availability}
                    layout="inline"
                    buttonVariant={retakeIsPrimary ? "primary" : "outline"}
                    readyTitle={
                      ceilingRetake
                        ? t("assessments:adaptive.profile.ceilingRetakeTitle")
                        : undefined
                    }
                    readyBody={
                      ceilingRetake
                        ? t("assessments:adaptive.profile.ceilingRetakeBody", {
                            skill: ceilingSkillLabel,
                          })
                        : undefined
                    }
                    buttonLabel={
                      ceilingRetake
                        ? t("assessments:adaptive.profile.ceilingRetakeCta")
                        : undefined
                    }
                  />
                </div>
              )}
            </div>

            {/* Integrated Concise AI Summary Strip */}
            {student && <ProficiencySummaryCard state={review} embedded />}
          </section>

          {/* Slide-over Drawer for Learning Goals & Focus Skills */}
          {student && user && goalsOpen && (
            <div className="fixed inset-0 z-[75] flex justify-end">
              <div
                aria-hidden
                onClick={() => setGoalsOpen(false)}
                className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px]"
              />
              <aside
                aria-label={t("assessments:adaptive.profile.goals.title")}
                className="relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-line bg-surface p-6 shadow-2xl"
              >
                <div className="mb-3 flex justify-end">
                  <button
                    type="button"
                    aria-label={t(
                      "assessments:adaptive.profile.goalsDrawerClose",
                    )}
                    onClick={() => setGoalsOpen(false)}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

          {/* TIER 2: 6-Skill Horizontal CEFR Bar Comparison + Focused Detail */}
          <SkillMatrixWorkspace
            measuredRows={measuredRows}
            otherRows={otherRows}
            reviewSkills={reviewSkills}
            reviewBasis={reviewBasis}
            writing={review.writing && review.view?.status !== "Unavailable"}
            selfStudySkills={overview?.skills}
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

      {/* TIER 3: Collapsible 1-line Test History with Sleek Mini Pagination */}
      <section
        aria-labelledby="proficiency-history"
        className="overflow-hidden rounded-2xl border border-line bg-surface"
      >
        {historyItems.length > 0 ? (
          <button
            type="button"
            data-history-toggle
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2
                id="proficiency-history"
                className="text-sm font-semibold tracking-tight text-ink sm:text-[15px]"
              >
                {t("assessments:adaptive.profile.historyTitle")}
              </h2>
              {totalTests > 0 && (
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted tabular-nums">
                  {totalTests}
                </span>
              )}
              {!historyOpen && historyItems[0] && (
                <span className="inline-flex items-center gap-2 text-xs text-ink-muted tabular-nums">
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

            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700">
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
              className="text-sm font-semibold tracking-tight text-ink sm:text-[15px]"
            >
              {t("assessments:adaptive.profile.historyTitle")}
            </h2>
          </div>
        )}

        {historyQuery.isLoading ? (
          <p
            role="status"
            className="border-t border-line px-6 py-6 text-center text-sm text-ink-muted"
          >
            {t("assessments:adaptive.loading")}
          </p>
        ) : historyQuery.isError && !historyQuery.data ? (
          <div
            role="alert"
            className="space-y-2 border-t border-line px-6 py-5"
          >
            <p className="text-sm text-red-700">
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
          <p className="border-t border-line px-6 py-5 text-center text-xs text-ink-muted sm:text-sm">
            {t("assessments:adaptive.profile.historyEmpty")}
          </p>
        ) : historyOpen ? (
          <>
            <div className="hidden items-center gap-4 border-y border-line bg-surface-muted/50 px-6 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle sm:grid sm:grid-cols-[minmax(155px,1fr)_minmax(120px,0.8fr)_minmax(215px,1.2fr)_auto]">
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

            <ul className="divide-y divide-line" data-test-history>
              {visibleHistoryItems.map((row) => {
                const scorePct =
                  row.totalScore !== null && row.maxScore && row.maxScore > 0
                    ? Math.round((row.totalScore / row.maxScore) * 100)
                    : null;
                const barTone =
                  scorePct === null
                    ? "bg-line"
                    : scorePct >= 75
                      ? "bg-emerald-500"
                      : scorePct >= 40
                        ? "bg-brand-600"
                        : "bg-amber-500";

                return (
                  <li
                    key={row.attemptId}
                    className="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-5 py-3 transition-colors hover:bg-surface-muted/40 sm:grid-cols-[minmax(155px,1fr)_minmax(120px,0.8fr)_minmax(215px,1.2fr)_auto] sm:px-6"
                  >
                    <div className="min-w-0">
                      <span className="text-[13px] font-medium text-ink tabular-nums">
                        {formatDateTime(row.testedAt)}
                      </span>
                    </div>

                    <div className="flex items-center">
                      <AttemptStatusChip row={row} />
                    </div>

                    <div className="flex items-center gap-2.5 text-xs text-ink-muted tabular-nums">
                      {row.totalScore !== null && row.maxScore !== null ? (
                        <>
                          {scorePct !== null && (
                            <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-surface-muted">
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
                          <span className="w-[78px] shrink-0 whitespace-nowrap text-right font-medium text-ink">
                            {t("assessments:adaptive.historyScore", {
                              earned: row.totalScore,
                              max: row.maxScore,
                            })}
                          </span>
                          {scorePct !== null && (
                            <span className="w-9 shrink-0 text-right font-semibold text-ink-subtle">
                              {scorePct}%
                            </span>
                          )}
                        </>
                      ) : row.answeredItems !== null ? (
                        <span className="text-ink-muted">
                          {t("assessments:adaptive.historyAnswered", {
                            count: row.answeredItems,
                          })}
                        </span>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`${t("assessments:adaptive.viewResult")} ${formatDate(row.testedAt)}`}
                        onClick={() =>
                          navigate(
                            `/student/placement/adaptive/${row.attemptId}`,
                          )
                        }
                        className="group inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

            {/* Sleek single-line footer combining "Show more" + compact h-7 pagination */}
            {(historyItems.length > INITIAL_VISIBLE_TESTS ||
              totalPages > 1) && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-muted/30 px-5 py-2.5 sm:px-6">
                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                  {totalPages > 1 && (
                    <span className="tabular-nums">
                      {t("common:pagination.showing", {
                        start: formatNumber(startItem),
                        end: formatNumber(endItem),
                        total: formatNumber(totalTests),
                      })}
                    </span>
                  )}
                  {historyItems.length > INITIAL_VISIBLE_TESTS && (
                    <button
                      type="button"
                      onClick={() => setHistoryExpanded((prev) => !prev)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>
                        {historyExpanded
                          ? t("assessments:adaptive.profile.historyShowLess")
                          : t("assessments:adaptive.profile.historyShowMore", {
                              count: hiddenHistoryCount,
                            })}
                      </span>
                      <ChevronDown
                        size={12}
                        strokeWidth={2}
                        className={cn(
                          "transition-transform duration-150",
                          historyExpanded && "rotate-180",
                        )}
                        aria-hidden
                      />
                    </button>
                  )}
                </div>

                {totalPages > 1 && (
                  <nav
                    aria-label={t("common:pagination.label")}
                    className="flex items-center gap-1"
                  >
                    <button
                      type="button"
                      disabled={page <= 1}
                      aria-label={t("common:pagination.previousPage")}
                      onClick={() => handlePageChange(page - 1)}
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronLeft size={14} aria-hidden />
                    </button>
                    {compactPages(page, totalPages).map((entry, idx) =>
                      entry === "gap" ? (
                        <span
                          key={`gap-${idx}`}
                          aria-hidden
                          className="px-1 text-xs text-ink-subtle"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          aria-current={entry === page ? "page" : undefined}
                          aria-label={t("common:pagination.goTo", {
                            page: entry,
                          })}
                          onClick={() => handlePageChange(entry)}
                          className={cn(
                            "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            entry === page
                              ? "bg-brand-600 text-white"
                              : "border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink",
                          )}
                        >
                          {entry}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      aria-label={t("common:pagination.nextPage")}
                      onClick={() => handlePageChange(page + 1)}
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronRight size={14} aria-hidden />
                    </button>
                  </nav>
                )}
              </div>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}
