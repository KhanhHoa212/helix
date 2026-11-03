import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { aiPracticeApi } from "../api/aiPracticeApi";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiScenarioPreset,
  AiSessionSummary,
} from "../types";

export function useAiRoleplaySession() {
  const queryClient = useQueryClient();
  const [currentSession, setCurrentSession] =
    useState<AiPracticeSession | null>(null);
  const [selectedScenario, setSelectedScenario] =
    useState<AiScenarioPreset | null>(null);
  const [turns, setTurns] = useState<AiConversationTurn[]>([]);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [isSendingTurn, setIsSendingTurn] = useState(false);
  const [isCompletingSession, setIsCompletingSession] = useState(false);
  const [sessionSummary, setSessionSummary] = useState<AiSessionSummary | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const localAudioUrlsRef = useRef<Set<string>>(new Set());

  const releaseLocalAudioUrls = useCallback(() => {
    localAudioUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    localAudioUrlsRef.current.clear();
  }, []);

  useEffect(() => releaseLocalAudioUrls, [releaseLocalAudioUrls]);

  const createLocalAudioUrl = useCallback((blob?: Blob) => {
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    localAudioUrlsRef.current.add(url);
    return url;
  }, []);

  const releaseLocalAudioUrl = useCallback((url: string | null) => {
    if (!url) return;
    if (localAudioUrlsRef.current.delete(url)) {
      URL.revokeObjectURL(url);
    }
  }, []);

  const startSession = useCallback(
    async (
      scenario: AiScenarioPreset,
      options?: { forceNew?: boolean },
    ) => {
      if (isLoadingSession) return;
      setIsLoadingSession(true);
      setSessionError(null);

      try {
        const session = await aiPracticeApi.startSession({
          scenarioId: scenario.id,
          scenarioTitle: scenario.title,
          aiRole: scenario.aiRole,
          cefrLevel: scenario.cefrLevel,
          targetSkillName: scenario.targetSkill,
          openingPrompt: scenario.openingPrompt,
          suggestedStarters: scenario.suggestedStarters,
          forceNew: options?.forceNew,
        });

        releaseLocalAudioUrls();
        setCurrentSession(session);
        setSelectedScenario(scenario);
        setTurns(session.turns || []);

        const isResumed =
          !options?.forceNew && (session.turns || []).length > 1;
        if (isResumed) {
          toast.info("Resumed your ongoing conversation.");
        }
      } catch (err) {
        const message = getApiErrorMessage(
          err,
          "Could not connect to AI Studio. Please try again.",
        );
        setSessionError(message);
        toast.error(message);
        throw err;
      } finally {
        setIsLoadingSession(false);
      }
    },
    [isLoadingSession, releaseLocalAudioUrls],
  );

  const sendTurn = useCallback(
    async (payload: {
      audioBlob?: Blob;
      fileName?: string;
      text?: string;
      retryOfTurnId?: number;
    }) => {
      if (!currentSession) {
        throw new Error("No active session");
      }
      if (isSendingTurn) return;

      setIsSendingTurn(true);

      const localAudioUrl = createLocalAudioUrl(payload.audioBlob);
      const pendingTurnId = `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const pendingTurn: AiConversationTurn = {
        id: pendingTurnId,
        role: "user",
        content: payload.text?.trim() ?? "",
        createdAt: new Date().toISOString(),
        audioUrl: localAudioUrl,
        feedback: null,
        retryOfTurnId: payload.retryOfTurnId,
        isPending: true,
      };

      if (payload.audioBlob || pendingTurn.content) {
        setTurns((prev) => [...prev, pendingTurn]);
      }

      try {
        const newTurns = await aiPracticeApi.sendTurn(currentSession.id, payload);
        const userTurnIndex = newTurns.findIndex((turn) => turn.role === "user");

        if (localAudioUrl && userTurnIndex < 0) {
          releaseLocalAudioUrl(localAudioUrl);
        }

        const turnsWithLocalAudio =
          localAudioUrl && userTurnIndex >= 0
            ? newTurns.map((turn, index) =>
                index === userTurnIndex
                  ? { ...turn, audioUrl: localAudioUrl, isPending: false }
                  : turn,
              )
            : newTurns;

        setTurns((prev) => [
          ...prev.filter((turn) => turn.id !== pendingTurnId),
          ...turnsWithLocalAudio,
        ]);
        queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] });
      } catch (err) {
        setTurns((prev) => prev.filter((turn) => turn.id !== pendingTurnId));
        releaseLocalAudioUrl(localAudioUrl);

        const message = getApiErrorMessage(
          err,
          "Could not send reply to AI. Please try again.",
        );
        toast.error(message);
        throw err;
      } finally {
        setIsSendingTurn(false);
      }
    },
    [
      createLocalAudioUrl,
      currentSession,
      isSendingTurn,
      queryClient,
      releaseLocalAudioUrl,
    ],
  );

  const resetSession = useCallback(async () => {
    if (!selectedScenario) return;
    setSessionSummary(null);
    await startSession(selectedScenario, { forceNew: true });
  }, [selectedScenario, startSession]);

  const completeSession = useCallback(async () => {
    if (!currentSession) return null;
    setIsCompletingSession(true);
    try {
      const summary = await aiPracticeApi.completeSession(currentSession.id);
      setSessionSummary(summary);
      queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] });
      return summary;
    } catch (err) {
      const message = getApiErrorMessage(
        err,
        "Failed to complete practice session. Please try again.",
      );
      toast.error(message);
      throw err;
    } finally {
      setIsCompletingSession(false);
    }
  }, [currentSession, queryClient]);

  const clearSessionSummary = useCallback(() => {
    setSessionSummary(null);
  }, []);

  const clearSession = useCallback(() => {
    releaseLocalAudioUrls();
    setCurrentSession(null);
    setSelectedScenario(null);
    setTurns([]);
    setSessionSummary(null);
    setSessionError(null);
  }, [releaseLocalAudioUrls]);

  const hasUserTurns = turns.some((t) => t.role === "user");

  return {
    currentSession,
    currentSessionId: currentSession?.id ?? null,
    selectedScenario,
    turns,
    isLoadingSession,
    isSendingTurn,
    isCompletingSession,
    sessionSummary,
    sessionError,
    hasUserTurns,
    startSession,
    sendTurn,
    resetSession,
    completeSession,
    clearSessionSummary,
    clearSession,
    clearError: () => setSessionError(null),
  };
}
