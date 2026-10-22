import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Layers, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { LEARNING_GOAL_PRESETS } from "@/features/student/constants";
import { placementApi } from "@/features/student/placement/api/placementApi";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { AiPracticeHubView } from "../components/AiPracticeHubView";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import { AiSkillDrillView } from "../components/AiSkillDrillView";
import { AiSkillWorkoutView } from "../components/AiSkillWorkoutView";
import { useAiRoleplaySession } from "../hooks/useAiRoleplaySession";
import type {
  AiWorkoutQuestion,
  PracticeCategory,
  SkillFocus,
  StudentAiContextSummary,
} from "../types";

export default function AiPracticePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get(
    "category",
  ) as PracticeCategory | null;
  const focusParam = searchParams.get("focus");
  const activeSkillFocus: SkillFocus | null =
    focusParam === "grammar-vocabulary" || focusParam === "listening-reading"
      ? focusParam
      : null;

  // Roleplay Session Hook
  const {
    currentSession,
    selectedScenario,
    turns,
    isLoadingSession,
    isSendingTurn,
    sessionError,
    startSession,
    sendTurn,
    resetSession,
  } = useAiRoleplaySession();

  // Workout state
  const [workoutQuestions, setWorkoutQuestions] = useState<AiWorkoutQuestion[]>(
    [],
  );
  const [isGeneratingWorkout, setIsGeneratingWorkout] = useState(false);

  // 1. Fetch student's AI personalization context from backend
  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    staleTime: 5 * 60 * 1000,
  });

  // 2. Fetch Skill Areas list for Skill-by-Skill mode
  const skillAreasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: placementApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });

  const contextSummary: StudentAiContextSummary = useMemo(() => {
    if (contextQuery.data) return contextQuery.data;
    return {
      effectiveCefrLevel: "A2",
      effectiveCourseLevel: "Elementary",
      learningGoals: [LEARNING_GOAL_PRESETS[0], LEARNING_GOAL_PRESETS[2]],
      deviceAvailability: ["Laptop"],
      weakestSkill: { id: 1, name: "Listening", percent: 48 },
      activeWeaknesses: [
        "Pay attention to past simple verb forms when narrating events",
        "Catch key words in daily conversations",
      ],
      lastMentorFeedback: null,
    };
  }, [contextQuery.data]);

  // 3. Generate quiz workout targeting weaknesses
  const handleGenerateWorkout = useCallback(async () => {
    setIsGeneratingWorkout(true);
    try {
      const questions = await aiPracticeApi.generateSkillWorkout(
        contextSummary.weakestSkill?.id,
      );
      setWorkoutQuestions(questions);
    } catch (err) {
      toast.error(
        getApiErrorMessage(
          err,
          "Could not generate quiz workout. Please try again.",
        ),
      );
    } finally {
      setIsGeneratingWorkout(false);
    }
  }, [contextSummary.weakestSkill]);

  // Auto-generate questions when accessing workout mode via URL
  useEffect(() => {
    if (activeCategory !== "workout" || workoutQuestions.length > 0) return;
    let ignore = false;
    aiPracticeApi
      .generateSkillWorkout(contextSummary.weakestSkill?.id)
      .then((questions) => {
        if (!ignore) {
          setWorkoutQuestions(questions);
        }
      })
      .catch((err) => {
        if (!ignore) {
          toast.error(
            getApiErrorMessage(err, "Could not generate quiz workout."),
          );
        }
      });
    return () => {
      ignore = true;
    };
  }, [
    activeCategory,
    workoutQuestions.length,
    contextSummary.weakestSkill?.id,
  ]);

  const handleSelectCategory = (
    category: PracticeCategory,
    options?: { skillFocus?: SkillFocus },
  ) => {
    const nextParams = new URLSearchParams({ category });
    if (options?.skillFocus) {
      nextParams.set("focus", options.skillFocus);
    }
    setSearchParams(nextParams);
    if (category === "workout" && workoutQuestions.length === 0) {
      handleGenerateWorkout();
    }
  };

  const handleBackToHub = () => {
    setSearchParams({});
  };

  // Hub screen when no category selected
  if (!activeCategory) {
    return (
      <AiPracticeHubView
        context={contextSummary}
        hasContext={Boolean(contextQuery.data)}
        isContextLoading={contextQuery.isLoading}
        onSelectCategory={handleSelectCategory}
      />
    );
  }

  // Category 1: AI Speaking (Roleplay Workspace)
  if (activeCategory === "roleplay") {
    return (
      <AiRoleplayWorkspace
        context={contextSummary}
        session={currentSession}
        selectedScenario={selectedScenario}
        turns={turns}
        isLoadingSession={isLoadingSession}
        isSendingTurn={isSendingTurn}
        sessionError={sessionError}
        onStartSession={startSession}
        onSendTurn={sendTurn}
        onResetSession={resetSession}
        onBackToHub={handleBackToHub}
      />
    );
  }

  // Categories 2 & 3: Workout & Skill Drill
  const categoryMeta: Record<
    "workout" | "skill-drill",
    { title: string; subtitle: string; icon: typeof Target }
  > = {
    workout: {
      title: "Targeted Weakness Workout",
      subtitle: "Targeted Workout",
      icon: Target,
    },
    "skill-drill": {
      title: "Skill-Focused Training",
      subtitle: "Skill-by-Skill Lab",
      icon: Layers,
    },
  };

  const focusedSkillMeta =
    activeSkillFocus === "grammar-vocabulary"
      ? {
          title: "Grammar & Vocabulary",
          subtitle: "Skill-by-Skill Lab",
          icon: Layers,
        }
      : activeSkillFocus === "listening-reading"
        ? {
            title: "Listening & Reading",
            subtitle: "Skill-by-Skill Lab",
            icon: Layers,
          }
        : null;

  const currentMeta =
    activeCategory === "skill-drill" && focusedSkillMeta
      ? focusedSkillMeta
      : categoryMeta[activeCategory];
  const CategoryIcon = currentMeta.icon;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* Top Header for Workout / Skill Drill */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-4 sm:px-6 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={handleBackToHub}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer"
          >
            All Practice Modes
          </Button>
          <div className="h-4 w-px bg-line max-sm:hidden" />
          <div className="flex items-center gap-2 min-w-0 max-sm:hidden">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-50 text-brand-800">
              <CategoryIcon size={14} />
            </span>
            <span className="truncate text-xs font-extrabold text-brand-950">
              {currentMeta.title}
            </span>
            <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
              {currentMeta.subtitle}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-bold text-brand-900 border border-brand-100">
            {contextSummary.effectiveCefrLevel} (
            {contextSummary.effectiveCourseLevel})
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {activeCategory === "workout" && (
          <AiSkillWorkoutView
            context={contextSummary}
            questions={workoutQuestions}
            isGenerating={isGeneratingWorkout}
            onRegenerate={handleGenerateWorkout}
          />
        )}

        {activeCategory === "skill-drill" && (
          <AiSkillDrillView
            context={contextSummary}
            skillAreas={skillAreasQuery.data ?? []}
            isLoadingSkills={skillAreasQuery.isLoading}
            initialFocus={activeSkillFocus}
          />
        )}
      </main>
    </div>
  );
}
