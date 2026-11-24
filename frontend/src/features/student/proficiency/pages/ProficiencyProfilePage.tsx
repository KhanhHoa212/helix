import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  History,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { AttemptStatusChip } from "@/features/student/placement/components/AttemptStatusChip";
import { PlacementRetakePanel } from "@/features/student/placement/components/PlacementRetakePanel";
import { placementRoutes } from "@/features/student/placement/paths";
import { useTranslation } from "@/shared/i18n";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { skillRows, splitSkills } from "../proficiencyModel";
import { SkillLevelCard } from "../components/SkillLevelCard";
import { SkillLevelTrack } from "../components/SkillLevelTrack";
import { LearningGoalsCard } from "../components/LearningGoalsCard";
import { ProficiencySummaryCard } from "../components/ProficiencySummaryCard";
import { useProficiencySummary } from "../useProficiencySummary";

const PAGE_SIZE = 10;

/** Bento card shadow and surface styles matching Student Learning Hub */
const BENTO_TILE =
  "rounded-[24px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]";

export default function ProficiencyProfilePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const student = user?.role === "Student";

  // The AI review: its overview card, and each skill's assessment inside that skill's card.
  const review = useProficiencySummary(student);
  const reviewSkills = review.view?.content?.skills ?? [];
  const reviewBasis = review.view?.skillBasis ?? [];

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

  const historyItems = historyQuery.data?.items ?? [];
  // Calculate trend from attempts
  const latestAttempt = historyItems[0];
  const previousAttempt = historyItems[1];
  const isSteadyOrImproving =
    !previousAttempt ||
    (latestAttempt?.totalScore !== null &&
      previousAttempt?.totalScore !== null &&
      (latestAttempt?.totalScore ?? 0) >= (previousAttempt?.totalScore ?? 0));

  const back = (
    <Link
      to={placementRoutes.hub}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-white px-3 py-1.5 rounded-xl border border-slate-200/80 shadow-2xs hover:border-brand-200 hover:bg-slate-50 transition-all duration-150"
    >
      <ArrowLeft size={14} aria-hidden />
      <span>{t("assessments:adaptive.backToHub")}</span>
    </Link>
  );

  return (
    <main
      className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-16"
      data-proficiency-page
    >
      <div>{back}</div>

      {/* Page Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-brand-50 to-sky-50 text-brand-700 border border-brand-100 shadow-2xs">
              <GraduationCap size={22} aria-hidden />
            </span>
            <span>{t("assessments:adaptive.profile.title")}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500 max-w-2xl">
            {t("assessments:adaptive.profile.intro")}
          </p>
        </div>
      </header>

      {loading ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">{t("assessments:adaptive.loading")}</span>
          <div
            aria-hidden
            className="h-48 animate-pulse rounded-[24px] bg-slate-100 border border-slate-200/60"
          />
          <div
            aria-hidden
            className="h-64 animate-pulse rounded-[24px] bg-slate-100 border border-slate-200/60"
          />
        </div>
      ) : failed ? (
        <div
          role="alert"
          className="space-y-3 rounded-[24px] border border-red-200 bg-red-50/70 p-6 sm:p-7 shadow-2xs"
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
          {/* Hero Bento: Fully Balanced Layout */}
          <section
            aria-labelledby="proficiency-current"
            className="rounded-[24px] border border-[var(--blue-100)] bg-gradient-to-br from-brand-50/70 via-white to-sky-50/30 p-6 sm:p-7 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] space-y-6"
          >
            {/* Top Row: Balanced 2-column header */}
            <div className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
              {/* Left Column: Level Info & Can-Do Capability Statement */}
              <div
                className={cn(
                  hasTest ? "lg:col-span-7" : "lg:col-span-12",
                  "flex flex-col justify-between space-y-4",
                )}
              >
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-100/70 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-brand-900 border border-brand-200/60">
                    <Trophy size={12} className="text-brand-700" aria-hidden />
                    <span id="proficiency-current">
                      {t("assessments:adaptive.profile.currentLevel")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline gap-3">
                    <p
                      data-current-level={level ?? "none"}
                      className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900"
                    >
                      {level
                        ? t("assessments:adaptive.levelLabel", { level })
                        : t("assessments:adaptive.profile.notMeasured")}
                    </p>
                    {level && (
                      <span className="text-sm sm:text-base font-bold text-brand-700 bg-brand-50 px-3 py-0.5 rounded-full border border-brand-100">
                        {t(`assessments:adaptive.profile.levelTitle.${level}`, {
                          defaultValue: level,
                        })}
                      </span>
                    )}
                  </div>

                  {level && evidence && (
                    <div className="text-xs sm:text-sm text-slate-600 flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="flex items-center gap-1.5">
                        <Calendar
                          size={13}
                          className="text-slate-400"
                          aria-hidden
                        />
                        <span>
                          {t("assessments:adaptive.profile.measuredOn", {
                            date: formatDateTime(evidence.completedAt),
                          })}
                        </span>
                      </span>
                      {totalTests > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-slate-700">
                            {t("assessments:adaptive.profile.basedOn", {
                              count: totalTests,
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  {/* Holding Status Note - Contextual & Elegant (The ONLY yellow callout on the entire profile page) */}
                  {holding && level && (
                    <div
                      role="note"
                      data-level-holding
                      className="flex items-center gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 shadow-2xs mt-1"
                    >
                      <Clock
                        size={14}
                        className="shrink-0 text-amber-600"
                        aria-hidden
                      />
                      <span className="font-medium leading-relaxed">
                        {t("assessments:adaptive.levelHolding", {
                          level,
                          latest: availability?.latestLevel ?? "",
                        })}
                      </span>
                    </div>
                  )}

                  {!level && (
                    <p className="max-w-xl text-sm text-slate-600 leading-relaxed pt-1">
                      {t("assessments:adaptive.profile.notMeasuredHelp")}
                    </p>
                  )}
                </div>

                {/* Practical Capability (Can-Do Statement) */}
                {level && (
                  <div className="rounded-2xl border border-brand-100/90 bg-white/80 p-3.5 sm:p-4 shadow-2xs backdrop-blur-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-800">
                      <Sparkles
                        size={13}
                        className="text-brand-600"
                        aria-hidden
                      />
                      <span>
                        {t("assessments:adaptive.profile.canDoTitle")}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                      {t(`assessments:adaptive.profile.canDo.${level}`, {
                        defaultValue: "",
                      })}
                    </p>
                  </div>
                )}

                {!level && !availability?.resumeAttemptId && (
                  <Button
                    variant="primary"
                    className="font-semibold shadow-xs"
                    onClick={() => navigate(placementRoutes.hub)}
                  >
                    <Sparkles size={14} className="mr-1.5" />
                    {t("assessments:adaptive.profile.goToHub")}
                  </Button>
                )}
              </div>

              {/* Right Column: Assessment Summary & Secondary Retake Panel */}
              {hasTest && (
                <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-brand-100/80 bg-white/90 p-5 shadow-2xs space-y-4">
                  <div className="space-y-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {t("assessments:adaptive.profile.skillsTitle")}
                    </span>
                    <div className="flex items-center gap-2 text-xs text-slate-700">
                      <ShieldCheck
                        size={16}
                        className="text-emerald-600 shrink-0"
                      />
                      <span className="font-semibold">
                        {t("assessments:adaptive.profile.summaryEvidence")}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
                      {t("assessments:adaptive.profile.retakeSubtext")}
                    </p>
                  </div>

                  {/* Secondary retake panel cleanly embedded */}
                  {availability && (
                    <div className="pt-2 border-t border-slate-100">
                      <PlacementRetakePanel availability={availability} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Section: Full-Width CEFR Milestone Stepper Roadmap */}
            {level && (
              <div className="pt-2 space-y-2 border-t border-brand-100/60">
                <SkillLevelTrack
                  level={level}
                  emphasis
                  label={t("assessments:adaptive.profile.trackLabel", {
                    skill: t("assessments:adaptive.profile.overall"),
                    level,
                  })}
                />

                <p className="text-xs leading-5 text-slate-500 pt-0.5">
                  {t("assessments:adaptive.profile.overallHelp")}
                </p>
              </div>
            )}
          </section>

          {/* The overall review: headline, a tutor's summary, the skill to prioritise and next steps. */}
          {student && <ProficiencySummaryCard state={review} />}

          {/* Section 1: Core Measured Skills (3-column balanced grid) */}
          <section aria-labelledby="proficiency-skills" className="space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2
                  id="proficiency-skills"
                  className="flex items-center gap-2 text-lg sm:text-xl font-bold text-slate-900"
                >
                  <CheckCircle2
                    size={19}
                    className="text-brand-700"
                    aria-hidden
                  />
                  <span>{t("assessments:adaptive.profile.matrixTitle")}</span>
                  {measuredRows.length > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100">
                      {measuredRows.length}
                    </span>
                  )}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500">
                  {t("assessments:adaptive.profile.matrixHelp")}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {measuredRows.map((row) => (
                <SkillLevelCard
                  key={row.skill}
                  row={row}
                  assessment={reviewSkills.find((a) => a.skill === row.skill)}
                  basis={reviewBasis.find((b) => b.skill === row.skill)}
                  writing={
                    review.writing && review.view?.status !== "Unavailable"
                  }
                />
              ))}
            </div>
          </section>

          {/* Section 2: Other Skills (Clean compact list row format) */}
          <section
            aria-labelledby="proficiency-other"
            className="space-y-4"
            data-other-skills
          >
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <h2
                  id="proficiency-other"
                  className="flex items-center gap-2 text-lg sm:text-xl font-bold text-slate-900"
                >
                  <Layers size={19} className="text-slate-600" aria-hidden />
                  <span>
                    {t("assessments:adaptive.profile.otherSkillsTitle")}
                  </span>
                  {otherRows.length > 0 && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {otherRows.length}
                    </span>
                  )}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500">
                  {t("assessments:adaptive.profile.otherSkillsHelp")}
                </p>
              </div>
            </div>

            <div className="rounded-[20px] border border-slate-200/80 bg-white shadow-2xs divide-y divide-slate-100 overflow-hidden">
              {otherRows.map((row) => (
                <SkillLevelCard key={row.skill} row={row} compact />
              ))}
            </div>
          </section>
        </>
      )}

      {/* The student's goals: focus skills and what they want English for (was the learning profile page). */}
      {student && user && <LearningGoalsCard userId={user.id} />}

      {/* Section 3: Assessment History & Score Trend */}
      <section
        aria-labelledby="proficiency-history"
        className={cn(BENTO_TILE, "p-4.5 sm:p-6 space-y-4")}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2
            id="proficiency-history"
            className="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900"
          >
            <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-brand-50 to-sky-50 text-brand-700 border border-brand-100 shadow-2xs">
              <History size={16} aria-hidden />
            </span>
            <span>{t("assessments:adaptive.profile.historyTitle")}</span>
          </h2>

          {historyItems.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shadow-2xs">
                <TrendingUp size={12} aria-hidden />
                <span>
                  {isSteadyOrImproving
                    ? t("assessments:adaptive.profile.trendSteady")
                    : t("assessments:adaptive.profile.trendImproving")}
                </span>
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {t("assessments:adaptive.profile.basedOn", {
                  count: totalTests,
                })}
              </span>
            </div>
          )}
        </div>

        {historyQuery.isLoading ? (
          <p role="status" className="text-sm text-slate-500 py-4 text-center">
            {t("assessments:adaptive.loading")}
          </p>
        ) : historyQuery.isError && !historyQuery.data ? (
          <div role="alert" className="space-y-2 py-4">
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
        ) : !historyQuery.data?.items.length ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            {t("assessments:adaptive.profile.historyEmpty")}
          </p>
        ) : (
          <>
            {/* Compact table-style list: fits ~5 items in view, cleanly scrollable if more */}
            <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-2xs max-h-[290px] overflow-y-auto">
              <ul className="divide-y divide-slate-100" data-test-history>
                {historyQuery.data.items.map((row) => {
                  const scorePct =
                    row.totalScore !== null && row.maxScore && row.maxScore > 0
                      ? Math.round((row.totalScore / row.maxScore) * 100)
                      : null;
                  return (
                    <li
                      key={row.attemptId}
                      className="group flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3.5 py-2.5 sm:py-3 hover:bg-slate-50/80 transition-colors"
                    >
                      {/* Left: Date & Level/Status Chip */}
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800 flex items-center gap-1.5 shrink-0">
                          <Calendar
                            size={13}
                            className="text-slate-400"
                            aria-hidden
                          />
                          <span>{formatDateTime(row.testedAt)}</span>
                        </p>
                        <AttemptStatusChip row={row} />
                      </div>

                      {/* Middle: Answered Count & Score with mini progress bar */}
                      <div className="flex items-center gap-3 text-xs text-slate-500">
                        {row.answeredItems !== null && (
                          <span className="hidden md:inline font-medium text-slate-500">
                            {t("assessments:adaptive.historyAnswered", {
                              count: row.answeredItems,
                            })}
                          </span>
                        )}
                        {row.totalScore !== null && row.maxScore !== null && (
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-700">
                              {t("assessments:adaptive.historyScore", {
                                earned: row.totalScore,
                                max: row.maxScore,
                              })}
                            </span>
                            {scorePct !== null && (
                              <div className="flex items-center gap-1.5">
                                <div className="w-12 sm:w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-brand-500 to-sky-500 rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, scorePct))}%`,
                                    }}
                                  />
                                </div>
                                <span className="font-bold text-brand-700 text-[11px]">
                                  {scorePct}%
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Right: Compact Action Button */}
                      <div className="shrink-0 ml-auto sm:ml-0">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs font-medium gap-1 text-slate-600 hover:text-brand-700 hover:border-brand-300"
                          aria-label={`${t("assessments:adaptive.viewResult")} ${formatDate(row.testedAt)}`}
                          onClick={() =>
                            navigate(
                              `/student/placement/adaptive/${row.attemptId}`,
                            )
                          }
                        >
                          <ExternalLink size={12} aria-hidden />
                          <span>{t("assessments:adaptive.viewResult")}</span>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="pt-1">
              <Pagination
                page={page}
                totalPages={historyQuery.data.totalPages}
                totalCount={historyQuery.data.totalCount}
                pageSize={PAGE_SIZE}
                onChange={setPage}
                hideOnSinglePage
              />
            </div>
          </>
        )}
      </section>
    </main>
  );
}
