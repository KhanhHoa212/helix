import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LearningSnapshot } from "@/features/student/learning-snapshot/types";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import {
  DEFAULT_SCENARIOS,
  getLocalizedScenario,
  recommendScenario,
} from "../data/scenarios";
import type { AiScenarioPreset, StudentAiContextSummary } from "../types";
import type { ListeningVideo } from "../types/listening";
import {
  listeningLevelFor,
  pickListeningVideos,
} from "../utils/planStepContent";

/** The speaking lobby reads the same page, so the Hub, the overview and the lobby share one request. */
export const RECENT_SESSIONS_KEY = [
  "ai-practice",
  "sessions",
  "recent",
] as const;

export interface PlanStepContent {
  /** Every speaking topic in the app's language, the one to take next first (the Hub's "another topic" goes down the list). */
  speakingScenarios: AiScenarioPreset[];
  /** The listening library ordered for the student, the suggested video first. */
  listeningVideos: ListeningVideo[];
  /** The listening level the videos were picked for (the server's rule for listening quizzes). */
  listeningLevel: string;
  /** False until the call history and the library have arrived: until then a screen does not name the topic or the video yet. */
  ready: boolean;
}

/**
 * What today's speaking and listening steps open, picked the same way on the Hub and on the overview so both name the same topic and
 * the same video. The speaking topic follows the call history (a topic never tried, then one left unfinished, then the one practised
 * longest ago; the weakest skill breaks ties) and the video follows the listening level and what was already watched. Both read the
 * learning snapshot that the two screens already share, never a second copy of the AI context.
 */
export function usePlanStepContent(
  snapshot: LearningSnapshot | null | undefined,
  enabled = true,
): PlanStepContent {
  const { i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");

  const sessionsQuery = useQuery({
    queryKey: RECENT_SESSIONS_KEY,
    queryFn: () => aiPracticeApi.getSessions({ pageNumber: 1, pageSize: 100 }),
    enabled,
  });
  const videosQuery = useQuery({
    queryKey: ["ai-practice", "listening-videos"],
    queryFn: aiPracticeApi.getListeningVideos,
    staleTime: 60 * 60 * 1000,
    retry: false,
    enabled,
  });
  const resultsQuery = useQuery({
    queryKey: ["ai-practice", "listening-quiz-results"],
    queryFn: () => aiPracticeApi.getListeningQuizResults(),
    staleTime: 60_000,
    retry: false,
    enabled,
  });

  const speakingScenarios = useMemo<AiScenarioPreset[]>(() => {
    const localized = DEFAULT_SCENARIOS.map((s) =>
      getLocalizedScenario(s, isVi),
    );
    // The weakest skill as the snapshot measures it; the snapshot carries no learning goals, so none break ties here.
    const weakest = snapshot?.weakestSkill ?? null;
    const score = weakest
      ? snapshot?.skills.find((skill) => skill.skill === weakest)?.score
      : null;
    const context: StudentAiContextSummary = {
      learningGoals: [],
      deviceAvailability: [],
      weakestSkill:
        weakest && score != null
          ? { name: weakest, percent: Math.round(score * 100) }
          : null,
      activeWeaknesses: [],
      lastMentorFeedback: null,
    };
    const { recommendedScenario } = recommendScenario(
      context,
      localized,
      sessionsQuery.data?.items ?? [],
    );
    return [
      recommendedScenario,
      ...localized.filter((s) => s.id !== recommendedScenario.id),
    ];
  }, [isVi, sessionsQuery.data?.items, snapshot]);

  const listeningLevel = listeningLevelFor({
    skillLevels: snapshot?.skills,
    placementEvidence: snapshot?.placementEvidence,
    placementLevel: snapshot?.placement?.currentLevel,
  });
  const listeningVideos = useMemo(
    () =>
      pickListeningVideos(
        videosQuery.data ?? [],
        listeningLevel,
        resultsQuery.data,
      ),
    [listeningLevel, resultsQuery.data, videosQuery.data],
  );

  return {
    speakingScenarios,
    listeningVideos,
    listeningLevel,
    ready:
      Boolean(snapshot) &&
      !sessionsQuery.isPending &&
      !videosQuery.isPending &&
      !resultsQuery.isPending,
  };
}
