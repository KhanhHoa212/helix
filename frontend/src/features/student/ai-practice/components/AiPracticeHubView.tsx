import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { useMinutesLeft } from "@/features/student/placement/useMinutesLeft";
import { placementRoutes } from "@/features/student/placement/paths";
import { isLevelConfirmed } from "@/features/student/proficiency/proficiencyModel";
import { POND_ART_CSS, PondDolphin } from "@/features/student/pond/PondArt";
import { pondApi } from "@/features/student/pond/pondApi";
import { DEFAULT_EQUIPMENT } from "@/features/student/pond/pondCatalog";
import { selfStudyApi } from "@/features/student/self-study/api/selfStudyApi";
import { SelfStudyHistoryDrawer } from "@/features/student/self-study/components/SelfStudyHistoryDrawer";
import { HISTORY_PARAM } from "@/features/student/self-study/historyLinks";
import type { ReviewTopic } from "@/features/student/learning-snapshot/types";
import { useLearningSnapshot } from "@/features/student/learning-snapshot/useLearningSnapshot";
import { useStartSelfStudy } from "@/features/student/self-study/hooks/useStartSelfStudy";
import {
  rememberSessionSize,
  sessionSizeForGoal,
} from "@/features/student/self-study/sessionSize";
import {
  mistakeReviewPath,
  opensMistakeReview,
  reviewCountsText,
  reviewTopicName,
} from "@/features/student/self-study/reviewTopic";
import {
  isSelfStudySkill,
  type SelfStudySkill,
} from "@/features/student/self-study/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { usePlanStepContent } from "../hooks/usePlanStepContent";
import { formatMistakeTag, isSoundWeakness } from "../utils/formatMistake";
import type {
  AiScenarioPreset,
  ListeningVideo,
  PracticeCategory,
  StudentAiContextSummary,
} from "../types";
import { FixMistakesCard } from "./hub/FixMistakesCard";
import { HubHeaderStrip } from "./hub/HubHeaderStrip";
import { LiveMediaDiscoveryDeck } from "./hub/LiveMediaDiscoveryDeck";
import {
  QuickSelfStudyStrip,
  SELF_STUDY_SECTION_ID,
} from "./hub/QuickSelfStudyStrip";
import { VoyageJourneyCard } from "./hub/VoyageJourneyCard";

export interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  /** True once the student's context has loaded. Until then the hub shows a loading or error state, never defaults. */
  hasContext?: boolean;
  /** True when loading the context failed and nothing is being retried. */
  isContextError?: boolean;
  onRetryContext?: () => void;
  onSelectCategory: (category: PracticeCategory) => void;
  /** Opens the AI Speaking free-chat tab directly. */
  onOpenFreeChat?: () => void;
  /** Direct 1-tap speaking scenario launch; falls back to opening the speaking lobby. */
  onQuickStartScenario?: (scenario: AiScenarioPreset) => void;
  /** Direct 1-tap listening video launch; falls back to opening the listening lobby. */
  onQuickOpenVideo?: (video: ListeningVideo) => void;
}

