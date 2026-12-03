import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { selfStudyApi } from "@/features/student/self-study/api/selfStudyApi";
import { sessionKey } from "@/features/student/self-study/components/SelfStudyPlayer";
import { readSessionSize } from "@/features/student/self-study/sessionSize";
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
import { cn } from "@/shared/utils/cn";
import { skillRows, splitSkills } from "../proficiencyModel";
import { SkillLevelTrack } from "../components/SkillLevelTrack";
import { LearningGoalsCard } from "../components/LearningGoalsCard";
import { ProficiencySummaryCard } from "../components/ProficiencySummaryCard";
import { SkillMatrixWorkspace } from "../components/SkillMatrixWorkspace";
import { useProficiencySummary } from "../useProficiencySummary";

const PAGE_SIZE = 10;
const INITIAL_VISIBLE_TESTS = 5;

/** Crisp Light Modern elevation tokens — Hero shares the luminous Suggested Next Step gradient. */
const HERO_SURFACE =
  "rounded-2xl border border-sky-200/60 bg-gradient-to-br from-white via-sky-50/35 to-amber-50/25 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_12px_32px_-12px_rgb(8,46,79,0.08)]";
const QUIET_SURFACE =
  "rounded-2xl border border-slate-900/[0.07] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.03)]";

export default function ProficiencyProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [startingSkill, setStartingSkill] = useState<SelfStudySkill | null>(
    null,
  );
  const student = user?.role === "Student";

  // The AI review: its overview card, and each skill's assessment inside the Master–Detail workspace.
  const review = useProficiencySummary(student);
  const reviewSkills = review.view?.content?.skills ?? [];
  const reviewBasis = review.view?.skillBasis ?? [];

  const selfStudyQuery = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    enabled: student,
    staleTime: 30000,
    retry: false,
  });

  const startPractice = useMutation({
    mutationFn: ({
      skill,
      detailLabel,
      reason,
    }: {
      skill: SelfStudySkill;
      detailLabel?: string | null;
      reason?: string | null;
    }) => {
      setStartingSkill(skill);
      return selfStudyApi.start({
        skill,
        detailLabel: detailLabel ?? null,
        reason: reason ?? null,
        questionCount: readSessionSize(),
      });
    },
    onSuccess: (session) => {
      queryClient.setQueryData(sessionKey(session.id), session);
      void queryClient.invalidateQueries({
        queryKey: ["self-study", "overview"],
      });
      navigate(`/student/self-study?session=${session.id}`);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
    onSettled: () => setStartingSkill(null),
  });

  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    enabled: student,
    staleTime: 30000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });
  const availabilityQuery = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: student,
    staleTime: 30000,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });
  const historyQuery = useQuery({
    queryKey: ["placement-history", user?.id, page],
    queryFn: () => adaptivePlacementApi.history(user!.id, undefined, page),
    enabled: student,
    staleTime: 60000,
    placeholderData: (previous) => previous,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });

  const context = contextQuery.data;
  const availability = availabilityQuery.data;
  const evidence = context?.placementEvidence ?? null;
  const level =
    availability?.currentLevel ??
    context?.placementLevel ??
    evidence?.estimatedCefr ??
    null;
  const holding =
    availability?.levelHolding ?? context?.placementLevelHolding ?? false;
  const totalTests = historyQuery.data?.totalCount ?? 0;
  // A first test is started from the Learning Hub; "retake" only makes sense once a test exists.
  const hasTest = Boolean(
    level || availability?.latestResultAttemptId || totalTests > 0,
  );
  const loading = contextQuery.isLoading || availabilityQuery.isLoading;
  const failed =
    (contextQuery.isError && !context) ||
    (availabilityQuery.isError && !availability);

  // The skills the test covers: the running policy's, else those of the last result, else the placement skills.
  const covered =
    availability?.policy?.skills ??
    evidence?.skills.map((skill) => skill.skillCode) ??
    null;
  const split = splitSkills(covered, context?.skillLevels);
  const measuredRows = skillRows(context?.skillLevels, split.measured);
  const otherRows = skillRows(context?.skillLevels, split.other);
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

  const overview = selfStudyQuery.data;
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

  return (
    <main
      className="mx-auto max-w-6xl space-y-7 sm:space-y-8 px-4 sm:px-6 pt-4 sm:pt-6 pb-16"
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
              void contextQuery.refetch();
              void availabilityQuery.refetch();
            }}
          >
            {t("assessments:adaptive.retry")}
          </Button>
        </div>
      ) : (
        <>
          {/* TIER 1: Hero Level & Learning Goals side-by-side (natural heights, crisp elevation) */}
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <section
              aria-labelledby="proficiency-current"
              className={cn(
                student && user ? "lg:col-span-8" : "lg:col-span-12",
                HERO_SURFACE,
                "p-6 sm:p-7 space-y-6",
              )}
            >
              <div className="space-y-5">
                {/* Level Headline & Meta */}
                <div className="space-y-2.5">
                  <p
                    id="proficiency-current"
                    className="text-xs font-semibold text-brand-700"
                  >
                    {t("assessments:adaptive.profile.currentLevel")}
                  </p>

                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p
                      data-current-level={level ?? "none"}
                      className="text-[32px] sm:text-[38px] font-bold tracking-[-0.03em] leading-none text-slate-950"
                    >
                      {level
                        ? t("assessments:adaptive.levelLabel", { level })
                        : t("assessments:adaptive.profile.notMeasured")}
                    </p>
                    {level && (
                      <span className="text-sm font-medium text-slate-500">
                        ·{" "}
                        {t(`assessments:adaptive.profile.levelTitle.${level}`, {
                          defaultValue: level,
                        })}
                      </span>
                    )}
                  </div>

                  {level && (
                    <p className="text-sm leading-6 text-slate-600 max-w-[60ch]">
                      {t(`assessments:adaptive.profile.canDo.${level}`, {
                        defaultValue: "",
                      })}
                    </p>
                  )}

                  {level && evidence && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums pt-0.5">
                      <span>
                        {t("assessments:adaptive.profile.measuredOn", {
                          date: formatDateTime(evidence.completedAt),
                        })}
                      </span>
                      <span aria-hidden>·</span>
                      <span>
                        {t("assessments:adaptive.profile.measuredSkillsCount", {
                          measured: assessedCount,
                          total: measuredRows.length + otherRows.length,
                        })}
                      </span>
                      {totalTests > 0 && (
                        <>
                          <span aria-hidden>·</span>
                          <span>
                            {t("assessments:adaptive.profile.basedOn", {
                              count: totalTests,
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Holding Status Callout (borderless amber accent strip) */}
                  {holding && level && (
                    <div
                      role="note"
                      data-level-holding
                      className="flex items-start sm:items-center gap-2.5 rounded-xl border-l-[3px] border-l-amber-400 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950"
                    >
                      <Clock
                        size={14}
                        strokeWidth={1.75}
                        className="mt-0.5 sm:mt-0 shrink-0 text-amber-600"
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

                  {!level && (
                    <div className="space-y-3.5 pt-1">
                      <p className="max-w-xl text-sm text-slate-600 leading-6">
                        {t("assessments:adaptive.profile.notMeasuredHelp")}
                      </p>
                      {!availability?.resumeAttemptId && (
                        <Button
                          variant="primary"
                          className="font-semibold active:scale-[0.985]"
                          onClick={() => navigate(placementRoutes.hub)}
                        >
                          <Sparkles
                            size={14}
                            strokeWidth={1.75}
                            className="mr-1.5"
                          />
                          {t("assessments:adaptive.profile.goToHub")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Connected Milestone CEFR Rail */}
                {level && (
                  <div className="space-y-2.5 pt-1">
                    <SkillLevelTrack
                      level={level}
                      emphasis
                      label={t("assessments:adaptive.profile.trackLabel", {
                        skill: t("assessments:adaptive.profile.overall"),
                        level,
                      })}
                    />
                    <p className="text-xs leading-5 text-slate-400">
                      {t("assessments:adaptive.profile.overallHelp")}
                    </p>
                  </div>
                )}
              </div>

              {/* Situational Hero Action Strip: Practice is primary normally; Retake becomes primary when ceiling is mastered or a test is open */}
              {hasTest && availability && (
                <div className="space-y-4 border-t border-sky-100/80 pt-5">
                  {!retakeIsPrimary &&
                    overview?.sessionsReady &&
                    recommendedPractice && (
                      <div className="flex flex-col gap-3 rounded-xl border border-brand-200/70 bg-white/90 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                            {t("assessments:adaptive.profile.practiceNowTitle")}
                          </p>
                          <p className="text-xs leading-5 text-slate-600">
                            {t(`selfStudy:reasons.${recommendedPractice.reason}`, {
                              skill: t(
                                `selfStudy:skills.${recommendedPractice.skill}`,
                              ),
                            })}
                          </p>
                        </div>
                        <Button
                          variant="primary"
                          icon={ArrowRight}
                          isLoading={
                            startPractice.isPending &&
                            startingSkill === recommendedPractice.skill
                          }
                          disabled={startPractice.isPending}
                          className="w-full justify-center text-xs font-semibold sm:w-auto sm:shrink-0 sm:px-5"
                          onClick={() =>
                            startPractice.mutate({
                              skill: recommendedPractice.skill,
                              detailLabel: recommendedPractice.detailTag,
                              reason: recommendedPractice.reason,
                            })
                          }
                        >
                          {t("assessments:adaptive.profile.practiceSkillCta", {
                            skill: t(
                              `selfStudy:skills.${recommendedPractice.skill}`,
                            ),
                          })}
                        </Button>
                      </div>
                    )}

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
            </section>

            {/* Goals Card right beside the Hero (Tier 1 Right Column) */}
            {student && user && (
              <LearningGoalsCard
                userId={user.id}
                prioritySkill={prioritySkill}
                className="lg:col-span-4"
              />
            )}
          </div>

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
            startingSkill={startingSkill}
            onStartPractice={
              overview?.sessionsReady
                ? (skill) => startPractice.mutate({ skill })
                : undefined
            }
          />
        </>
      )}

      {/* TIER 4: Clean Quiet 4-Column Grid Table for Test History */}
      <section
        aria-labelledby="proficiency-history"
        className={cn(QUIET_SURFACE, "overflow-hidden")}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-4 sm:px-6">
          <h2
            id="proficiency-history"
            className="text-base sm:text-[17px] font-semibold tracking-[-0.015em] text-slate-950"
          >
            {t("assessments:adaptive.profile.historyTitle")}
          </h2>

          {totalTests > 0 && (
            <span className="text-xs font-medium text-slate-400 tabular-nums">
              {t("assessments:adaptive.profile.basedOn", {
                count: totalTests,
              })}
            </span>
          )}
        </div>

        {historyQuery.isLoading ? (
          <p
            role="status"
            className="border-t border-slate-100 px-6 py-8 text-center text-sm text-slate-500"
          >
            {t("assessments:adaptive.loading")}
          </p>
        ) : historyQuery.isError && !historyQuery.data ? (
          <div
            role="alert"
            className="border-t border-slate-100 px-6 py-6 space-y-2"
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
          <p className="border-t border-slate-100 px-6 py-8 text-center text-sm text-slate-500">
            {t("assessments:adaptive.profile.historyEmpty")}
          </p>
        ) : (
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
        )}
      </section>
    </main>
  );
}
