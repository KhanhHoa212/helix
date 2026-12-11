import { useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { AiPracticeHubView } from "../components/AiPracticeHubView";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import { ListeningQuizWorkspace } from "../components/listening/ListeningQuizWorkspace";
import { ListeningDictationWorkspace } from "../components/listening/ListeningDictationWorkspace";
import {
  ListeningLobbyView,
  type ListeningMode,
} from "../components/listening/ListeningLobbyView";
import type { ListeningAnswer } from "../components/listening/listeningProgress";
import { useAiRoleplaySession } from "../hooks/useAiRoleplaySession";
import { isFreeChat } from "../data/freeChat";
import type {
  PracticeCategory,
  StudentAiContextSummary,
  ListeningDictation,
  ListeningQuiz,
} from "../types";

/** Written practice has one page of its own. The old addresses of it still work. */
const selfStudyReview = (fromSessionId: string | number | null) => {
  const params = new URLSearchParams({ review: "1" });
  if (fromSessionId) params.set("fromSessionId", String(fromSessionId));
  return `/student/self-study?${params}`;
};

export default function AiPracticePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get(
    "category",
  ) as PracticeCategory | null;
  const requestedCategory = searchParams.get("category");
  // The speaking lobby opens on the free speaking tab when asked (leaving a free speaking conversation returns there).
  const lobbyTab = searchParams.get("tab") === "free" ? "free" : undefined;

  // The listening quiz the student opened, and where they stopped last time when they continue one.
  const [listeningQuiz, setListeningQuiz] = useState<{
    quiz: ListeningQuiz;
    resume: { answers: Record<string, ListeningAnswer>; index: number } | null;
  } | null>(null);
  // The dictation the student opened (listening in dictation mode).
  const [listeningDictation, setListeningDictation] =
    useState<ListeningDictation | null>(null);
  // Listening has two modes: a quiz about the video, or a dictation of its sentences. Kept in the address so
  // coming back from a video returns to the same mode.
  const listeningMode: ListeningMode =
    searchParams.get("mode") === "dictation" ? "dictation" : "quiz";
  const setListeningMode = (mode: ListeningMode) => {
    const next = new URLSearchParams({ category: "listening" });
    if (mode === "dictation") next.set("mode", "dictation");
    setSearchParams(next, { replace: true });
  };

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

  const contextQuery = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
    // Streak / week days change every time a call is started elsewhere in the app, so never serve a cached copy
    // when the student comes back to the Hub.
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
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

  const handleSelectCategory = (category: PracticeCategory) =>
    setSearchParams(new URLSearchParams({ category }));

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
        onNavigateToWorkout={(sessionId) =>
          navigate(selfStudyReview(sessionId))
        }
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
    if (listeningDictation) {
      return (
        <ListeningDictationWorkspace
          key={listeningDictation.token}
          dictation={listeningDictation}
          onBackToLobby={() => setListeningDictation(null)}
          onNewDictation={setListeningDictation}
        />
      );
    }
    if (listeningQuiz) {
      return (
        <ListeningQuizWorkspace
          key={listeningQuiz.quiz.quizToken}
          quiz={listeningQuiz.quiz}
          resume={listeningQuiz.resume}
          onBackToLobby={() => setListeningQuiz(null)}
          onNewQuiz={(quiz) => setListeningQuiz({ quiz, resume: null })}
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
            mode={listeningMode}
            onModeChange={setListeningMode}
            onOpen={(quiz, resume) => setListeningQuiz({ quiz, resume })}
            onOpenDictation={setListeningDictation}
          />
        </main>
      </div>
    );
  }

  if (requestedCategory === "workout") {
    return (
      <Navigate
        to={selfStudyReview(searchParams.get("fromSessionId"))}
        replace
      />
    );
  }

  if (requestedCategory === "skill-drill") {
    return <Navigate to="/student/self-study" replace />;
  }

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
