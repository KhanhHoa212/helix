import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Layers, Target } from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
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
import { isFreeChat } from "../data/freeChat";
import type {
  AiWorkoutQuestion,
  PracticeCategory,
  SkillFocus,
  StudentAiContextSummary,
  WorkoutMode,
  ListeningQuiz,
} from "../types";

export default function AiPracticePage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get(
    "category",
  ) as PracticeCategory | null;
  const focusParam = searchParams.get("focus");
  // The speaking lobby opens on the free speaking tab when asked (leaving a free speaking conversation returns there).
  const lobbyTab = searchParams.get("tab") === "free" ? "free" : undefined;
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
    // Someone who just left a free speaking conversation comes back to its tab, not the topic list.
    const wasFreeChat = isFreeChat(selectedScenario?.id);
    clearSession();
    const next = new URLSearchParams({ category: "roleplay" });
    if (wasFreeChat) next.set("tab", "free");
    setSearchParams(next);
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
        lobbyTab={lobbyTab}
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

  if (activeCategory === "dictation-game") {
    return <Navigate to="/student/games" replace />;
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
            {t("studentHome:practice.backToHub")}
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

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* Top Header for Workout / Skill Drill with quick mode switch */}
      <header className="flex h-15 sm:h-16 shrink-0 items-center justify-between border-b border-[var(--blue-100)] bg-white px-4 sm:px-8 shadow-2xs backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={fromSessionId ? handleExitToSpeakingHub : handleBackToHub}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer rounded-xl text-xs sm:text-sm"
          >
            {fromSessionId
              ? t("studentHome:practice.backToSpeaking")
              : t("studentHome:practice.backToHub")}
          </Button>

          <div className="h-5 w-px bg-slate-200 max-sm:hidden" />

          {/* Quick Switcher between Weakness Workout & Skill Drill */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200/80 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                if (activeCategory !== "workout") {
                  const nextParams = new URLSearchParams(searchParams);
                  nextParams.set("category", "workout");
                  setSearchParams(nextParams);
                }
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer",
                activeCategory === "workout"
                  ? "bg-white text-brand-950 shadow-xs font-extrabold ring-1 ring-slate-900/5"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
              )}
            >
              <Target
                size={13}
                className={
                  activeCategory === "workout"
                    ? "text-brand-600"
                    : "text-slate-500"
                }
                aria-hidden
              />
              <span>{t("studentHome:practice.targetedWorkout")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeCategory !== "skill-drill") {
                  const nextParams = new URLSearchParams(searchParams);
                  nextParams.set("category", "skill-drill");
                  if (!nextParams.has("focus")) {
                    nextParams.set("focus", "grammar-vocabulary");
                  }
                  setSearchParams(nextParams);
                }
              }}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer",
                activeCategory === "skill-drill"
                  ? "bg-white text-indigo-950 shadow-xs font-extrabold ring-1 ring-slate-900/5"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/50",
              )}
            >
              <Layers
                size={13}
                className={
                  activeCategory === "skill-drill"
                    ? "text-indigo-600"
                    : "text-slate-500"
                }
                aria-hidden
              />
              <span>{t("studentHome:practice.skillLab")}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {statedLevel(contextSummary) && (
            <span className="rounded-full bg-brand-50 px-3.5 py-1 text-xs font-bold text-brand-900 border border-brand-200 shadow-2xs">
              {contextSummary.effectiveCefrLevel} (
              {contextSummary.effectiveCourseLevel})
            </span>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-y-auto bg-canvas">
        {activeCategory === "workout" && (
          <AiSkillWorkoutView
            context={contextSummary}
            questions={workoutQuestions}
            isGenerating={isGeneratingWorkout}
            currentMode={workoutMode}
            fromSessionId={fromSessionId}
            onBackToHub={handleBackToHub}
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
            onBackToHub={handleBackToHub}
          />
        )}
      </main>
    </div>
  );
}
