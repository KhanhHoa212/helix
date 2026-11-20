import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Layers, Target } from "lucide-react";
import { toast } from "sonner";
import DictationQuestLobbyPage from "@/features/student/dictation-practice/pages/DictationQuestLobbyPage";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { AiPracticeHubView } from "../components/AiPracticeHubView";
import { statedLevel } from "../utils/studentLevel";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import { AiSkillDrillView } from "../components/AiSkillDrillView";
import { AiSkillWorkoutView } from "../components/AiSkillWorkoutView";
import { ListeningQuizWorkspace } from "../components/listening/ListeningQuizWorkspace";
import { ListeningLobbyView } from "../components/listening/ListeningLobbyView";
import type { ListeningAnswer } from "../components/listening/listeningProgress";
import { useAiRoleplaySession } from "../hooks/useAiRoleplaySession";
import type {
  AiWorkoutQuestion,
  PracticeCategory,
  SkillFocus,
  StudentAiContextSummary,
  WorkoutMode,
  ListeningQuiz,
} from "../types";

export default function AiPracticePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get(
    "category",
  ) as PracticeCategory | null;
  const focusParam = searchParams.get("focus");
  const activeSkillFocus: SkillFocus | null =
    focusParam === "grammar-vocabulary" || focusParam === "listening-reading"
      ? focusParam
      : null;

  const fromSessionIdParam = searchParams.get("fromSessionId");
  const fromSessionId = fromSessionIdParam ? Number(fromSessionIdParam) : null;
  const modeParam = searchParams.get("mode") as WorkoutMode | null;
  const [workoutMode, setWorkoutMode] = useState<WorkoutMode>(
    modeParam || "adaptive_mix",
  );

  // The listening quiz the student opened, and where they stopped last time when they continue one.
  const [listeningQuiz, setListeningQuiz] = useState<{
    quiz: ListeningQuiz;
    resume: { answers: Record<string, ListeningAnswer>; index: number } | null;
  } | null>(null);

  // Roleplay Session Hook
  const {
    currentSession,
    selectedScenario,
    turns,
    isLoadingSession,
    isSendingTurn,
    isCompletingSession,
    sessionSummary,
    sessionError,
    startSession,
    sendTurn,
    resetSession,
    completeSession,
    clearSessionSummary,
    clearSession,
    callState,
    isExtendingCall,
    extendCall,
  } = useAiRoleplaySession();

  // Workout state
  const [workoutQuestions, setWorkoutQuestions] = useState<AiWorkoutQuestion[]>(
    [],
  );
  const [isGeneratingWorkout, setIsGeneratingWorkout] = useState(false);

  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    // Streak / week days change every time a call is started elsewhere in the app, so never serve a cached copy
    // when the student comes back to the Hub.
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const skillAreasQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: lookupsApi.skillAreas,
    staleTime: 10 * 60 * 1000,
  });

  const contextSummary: StudentAiContextSummary = useMemo(() => {
    if (contextQuery.data) return contextQuery.data;
    // Neutral stand-in while the real context loads (or if it fails): no invented skills or weaknesses.
    return {
      effectiveCefrLevel: "A1",
      effectiveCourseLevel: "Beginner",
      learningGoals: [],
      deviceAvailability: [],
      weakestSkill: null,
      activeWeaknesses: [],
      lastMentorFeedback: null,
    };
  }, [contextQuery.data]);

  const handleGenerateWorkout = useCallback(
    async (mode?: WorkoutMode, targetSessionId?: number) => {
      setIsGeneratingWorkout(true);
      try {
        const effectiveMode = mode ?? workoutMode;
        const effectiveSessionId =
          targetSessionId !== undefined ? targetSessionId : fromSessionId;

        const questions = await aiPracticeApi.generateMistakeWorkout({
          mode: effectiveMode,
          fromSessionId: effectiveSessionId ?? undefined,
        });
        setWorkoutQuestions(questions);
      } catch (err) {
        toast.error(
          getApiErrorMessage(
            err,
            "Could not generate workout questions. Please try again.",
          ),
        );
      } finally {
        setIsGeneratingWorkout(false);
      }
    },
    [fromSessionId, workoutMode],
  );

  // Auto-generate questions when accessing workout mode via URL
  useEffect(() => {
    if (activeCategory !== "workout" || workoutQuestions.length > 0) return;
    let ignore = false;
    aiPracticeApi
      .generateMistakeWorkout({
        mode: workoutMode,
        fromSessionId: fromSessionId ?? undefined,
      })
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
  }, [activeCategory, fromSessionId, workoutMode, workoutQuestions.length]);

  const handleNavigateToWorkout = (
    sessionId: number,
    mode: WorkoutMode = "adaptive_mix",
  ) => {
    setWorkoutMode(mode);
    setWorkoutQuestions([]);
    setSearchParams(
      new URLSearchParams({
        category: "workout",
        fromSessionId: String(sessionId),
        mode,
      }),
    );
    handleGenerateWorkout(mode, sessionId);
  };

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
    clearSession();
    setSearchParams({});
  };

  const handleExitToSpeakingHub = () => {
    clearSession();
    setSearchParams(new URLSearchParams({ category: "roleplay" }));
  };

  // Hub screen when no category selected
  if (!activeCategory) {
    return (
      <AiPracticeHubView
        context={contextSummary}
        hasContext={Boolean(contextQuery.data)}
        // While a retry is running the hub shows loading, not the old error.
        isContextError={contextQuery.isError && !contextQuery.isFetching}
        onRetryContext={() => void contextQuery.refetch()}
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
        isCompletingSession={isCompletingSession}
        sessionSummary={sessionSummary}
        sessionError={sessionError}
        onStartSession={startSession}
        onSendTurn={sendTurn}
        onResetSession={resetSession}
        onCompleteSession={completeSession}
        onClearSummary={clearSessionSummary}
        onNavigateToWorkout={handleNavigateToWorkout}
        onBackToHub={handleBackToHub}
        onExitToSpeakingHub={handleExitToSpeakingHub}
        callState={callState}
        isExtendingCall={isExtendingCall}
        onExtendCall={extendCall}
      />
    );
  }

  // Category 4: Word Quest Dictation & Meaning Recall Game
  if (activeCategory === "dictation-game") {
    return (
      <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
        <DictationQuestLobbyPage
          defaultCefr={contextSummary.effectiveCefrLevel}
          onBackToHub={handleBackToHub}
        />
      </div>
    );
  }

  // Category: Listening (AI quiz on YouTube videos)
  if (activeCategory === "listening") {
    if (listeningQuiz) {
      return (
        <ListeningQuizWorkspace
          key={listeningQuiz.quiz.quizToken}
          quiz={listeningQuiz.quiz}
          resume={listeningQuiz.resume}
          onBackToLobby={() => setListeningQuiz(null)}
        />
      );
    }

    return (
      <div className="flex h-full flex-col overflow-hidden bg-canvas">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-4 sm:px-6 shadow-2xs">
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={handleBackToHub}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer"
          >
            All Practice Modes
          </Button>
        </header>
        <main className="flex-1 min-h-0 overflow-hidden">
          <ListeningLobbyView
            onOpen={(quiz, resume) => setListeningQuiz({ quiz, resume })}
          />
        </main>
      </div>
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
          {fromSessionId ? (
            <Button
              variant="ghost"
              size="sm"
              icon={ArrowLeft}
              onClick={handleExitToSpeakingHub}
              className="font-bold text-ink hover:text-brand-900 cursor-pointer"
            >
              Speaking Hub
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              icon={ArrowLeft}
              onClick={handleBackToHub}
              className="font-bold text-ink hover:text-brand-900 cursor-pointer"
            >
              All Practice Modes
            </Button>
          )}
          {fromSessionId && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleBackToHub}
              className="font-medium text-xs text-ink-muted hover:text-ink cursor-pointer max-sm:hidden"
            >
              All Modes
            </Button>
          )}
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
          {statedLevel(contextSummary) && (
            <span className="rounded-full bg-brand-50 px-3 py-1 text-[11px] font-bold text-brand-900 border border-brand-100">
              {contextSummary.effectiveCefrLevel} (
              {contextSummary.effectiveCourseLevel})
            </span>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {activeCategory === "workout" && (
          <AiSkillWorkoutView
            context={contextSummary}
            questions={workoutQuestions}
            isGenerating={isGeneratingWorkout}
            currentMode={workoutMode}
            fromSessionId={fromSessionId}
            onChangeMode={(newMode) => {
              setWorkoutMode(newMode);
              const nextParams = new URLSearchParams(searchParams);
              nextParams.set("mode", newMode);
              setSearchParams(nextParams);
              setWorkoutQuestions([]);
              handleGenerateWorkout(newMode, fromSessionId ?? undefined);
            }}
            onClearSessionFilter={() => {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete("fromSessionId");
              setSearchParams(nextParams);
              setWorkoutQuestions([]);
              handleGenerateWorkout(workoutMode, undefined);
            }}
            onRegenerate={() =>
              handleGenerateWorkout(workoutMode, fromSessionId ?? undefined)
            }
            onSubmitResults={async (results) => {
              const res = await aiPracticeApi.submitWorkoutResults(results);
              queryClient.invalidateQueries({
                queryKey: ["ai-practice", "context"],
              });
              return res;
            }}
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