export function AiPracticeHubView({
  context,
  hasContext = false,
  isContextError = false,
  onRetryContext,
  onSelectCategory,
  onOpenFreeChat,
  onQuickStartScenario,
  onQuickOpenVideo,
}: AiPracticeHubViewProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const contextState: "ready" | "loading" | "error" = hasContext
    ? "ready"
    : isContextError
      ? "error"
      : "loading";
  const ready = contextState === "ready";

  // 1. Where the student stands, in one read shared with the overview and the profile: the planner's recommendations, today's
  // plan (Self-Study → Speaking → Listening) and the placement state (resume banner, level holding, error recovery).
  const snapshotQuery = useLearningSnapshot(user?.role === "Student");
  const snapshot = snapshotQuery.data;
  const recommendations = snapshot?.recommendations;

  // Sets left open and untouched for hours are ended once when the Hub opens (counted when they have answers); a set left a
  // moment ago stays for "Continue". Never with a refetch of the overview: starting a set refetches it. When one was ended,
  // self-study is read again so the rows and the plan show it as done. A failure changes nothing on the Hub.
  const leftOpen = useRef(false);
  useEffect(() => {
    if (leftOpen.current) return;
    leftOpen.current = true;
    void selfStudyApi
      .leaveOpen()
      .then((closed) => {
        if (closed > 0)
          void queryClient.invalidateQueries({ queryKey: ["self-study"] });
      })
      .catch(() => undefined);
  }, [queryClient]);

  const plan = snapshot?.dailyPlan.ready ? snapshot.dailyPlan : null;
  const planGoalMinutes = snapshot?.dailyPlan?.goalMinutes;
  const sessionSize = sessionSizeForGoal(planGoalMinutes);
  useEffect(() => {
    if (typeof planGoalMinutes === "number") {
      rememberSessionSize(sessionSizeForGoal(planGoalMinutes));
    }
  }, [planGoalMinutes]);
  const selfStudy = useStartSelfStudy();

  const availability = snapshot?.placement;
  const minutesToResume = useMinutesLeft(availability?.resumeExpiresAt);

  // 4. What today's speaking and listening steps open: the same topic and video as on the overview (shared caches with the lobbies).
  const stepContent = usePlanStepContent(snapshot, user?.role === "Student");

  // 5. Real student dolphin (shared React Query cache with Overview & Pond; gracefully falls back to DolphinMascot)
  const pondQuery = useQuery({
    queryKey: ["student-pond"],
    queryFn: ({ signal }) => pondApi.getMine(signal),
    enabled: user?.role === "Student",
    staleTime: 60_000,
    retry: false,
  });
  const studentDolphin = pondQuery.data?.dolphin ?? null;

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
  const availabilityFailed =
    (snapshotQuery.isError && !snapshot) || (!!snapshot && !availability);
  const canRetakePlacement = Boolean(
    ready &&
      measuredLevel &&
      availability?.available &&
      !availability.resumeAttemptId,
  );

  const selfStudyOverview = recommendations?.sessionsReady
    ? recommendations
    : null;
  const selfStudyReady = selfStudyOverview !== null;
  const selfStudyStatus = snapshotQuery.isPending
    ? "loading"
    : !recommendations
      ? "error"
      : selfStudyReady
        ? "ready"
        : "notReady";

  // `?skill=` (an old link, or the proficiency profile) picks out that skill's row while the Hub is open; it is taken out of
  // the address at once, so coming back to the Hub later does not pick it out again. `?history=1` opens the history drawer.
  const [highlightSkill] = useState<SelfStudySkill | null>(() => {
    const skill = searchParams.get("skill");
    return skill && isSelfStudySkill(skill) ? skill : null;
  });
  const historyOpen = searchParams.get(HISTORY_PARAM) === "1";
  const updateParams = (change: (params: URLSearchParams) => void) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true },
    );
  const setHistoryOpen = (open: boolean) =>
    updateParams((params) =>
      open ? params.set(HISTORY_PARAM, "1") : params.delete(HISTORY_PARAM),
    );
  useEffect(() => {
    if (!searchParams.has("skill")) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("skill");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  // The self-study rows, where every set is chosen: scrolled to, with the given skill's row focused when it can start.
  const showSelfStudy = (skill: SelfStudySkill | null) => {
    const section = document.getElementById(SELF_STUDY_SECTION_ID);
    if (!section) return;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    section
      .querySelector<HTMLButtonElement>(
        `[data-hub-skill${skill ? `="${skill}"` : ""}]:not(:disabled)`,
      )
      ?.focus({ preventScroll: true });
  };
  const shownSkill = useRef(false);
  useEffect(() => {
    if (shownSkill.current || !highlightSkill || selfStudyStatus !== "ready")
      return;
    shownSkill.current = true;
    document
      .getElementById(SELF_STUDY_SECTION_ID)
      ?.scrollIntoView({ block: "start" });
  }, [highlightSkill, selfStudyStatus]);
  const topPlan = recommendations?.items[0] ?? null;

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

  const speakingScenarios = stepContent.speakingScenarios;
  const listeningVideos = stepContent.listeningVideos;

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

    // A topic said or answered wrong again and again: the mistake review with that topic first, or a self-study set of it.
    if (topPlan.kind === "Review" && topPlan.skill) {
      const skill = topPlan.skill;
      const skillLabel = t(`selfStudy:skills.${skill}`);
      const topicLabel = reviewTopicName(topPlan, i18n.language) ?? skillLabel;
      const counts = topPlan.topic ? reviewCountsText(topPlan.topic, t) : null;
      const title = opensMistakeReview(topPlan)
        ? t("selfStudy:reviewMistakes")
        : t("selfStudy:suggestTitle", { skill: skillLabel });
      return {
        open: () =>
          opensMistakeReview(topPlan)
            ? navigate(mistakeReviewPath(topPlan.detailTag))
            : selfStudyReady
              ? selfStudy.start({
                  skill,
                  detailLabel: topPlan.detailTag,
                  reason: topPlan.reason,
                })
              : showSelfStudy(skill),
        title,
        accessibleTitle: `${title}: ${topicLabel}`,
        detailTag: topicLabel,
        minutes: topPlan.minutes > 0 ? topPlan.minutes : null,
        body: [
          t("selfStudy:reasons.RecurringMistake", { topic: topicLabel }),
          counts,
        ]
          .filter(Boolean)
          .join(" "),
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
            : showSelfStudy(topPlan.skill ?? null),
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

  // A topic of "Fix your mistakes": the mistake review with that topic first, or a self-study set of it (the planner only names
  // self-study for a skill self-study serves).
  const openReviewTopic = (topic: ReviewTopic) => {
    if (topic.opens === "mistake-review") {
      navigate(mistakeReviewPath(topic.code));
      return;
    }
    if (!isSelfStudySkill(topic.skill)) return;
    if (selfStudyReady)
      selfStudy.start({
        skill: topic.skill,
        detailLabel: topic.code,
        reason: "RecurringMistake",
      });
    else showSelfStudy(topic.skill);
  };

  // The review of speaking mistakes does not need the self-study sessions: it is offered even by a server without them.
  const openMistakeCount = recommendations?.openMistakeCount ?? 0;
  const reviewTopics = ready && snapshot ? snapshot.reviewTopics : [];
  const hasReviewTopics = reviewTopics.length > 0;
  const hasNotesContent =
    ready && (Boolean(topMistake) || Boolean(context.lastMentorFeedback));
  const showStandaloneAttentionPanel =
    !hasReviewTopics && (openMistakeCount > 0 || hasNotesContent);

  const notesCard = (includeMistakesRow: boolean) => {
    const hasBothNotes = Boolean(
      ready && topMistake && context.lastMentorFeedback,
    );
    return (
      <section
        aria-label={t("studentHome:hub.notesSectionLabel")}
        className="overflow-hidden rounded-2xl border border-line bg-surface divide-y divide-line"
      >
        {includeMistakesRow && openMistakeCount > 0 && (
          <Link
            to="/student/self-study?review=1"
            data-hub-mistakes
            className="group flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface-muted/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="inline-flex min-w-0 items-center gap-2.5">
              <RotateCcw
                size={15}
                className="shrink-0 text-[var(--hub-amber)]"
                aria-hidden
              />
              {/* No number: it counts every open mistake, and a review does not lower it the same day. */}
              <span className="truncate text-sm font-semibold text-ink">
                {t("selfStudy:reviewMistakes")}
              </span>
            </span>
            <ArrowRight
              size={15}
              className="shrink-0 text-ink-subtle transition-all group-hover:translate-x-0.5 group-hover:text-brand-700"
              aria-hidden
            />
          </Link>
        )}

        {ready && (topMistake || context.lastMentorFeedback) && (
          <div
            className={cn(
              "grid grid-cols-1 divide-y divide-line",
              hasBothNotes && "md:grid-cols-2 md:divide-x md:divide-y-0",
            )}
          >
            {topMistake && (
              <div className="space-y-1.5 px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                    <Lightbulb
                      size={13}
                      className="text-[var(--hub-amber)]"
                      aria-hidden
                    />
                    <span>{t("studentHome:hub.coachNote")}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      textMistake
                        ? navigate("/student/self-study?review=1")
                        : onSelectCategory("roleplay")
                    }
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--hub-brand-ink)] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>
                      {textMistake
                        ? t("studentHome:hub.coachFixNow")
                        : t("studentHome:hub.coachFixSpeaking")}
                    </span>
                    <ArrowRight size={12} aria-hidden />
                  </button>
                </div>
                <p className="text-sm leading-relaxed text-ink">{topMistake}</p>
              </div>
            )}

            {context.lastMentorFeedback && (
              <div className="space-y-1.5 px-5 py-4">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                  <MessageSquareQuote
                    size={13}
                    className="text-[var(--hub-brand-ink)]"
                    aria-hidden
                  />
                  <h3 className="font-semibold">
                    {t("studentHome:hub.mentorFeedbackTitle")}
                  </h3>
                  <span className="text-ink-subtle">
                    · {t("studentHome:hub.mentorFeedbackSub")}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-ink">
                  {context.lastMentorFeedback}
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      {studentDolphin && <style>{POND_ART_CSS}</style>}
      <div className="mx-auto w-full max-w-[1440px] space-y-5">
          {/* 1. Single-Line Workspace Header + 2 Quiet HUD Pills */}
          <HubHeaderStrip
            contextState={contextState}
            streakDays={context.streakDays ?? 0}
            weeklyActiveDays={context.weeklyActiveDays ?? []}
            measuredLevel={measuredLevel}
            levelConfirmed={levelConfirmed}
            canRetakePlacement={canRetakePlacement}
          />

          {/* Compact contextual notices only when relevant */}
          {ready && levelHolding && measuredLevel && (
            <div
              role="note"
              data-level-holding
              className="flex items-start gap-2 rounded-xl border border-amber-200/90 bg-[var(--hub-amber-soft)] px-4 py-2.5 text-xs font-medium text-[var(--hub-amber)]"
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
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/90 bg-[var(--hub-amber-soft)] px-4 py-2.5 text-xs font-medium text-[var(--hub-amber)]"
            >
              <span>{t("studentHome:hub.placementUnavailable")}</span>
              <Button
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => void snapshotQuery.refetch()}
              >
                {t("common:actions.retry")}
              </Button>
            </div>
          )}

          {/* TIER 1: Signature Ocean Hero Banner — Unmistakable #1 Focus */}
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
                className="space-y-4 rounded-2xl border border-line bg-surface p-5"
              >
                <span className="sr-only">
                  {t("studentHome:hub.contextLoading")}
                </span>
                <div className="flex items-center justify-between gap-3">
                  <div
                    aria-hidden
                    className="h-5 w-44 animate-pulse rounded-md bg-surface-muted"
                  />
                  <div
                    aria-hidden
                    className="h-5 w-24 animate-pulse rounded-md bg-surface-muted"
                  />
                </div>
                <div
                  aria-hidden
                  className="h-20 w-full animate-pulse rounded-xl bg-surface-muted"
                />
                <div
                  aria-hidden
                  className="h-10 w-36 animate-pulse rounded-xl bg-surface-muted"
                />
              </div>
            ) : contextState === "error" ? (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-surface p-5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <AlertTriangle
                    size={18}
                    className="mt-0.5 shrink-0 text-amber-600"
                    aria-hidden
                  />
                  <div className="space-y-1">
                    <h2
                      id="today-title"
                      className="text-base font-bold tracking-tight text-ink"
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
                    className="cursor-pointer rounded-xl font-semibold"
                  >
                    {t("common:actions.retry")}
                  </Button>
                )}
              </div>
            ) : showPlan && plan ? (
              <VoyageJourneyCard
                plan={plan}
                dolphin={studentDolphin}
                isStarting={selfStudy.isStarting}
                sessionSize={sessionSize}
                availableSelfStudySkills={availableSelfStudySkills}
                speakingScenarios={speakingScenarios}
                listeningVideos={listeningVideos}
                onStartSelfStudyStep={({ skill, detailTag, reason, target }) =>
                  target === "mistake-review"
                    ? navigate(mistakeReviewPath(detailTag))
                    : selfStudy.start({
                        skill,
                        detailLabel: detailTag,
                        reason,
                      })
                }
                onStartSpeakingStep={handleStartSpeaking}
                onStartListeningStep={handleStartListening}
                onPracticeMore={() => showSelfStudy(suggestedSkill)}
              />
            ) : (
              /* Placement-First or Single-Step Fallback (Harmonious Ocean-Mist Surface) */
              <div
                style={{
                  background: "var(--hub-map-bg)",
                  boxShadow: "var(--hub-shadow)",
                }}
                className="rounded-2xl border border-[var(--hub-border-strong)] p-5 sm:p-6"
              >
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-8">
                  <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center sm:gap-5">
                    <div
                      aria-hidden
                      className="hidden size-[80px] shrink-0 place-items-center rounded-2xl border border-[var(--hub-border)] bg-surface shadow-xs sm:grid"
                    >
                      {studentDolphin ? (
                        <PondDolphin
                          species={studentDolphin.species}
                          equipment={
                            studentDolphin.equipment ?? DEFAULT_EQUIPMENT
                          }
                          stage={studentDolphin.stage}
                          width={68}
                          swim
                          mood="happy"
                          className="h-auto"
                        />
                      ) : (
                        <DolphinMascot size={52} mood="happy" swim />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-muted">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--hub-brand-ink)]">
                          {placementTakesPriority ? (
                            <Compass size={13} aria-hidden />
                          ) : (
                            <span
                              className="size-2 rounded-full bg-[var(--hub-brand)]"
                              aria-hidden
                            />
                          )}
                          <span>{t("studentHome:hub.nextStepLabel")}</span>
                        </span>
                        {nextStep.minutes !== null && nextStep.minutes > 0 && (
                          <>
                            <span aria-hidden>·</span>
                            <span className="tabular-nums">
                              {t("selfStudy:hub.minutesShort", {
                                count: nextStep.minutes,
                              })}
                            </span>
                          </>
                        )}
                      </p>

                      <h2
                        id="today-title"
                        aria-label={nextStep.accessibleTitle}
                        className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-xl font-extrabold leading-snug tracking-tight text-ink sm:text-2xl"
                      >
                        <span>{nextStep.title}</span>
                        {nextStep.detailTag && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--hub-border)] bg-surface px-2 py-0.5 text-xs font-medium tracking-normal text-ink-muted">
                            <Tag size={11} aria-hidden />
                            <span>{nextStep.detailTag}</span>
                          </span>
                        )}
                      </h2>
                      <p className="max-w-2xl text-sm leading-relaxed text-ink-muted">
                        {nextStep.body}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={selfStudy.isStarting}
                      onClick={nextStep.open}
                      className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--hub-brand)] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
                    >
                      {selfStudy.isStarting ? (
                        <Loader2
                          size={15}
                          className="animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <ArrowRight size={15} aria-hidden />
                      )}
                      <span>{nextStep.cta}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* TIER 2: Full-Width 50/50 Live Media Showcase (AI Speaking + Listening Video) */}
          <LiveMediaDiscoveryDeck
            speakingLevel={
              ready ? (context.speakingLevel ?? measuredLevel) : null
            }
            speakingScenarios={speakingScenarios}
            listeningVideos={listeningVideos}
            onQuickStartScenario={handleStartSpeaking}
            onOpenSpeakingLobby={() => onSelectCategory("roleplay")}
            onOpenFreeChat={() =>
              onOpenFreeChat
                ? onOpenFreeChat()
                : onSelectCategory("roleplay")
            }
            onQuickOpenVideo={handleStartListening}
            onOpenListeningLobby={() => onSelectCategory("listening")}
          />

          {/* TIER 3: Self-Study Skill Progress & Recurring Mistakes */}
          <div
            className={cn(
              "grid grid-cols-1 items-start gap-5",
              hasReviewTopics && "lg:grid-cols-12",
            )}
          >
            <div className={cn(hasReviewTopics && "lg:col-span-7")}>
              <QuickSelfStudyStrip
                overview={selfStudyOverview}
                status={selfStudyStatus}
                onRetry={() => void snapshotQuery.refetch()}
                suggestedSkill={suggestedSkill}
                highlightSkill={highlightSkill}
                sessionSize={sessionSize}
                isStarting={selfStudy.isStarting}
                startingSkill={selfStudy.startingSkill}
                onStartSkill={selfStudy.start}
                onStartCombo={() =>
                  selfStudy.start({ skill: "Grammar" }, { then: "Vocabulary" })
                }
                onOpenHistory={() => setHistoryOpen(true)}
              />
              <SelfStudyHistoryDrawer
                open={historyOpen}
                onClose={() => setHistoryOpen(false)}
              />
            </div>

            {hasReviewTopics && (
              <div className="lg:col-span-5">
                <FixMistakesCard
                  topics={reviewTopics}
                  openMistakeCount={openMistakeCount}
                  busy={selfStudy.isStarting}
                  onOpen={openReviewTopic}
                />
              </div>
            )}
          </div>

          {/* Quiet Footer Notes Strip */}
          {hasReviewTopics
            ? hasNotesContent && notesCard(false)
            : showStandaloneAttentionPanel && notesCard(true)}
      </div>
    </MotionConfig>
  );
}
