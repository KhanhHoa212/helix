import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Compass,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  RotateCcw,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { useAuth } from "@/features/auth/AuthContext";
import { adaptivePlacementApi } from "@/features/assessments/api/adaptivePlacementApi";
import { useMinutesLeft } from "@/features/student/placement/useMinutesLeft";
import { placementRoutes } from "@/features/student/placement/paths";
import { isLevelConfirmed } from "@/features/student/proficiency/proficiencyModel";
import { selfStudyApi } from "@/features/student/self-study/api/selfStudyApi";
import { useDailyPlan } from "@/features/student/self-study/hooks/useDailyPlan";
import { useStartSelfStudy } from "@/features/student/self-study/hooks/useStartSelfStudy";
import { useSessionSize } from "@/features/student/self-study/sessionSize";
import type { SelfStudySkill } from "@/features/student/self-study/types";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  getLocalizedScenario,
  recommendScenario,
} from "../data/scenarios";
import { formatMistakeTag, isSoundWeakness } from "../utils/formatMistake";
import type {
  AiScenarioPreset,
  ListeningVideo,
  PracticeCategory,
  StudentAiContextSummary,
} from "../types";
import { HubHeaderStrip } from "./hub/HubHeaderStrip";
import { LiveMediaDiscoveryDeck } from "./hub/LiveMediaDiscoveryDeck";
import { QuickSelfStudyStrip } from "./hub/QuickSelfStudyStrip";
import { VoyageJourneyCard } from "./hub/VoyageJourneyCard";

export interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  /** True once the student's context has loaded. Until then the hub shows a loading or error state, never defaults. */
  hasContext?: boolean;
  /** True when loading the context failed and nothing is being retried. */
  isContextError?: boolean;
  onRetryContext?: () => void;
  onSelectCategory: (category: PracticeCategory) => void;
  /** Direct 1-tap speaking scenario launch; falls back to opening the speaking lobby. */
  onQuickStartScenario?: (scenario: AiScenarioPreset) => void;
  /** Direct 1-tap listening video launch; falls back to opening the listening lobby. */
  onQuickOpenVideo?: (video: ListeningVideo) => void;
}

/**
 * Picks level-matched listening videos for the student (PreA1 maps to A1 clips)
 * so the Hub's Voyage Map and Media Card always surface approachable real videos.
 */
function orderVideosForLevel(
  videos: ListeningVideo[],
  level: string | null,
): ListeningVideo[] {
  if (videos.length === 0) return [];
  const target = !level || level === "PreA1" ? "A1" : level;
  const matched = videos.filter((v) => v.cefrLevel === target);
  const rest = videos.filter((v) => v.cefrLevel !== target);
  return [...matched, ...rest];
}

