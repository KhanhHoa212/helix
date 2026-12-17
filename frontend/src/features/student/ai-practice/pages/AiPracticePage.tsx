import { useEffect, useMemo, useRef, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { AiPracticeHubView } from "../components/AiPracticeHubView";
import { AiRoleplayWorkspace } from "../components/AiRoleplayWorkspace";
import type { LobbyTab } from "../components/AiTopicLobby";
import { ListeningQuizWorkspace } from "../components/listening/ListeningQuizWorkspace";
import { ListeningDictationWorkspace } from "../components/listening/ListeningDictationWorkspace";
import { ListeningLobbyView } from "../components/listening/ListeningLobbyView";
import type { ListeningAnswer } from "../components/listening/listeningProgress";
import { useAiRoleplaySession } from "../hooks/useAiRoleplaySession";
import { isFreeChat } from "../data/freeChat";
import { DEFAULT_SCENARIOS, getLocalizedScenario } from "../data/scenarios";
import type {
  AiScenarioPreset,
  ListeningQuiz,
  ListeningVideo,
  PracticeCategory,
  StudentAiContextSummary,
  ListeningDictation,
} from "../types";

/** Written practice has one page of its own. The old addresses of it still work. */
const selfStudyReview = (fromSessionId: string | number | null) => {
  const params = new URLSearchParams({ review: "1" });
  if (fromSessionId) params.set("fromSessionId", String(fromSessionId));
  return `/student/self-study?${params}`;
};

export default function AiPracticePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get(
    "category",
  ) as PracticeCategory | null;
  const requestedCategory = searchParams.get("category");
  // The speaking lobby's tab lives in the address, so Back and a reload come back to it (leaving a free speaking
  // conversation returns to the free tab).
  const tabParam = searchParams.get("tab");
  const lobbyTab: LobbyTab =
    tabParam === "free" || tabParam === "history" ? tabParam : "topics";
  const handleLobbyTabChange = (tab: LobbyTab) => {
    const next = new URLSearchParams({ category: "roleplay" });
    if (tab !== "topics") next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  // The listening quiz the student opened, and where they stopped last time when they continue one.
  const [listeningQuiz, setListeningQuiz] = useState<{
    quiz: ListeningQuiz;
    resume: { answers: Record<string, ListeningAnswer>; index: number } | null;
  } | null>(null);
  // The dictation the student opened (listening in dictation mode).
  const [listeningDictation, setListeningDictation] =
    useState<ListeningDictation | null>(null);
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
    clearSession,
    callState,
    isExtendingCall,
    extendCall,
  } = useAiRoleplaySession();

  // The Hub, Listening and Speaking share this route. Leaving Speaking also
  // happens through the app navigation and browser Back.
  useEffect(() => {
    if (activeCategory !== "roleplay") clearSession();
  }, [activeCategory, clearSession]);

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
      learningGoals: [],
      deviceAvailability: [],
      weakestSkill: null,
      activeWeaknesses: [],
      lastMentorFeedback: null,
    };
  }, [contextQuery.data]);

  const handleSelectCategory = (category: PracticeCategory) =>
    setSearchParams(new URLSearchParams({ category }));

  const handleQuickStartScenario = (scenario: AiScenarioPreset) => {
    setSearchParams(new URLSearchParams({ category: "roleplay" }));
    void startSession(scenario);
  };

  const handleQuickOpenVideo = (video: ListeningVideo) => {
    setSearchParams(
      new URLSearchParams({ category: "listening", video: video.videoId }),
    );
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

  // The overview's speaking step asks for one topic (navigation state, never the address): the call starts once, as from the Hub's
  // plan card, and the request is dropped by replacing the entry, so Back or a reload never starts a second call.
  const location = useLocation();
  const requestedScenarioId = (
    location.state as { startScenarioId?: unknown } | null
  )?.startScenarioId;
  const handledRequest = useRef<string | null>(null);
  useEffect(() => {
    if (
      typeof requestedScenarioId !== "string" ||
      handledRequest.current === location.key
    )
      return;
    handledRequest.current = location.key;
    setSearchParams(new URLSearchParams({ category: "roleplay" }), {
      replace: true,
    });
    const preset = DEFAULT_SCENARIOS.find((s) => s.id === requestedScenarioId);
    if (!preset || currentSession) return;
    void startSession(
      getLocalizedScenario(preset, i18n.language.startsWith("vi")),
    ).catch(() => undefined);
  }, [
    currentSession,
    i18n.language,
    location.key,
    requestedScenarioId,
    setSearchParams,
    startSession,
  ]);

  // Category 1: AI Speaking (Roleplay Workspace)
  if (activeCategory === "roleplay") {
    return (
      <AiRoleplayWorkspace
        context={contextQuery.data ?? null}
        contextError={contextQuery.isError}
        onRetryContext={() => void contextQuery.refetch()}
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
        onLobbyTabChange={handleLobbyTabChange}
        onResetSession={resetSession}
        onCompleteSession={completeSession}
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
          key={listeningDictation.dictationId}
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
        />
      );
    }

    return (
      <div className="h-full bg-canvas">
        <ListeningLobbyView
          onOpen={(quiz, resume) => setListeningQuiz({ quiz, resume })}
          onOpenDictation={setListeningDictation}
          onBackToHub={handleBackToHub}
          backToHubLabel={t("studentHome:practice.backToHub")}
        />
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
    return <Navigate to="/student/learning" replace />;
  }

  return (
    <AiPracticeHubView
      context={contextSummary}
      hasContext={Boolean(contextQuery.data)}
      // While a retry is running the hub shows loading, not the old error.
      isContextError={contextQuery.isError && !contextQuery.isFetching}
      onRetryContext={() => void contextQuery.refetch()}
      onSelectCategory={handleSelectCategory}
      onOpenFreeChat={() =>
        setSearchParams(
          new URLSearchParams({ category: "roleplay", tab: "free" }),
        )
      }
      onQuickStartScenario={handleQuickStartScenario}
      onQuickOpenVideo={handleQuickOpenVideo}
    />
  );
}