export function AiPracticeHubView({
  context,
  hasContext = false,
  isContextError = false,
  onRetryContext,
  onSelectCategory,
  onQuickStartScenario,
  onQuickOpenVideo,
}: AiPracticeHubViewProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sessionSize, setSessionSize] = useSessionSize();

  const contextState: "ready" | "loading" | "error" = hasContext
    ? "ready"
    : isContextError
      ? "error"
      : "loading";
  const ready = contextState === "ready";

  // 1. Unified RecommendationPlanner + Self-Study overview
  const recommendationsQuery = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    staleTime: 30000,
    retry: false,
  });

  // 2. Multi-skill Daily Study Plan (Self-Study → Speaking → Listening)
  const { plan } = useDailyPlan();
  const selfStudy = useStartSelfStudy();

  // 3. Adaptive Placement availability (urgent resume banner / level-holding / error recovery)
  const availabilityQuery = useQuery({
    queryKey: ["adaptive-placement", "availability"],
    queryFn: adaptivePlacementApi.availability,
    enabled: user?.role === "Student",
    staleTime: 30000,
    retry: false,
  });
  const availability = availabilityQuery.data;
  const minutesToResume = useMinutesLeft(availability?.resumeExpiresAt);

  // 4. Listening video library (shared React Query key with ListeningLobbyView — zero duplicate calls)
  const videosQuery = useQuery({
    queryKey: ["ai-practice", "listening-videos"],
    queryFn: aiPracticeApi.getListeningVideos,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

  const evidence = context.placementEvidence ?? null;
  const newestLevel = evidence?.estimatedCefr ?? null;
  const measuredLevel =
    availability?.currentLevel ?? context.placementLevel ?? newestLevel;
  const levelHolding =
    availability?.levelHolding ?? context.placementLevelHolding ?? false;
  const levelConfirmed = isLevelConfirmed(
    context.skillLevels,
    context.placementEvidence?.skills.map((skill) => skill.skillCode),
  );
  const availabilityFailed = availabilityQuery.isError && !availability;

  const selfStudyOverview = recommendationsQuery.data?.sessionsReady
    ? recommendationsQuery.data
    : null;
  const selfStudyReady = selfStudyOverview !== null;
  const topPlan = recommendationsQuery.data?.items[0] ?? null;

  // Priority skill badge on the 3 Self-Study cards stays 100% synced with the planner & plan step 1.
  const suggestedSkill: SelfStudySkill | null = (() => {
    if (topPlan?.target === "self-study" && topPlan.skill) return topPlan.skill;
    const firstSelfStudyStep = plan?.steps.find(
      (s) =>
        s.skill === "Grammar" ||
        s.skill === "Vocabulary" ||
        s.skill === "Reading",
    );
    return (firstSelfStudyStep?.skill as SelfStudySkill | undefined) ?? null;
  })();

  const availableSelfStudySkills = useMemo<SelfStudySkill[]>(
    () =>
      (selfStudyOverview?.skills ?? [])
        .filter((s) => s.available)
        .map((s) => s.skill),
    [selfStudyOverview],
  );

  // Real Speaking scenarios ordered with the recommended scenario first.
  const isVi = i18n.language.startsWith("vi");
  const speakingScenarios = useMemo<AiScenarioPreset[]>(() => {
    const localized = DEFAULT_SCENARIOS.map((s) =>
      getLocalizedScenario(s, isVi),
    );
    const { recommendedScenario } = recommendScenario(
      ready ? context : null,
      localized,
    );
    return [
      recommendedScenario,
      ...localized.filter((s) => s.id !== recommendedScenario.id),
    ];
  }, [context, isVi, ready]);

  // Real Listening videos ordered by the student's current CEFR band.
  const listeningVideos = useMemo<ListeningVideo[]>(
    () =>
      orderVideosForLevel(
        videosQuery.data ?? [],
        measuredLevel ?? (ready ? context.effectiveCefrLevel : null),
      ),
    [videosQuery.data, measuredLevel, ready, context.effectiveCefrLevel],
  );

  const handleStartSpeaking = (scenario: AiScenarioPreset | null) => {
    if (scenario && onQuickStartScenario) {
      onQuickStartScenario(scenario);
      return;
    }
    onSelectCategory("roleplay");
  };

  const handleStartListening = (video: ListeningVideo | null) => {
    if (video && onQuickOpenVideo) {
      onQuickOpenVideo(video);
      return;
    }
    onSelectCategory("listening");
  };

  // Fallback next step when the server has no daily plan yet or placement comes first.
  const topMistake = context.activeWeaknesses[0]
    ? formatMistakeTag(context.activeWeaknesses[0])
    : null;
  const textMistake = context.activeWeaknesses.find(
    (weakness) => !isSoundWeakness(weakness),
  );
  const suggestedMistake = textMistake
    ? formatMistakeTag(textMistake)
    : topMistake;
  const speak = () => onSelectCategory("roleplay");

  const fallbackNextStep = suggestedMistake
    ? {
        open: textMistake
          ? () => navigate("/student/self-study?review=1")
          : speak,
        title: t("studentHome:hub.nextStepMistakeTitle"),
        accessibleTitle: t("studentHome:hub.nextStepMistakeTitle"),
        detailTag: null as string | null,
        minutes: null as number | null,
        body: t("studentHome:hub.nextStepMistakeBody", {
          mistake: suggestedMistake,
        }),
        cta: t("studentHome:hub.start"),
      }
    : {
        open: speak,
        title: t("studentHome:hub.nextStepFirstTitle"),
        accessibleTitle: t("studentHome:hub.nextStepFirstTitle"),
        detailTag: null as string | null,
        minutes: null as number | null,
        body: t("studentHome:hub.nextStepFirstBody"),
        cta: t("studentHome:hub.start"),
      };

  const hasResumePlacement = Boolean(availability?.resumeAttemptId);
  const placementTakesPriority =
    hasResumePlacement || topPlan?.target === "placement";
  const showPlan =
    plan !== null && plan.steps.length > 0 && !placementTakesPriority;

  const nextStep = (() => {
    if (hasResumePlacement && availability?.resumeAttemptId) {
      const title = t("selfStudy:placement.inProgressTitle");
      return {
        open: () =>
          navigate(
            `/student/placement/adaptive/${availability.resumeAttemptId}`,
          ),
        title,
        accessibleTitle: title,
        detailTag: null as string | null,
        minutes: minutesToResume,
        body:
          minutesToResume !== null
            ? t("assessments:adaptive.resumeTimeLeft", {
                count: minutesToResume,
              })
            : t("assessments:adaptive.inProgressNotice"),
        cta: t("assessments:adaptive.resumeTestButton"),
      };
    }

    if (!topPlan) return fallbackNextStep;

    if (topPlan.target === "placement") {
      const skillName =
        topPlan.reason === "PracticeCeilingReached" && topPlan.detailTag
          ? t(`selfStudy:skills.${topPlan.detailTag as SelfStudySkill}`, {
              defaultValue: topPlan.detailTag,
            })
          : "";
      const title =
        topPlan.reason === "PlacementInProgress"
          ? t("selfStudy:placement.inProgressTitle")
          : topPlan.reason === "PracticeCeilingReached"
            ? t("selfStudy:placement.ceilingTitle")
            : t("selfStudy:placement.title");
      return {
        open: () => navigate(placementRoutes.proficiency),
        title,
        accessibleTitle: title,
        detailTag: null as string | null,
        minutes: topPlan.minutes > 0 ? topPlan.minutes : null,
        body: t(`selfStudy:reasons.${topPlan.reason}`, { skill: skillName }),
        cta: t("studentHome:hub.start"),
      };
    }

    if (topPlan.skill) {
      const skillLabel = t(`selfStudy:skills.${topPlan.skill}`);
      const baseTitle = t("selfStudy:suggestTitle", { skill: skillLabel });
      return {
        open: () =>
          selfStudyReady
            ? selfStudy.start({
                skill: topPlan.skill!,
                detailLabel: topPlan.detailTag,
                reason: topPlan.reason,
              })
            : navigate(`/student/self-study?skill=${topPlan.skill}`),
        title: baseTitle,
        accessibleTitle: topPlan.detailTag
          ? t("selfStudy:suggestTitleDetail", {
              skill: skillLabel,
              label: topPlan.detailTag,
            })
          : baseTitle,
        detailTag: topPlan.detailTag ?? null,
        minutes: topPlan.minutes > 0 ? topPlan.minutes : null,
        body: t(`selfStudy:reasons.${topPlan.reason}`, { skill: skillLabel }),
        cta: t("studentHome:hub.start"),
      };
    }

    return fallbackNextStep;
  })();

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-full overflow-y-auto px-[clamp(18px,3vw,44px)] pb-16 pt-5 max-md:px-4 max-md:pb-24">
        <div className="mx-auto w-full max-w-[1160px] space-y-5">
          {/* 1. Ultra-Clean Personal Header (Greeting + Animated Streak + Level Profile) */}
          <HubHeaderStrip
            contextState={contextState}
            streakDays={context.streakDays ?? 0}
            weeklyActiveDays={context.weeklyActiveDays ?? []}
            measuredLevel={measuredLevel}
            levelConfirmed={levelConfirmed}
          />

          {/* Compact contextual notices only when relevant (never clutters normal A1 flow) */}
          {ready && levelHolding && measuredLevel && (
            <div
              role="note"
              data-level-holding
              className="flex items-start gap-2 rounded-2xl border border-amber-200/90 bg-[var(--hub-amber-soft)] px-4 py-2.5 text-xs font-medium text-[var(--hub-amber)]"
            >
              <Clock size={14} className="mt-0.5 shrink-0" aria-hidden />
              <span className="leading-relaxed">
                {t("assessments:adaptive.levelHolding", {
                  level: measuredLevel,
                  latest: availability?.latestLevel ?? newestLevel ?? "",
                })}
              </span>
            </div>
          )}

          {ready && availabilityFailed && !measuredLevel && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-[var(--hub-amber-soft)] px-4 py-2.5 text-xs font-medium text-[var(--hub-amber)]"
            >
              <span>{t("studentHome:hub.placementUnavailable")}</span>
              <Button
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => void availabilityQuery.refetch()}
              >
                {t("common:actions.retry")}
              </Button>
            </div>
          )}

          {/* 2. Top Mission / Voyage Map Hero (Full-Width Tone 1 Ocean-Mist Card) */}
          <section
            data-hub-context={contextState}
            aria-busy={contextState === "loading"}
            {...(contextState === "loading"
              ? { "aria-label": t("studentHome:hub.contextLoading") }
              : { "aria-labelledby": "today-title" })}
          >
            {contextState === "loading" ? (
              <div
                role="status"
                className="hub-voyage-shell space-y-4 rounded-[26px] border p-5 sm:p-6"
              >
                <span className="sr-only">
                  {t("studentHome:hub.contextLoading")}
                </span>
                <div className="flex items-center justify-between gap-3">
                  <div
                    aria-hidden
                    className="h-6 w-48 animate-pulse rounded-full bg-slate-200/80"
                  />
                  <div
                    aria-hidden
                    className="h-7 w-32 animate-pulse rounded-full bg-slate-200/80"
                  />
                </div>
                <div
                  aria-hidden
                  className="h-32 w-full animate-pulse rounded-2xl bg-slate-200/60"
                />
                <div
                  aria-hidden
                  className="h-16 w-full animate-pulse rounded-2xl bg-slate-200/70"
                />
              </div>
            ) : contextState === "error" ? (
              <div
                role="alert"
                className="hub-tactile-card flex flex-wrap items-start justify-between gap-4 rounded-[26px] p-5 sm:p-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <AlertTriangle
                    size={20}
                    className="mt-0.5 shrink-0 text-amber-600"
                    aria-hidden
                  />
                  <div className="space-y-1">
                    <h2
                      id="today-title"
                      className="text-lg font-extrabold tracking-tight text-ink"
                    >
                      {t("studentHome:hub.contextErrorTitle")}
                    </h2>
                    <p className="max-w-xl text-sm leading-relaxed text-ink-muted">
                      {t("studentHome:hub.contextErrorBody")}
                    </p>
                  </div>
                </div>
                {onRetryContext && (
                  <Button
                    variant="outline"
                    icon={RotateCcw}
                    onClick={onRetryContext}
                    className="cursor-pointer rounded-xl font-bold"
                  >
                    {t("common:actions.retry")}
                  </Button>
                )}
              </div>
            ) : showPlan && plan ? (
              <VoyageJourneyCard
                plan={plan}
                isStarting={selfStudy.isStarting}
                sessionSize={sessionSize}
                onSessionSizeChange={setSessionSize}
                availableSelfStudySkills={availableSelfStudySkills}
                speakingScenarios={speakingScenarios}
                listeningVideos={listeningVideos}
                onStartSelfStudyStep={({ skill, detailTag, reason }) =>
                  selfStudy.start({
                    skill,
                    detailLabel: detailTag,
                    reason,
                  })
                }
                onStartSpeakingStep={handleStartSpeaking}
                onStartListeningStep={handleStartListening}
                onPracticeMore={() => navigate("/student/self-study")}
              />
            ) : (
              /* Placement-First or Single-Step Fallback Hero (Unified Tone 1 Ocean-Mist Card) */
              <div className="hub-voyage-shell relative overflow-hidden rounded-[26px] border p-5 sm:p-6">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full bg-sky-400/15 blur-3xl"
                />
                <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div className="hidden shrink-0 self-center sm:block">
                      <DolphinMascot size={64} mood="happy" swim />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)]/90 px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-[var(--hub-brand-ink)]">
                          {placementTakesPriority ? (
                            <Compass size={12} aria-hidden />
                          ) : (
                            <span
                              className="size-2 animate-pulse rounded-full bg-amber-400"
                              aria-hidden
                            />
                          )}
                          <span>{t("studentHome:hub.nextStepLabel")}</span>
                        </span>
                        {nextStep.minutes !== null && nextStep.minutes > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hub-surface)]/85 px-2.5 py-0.5 text-xs font-bold tabular-nums text-ink-muted">
                            <Clock size={11} aria-hidden />
                            {t("selfStudy:hub.minutesShort", {
                              count: nextStep.minutes,
                            })}
                          </span>
                        )}
                      </div>

                      <h2
                        id="today-title"
                        aria-label={nextStep.accessibleTitle}
                        className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-ink sm:text-2xl"
                      >
                        <span>{nextStep.title}</span>
                        {nextStep.detailTag && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface-2)] px-2.5 py-0.5 text-xs font-semibold tracking-normal text-ink">
                            <Tag
                              size={11}
                              className="text-[var(--hub-amber)]"
                              aria-hidden
                            />
                            <span>{nextStep.detailTag}</span>
                          </span>
                        )}
                      </h2>
                      <p className="max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
                        {nextStep.body}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end">
                    <button
                      type="button"
                      disabled={selfStudy.isStarting}
                      onClick={nextStep.open}
                      className="hub-tactile-btn inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-b-[3px] border-[var(--hub-brand-lip)] bg-[var(--hub-brand)] px-6 py-2.5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                    >
                      {selfStudy.isStarting ? (
                        <Loader2
                          size={16}
                          className="animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <ArrowRight size={16} aria-hidden />
                      )}
                      <span>{nextStep.cta}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. Unified Lower Section: 1-Tap Self-Study Strip + Symmetric 50/50 Rich Media Deck */}
          <div className="space-y-4">
            <QuickSelfStudyStrip
              overview={selfStudyOverview}
              suggestedSkill={suggestedSkill}
              sessionSize={sessionSize}
              onSessionSizeChange={showPlan ? undefined : setSessionSize}
              isStarting={selfStudy.isStarting}
              startingSkill={selfStudy.startingSkill}
              onStartSkill={selfStudy.start}
            />

            <LiveMediaDiscoveryDeck
              speakingLevel={
                ready
                  ? (context.speakingLevel ??
                    measuredLevel ??
                    context.effectiveCefrLevel)
                  : null
              }
              featuredScenario={speakingScenarios[0]}
              featuredVideo={listeningVideos[0] ?? null}
              onQuickStartScenario={handleStartSpeaking}
              onOpenSpeakingLobby={() => onSelectCategory("roleplay")}
              onQuickOpenVideo={handleStartListening}
              onOpenListeningLobby={() => onSelectCategory("listening")}
            />
          </div>

          {/* 4. Quiet Secondary Notes Strip (Only rendered when real AI Coach or Mentor feedback exists) */}
          {ready && (topMistake || context.lastMentorFeedback) && (
            <section
              aria-label={t("studentHome:hub.notesSectionLabel")}
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {topMistake && (
                <div className="hub-tactile-card flex items-start gap-3 rounded-2xl p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--hub-amber-soft)] text-[var(--hub-amber)]">
                    <Lightbulb size={17} aria-hidden />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle">
                      {t("studentHome:hub.coachNote")}
                    </h3>
                    <p className="text-sm leading-relaxed text-ink">
                      {topMistake}
                    </p>
                  </div>
                </div>
              )}

              {context.lastMentorFeedback && (
                <div className="hub-tactile-card flex items-start gap-3 rounded-2xl p-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--hub-brand-soft)] text-[var(--hub-brand-ink)]">
                    <MessageSquareQuote size={17} aria-hidden />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle">
                        {t("studentHome:hub.mentorFeedbackTitle")}
                      </h3>
                      <span className="text-[11px] text-ink-subtle">
                        · {t("studentHome:hub.mentorFeedbackSub")}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-ink">
                      {context.lastMentorFeedback}
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
