import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { findScenario } from "../data/freeChat";
import type {
  AiCallState,
  AiConversationTurn,
  AiPracticeSession,
  AiScenarioPreset,
  AiSessionSummary,
} from "../types";

/** The call a start or restart opened, and whether it is a conversation picked up again rather than a new one. */
export interface StartedSession {
  session: AiPracticeSession;
  isResumed: boolean;
}

export function useAiRoleplaySession() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [currentSession, setCurrentSession] =
    useState<AiPracticeSession | null>(null);
  const [selectedScenario, setSelectedScenario] =
    useState<AiScenarioPreset | null>(null);
  const [turns, setTurns] = useState<AiConversationTurn[]>([]);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [isSendingTurn, setIsSendingTurn] = useState(false);
  const [isCompletingSession, setIsCompletingSession] = useState(false);
  const [sessionSummary, setSessionSummary] = useState<AiSessionSummary | null>(
    null,
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [callState, setCallState] = useState<AiCallState | null>(null);
  const [isExtendingCall, setIsExtendingCall] = useState(false);
  const busy =
    isLoadingSession || isSendingTurn || isCompletingSession || isExtendingCall;
  const localAudioUrlsRef = useRef<Set<string>>(new Set());
  // Ignore callbacks from a request that outlived its call (including Back to the Hub).
  const version = useRef(0);
  const completingRef = useRef(false);
  const refreshHistory = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["ai-practice", "sessions"],
    });
  }, [queryClient]);

  const releaseLocalAudioUrls = useCallback(() => {
    localAudioUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    localAudioUrlsRef.current.clear();
  }, []);

  useEffect(
    () => () => {
      version.current++;
      releaseLocalAudioUrls();
    },
    [releaseLocalAudioUrls],
  );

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
    ): Promise<StartedSession | null> => {
      if (busy) return null;
      const request = ++version.current;
      setIsLoadingSession(true);
      setSessionError(null);

      try {
        const session = await aiPracticeApi.startSession({
          scenarioId: scenario.id,
          // The partner is briefed in English; every screen shows the title in the UI language by scenario id (scenarioDisplayTitle).
          scenarioTitle: findScenario(scenario.id)?.title ?? scenario.title,
          aiRole: scenario.aiRole,
          openingPrompt: scenario.openingPrompt,
          suggestedStarters: scenario.suggestedStarters,
          forceNew: options?.forceNew,
          objectives: scenario.objectives,
        });

        refreshHistory();
        if (version.current !== request) return null;
        releaseLocalAudioUrls();
        setSessionSummary(null);
        setCurrentSession(session);
        setSelectedScenario(scenario);
        setTurns(session.turns || []);
        setCallState(session.callState ?? null);
        // A started call counts as a study day, so the Hub's streak / week must refetch.
        queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] });

        const isResumed =
          !options?.forceNew && (session.turns || []).length > 1;
        if (isResumed) {
          toast.info(t("studentHome:call.resumed"));
        }
        return { session, isResumed };
      } catch (err) {
        if (version.current !== request) return null;
        const message = getApiErrorMessage(
          err,
          "Could not connect to AI Studio. Please try again.",
        );
        setSessionError(message);
        toast.error(message);
        return null;
      } finally {
        if (version.current === request) setIsLoadingSession(false);
      }
    },
    [t, busy, queryClient, refreshHistory, releaseLocalAudioUrls],
  );

  const sendTurn = useCallback(
    async (payload: {
      audioBlob?: Blob;
      fileName?: string;
      text?: string;
      usedHint?: boolean;
    }) => {
      if (!currentSession) {
        throw new Error("No active session");
      }
      if (busy || sessionSummary) return;
      const request = version.current;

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
        isPending: true,
      };

      if (payload.audioBlob || pendingTurn.content) {
        setTurns((prev) => [...prev, pendingTurn]);
      }

      // The reply arrives (and is spoken) before the feedback is written and saved: show it as a
      // provisional AI turn, then swap in the saved turns, marked as already spoken.
      const provisionalTurnId = `stream-${pendingTurnId}`;
      let streamedReply = false;

      try {
        const savedTurns = await aiPracticeApi.sendTurnStream(
          currentSession.id,
          payload,
          (preview) => {
            if (version.current !== request) return;
            streamedReply = true;
            const transcript = preview.transcript.trim();
            setTurns((prev) => [
              ...prev.map((turn) =>
                turn.id === pendingTurnId && transcript
                  ? { ...turn, content: transcript }
                  : turn,
              ),
              {
                id: provisionalTurnId,
                role: "assistant",
                content: preview.text,
                createdAt: new Date().toISOString(),
                isProvisional: true,
              },
            ]);
          },
        );
        refreshHistory();
        if (version.current !== request) return;
        const newTurns = streamedReply
          ? savedTurns.map((turn) =>
              turn.role === "assistant"
                ? { ...turn, streamedFrom: provisionalTurnId }
                : turn,
            )
          : savedTurns;
        const userTurnIndex = newTurns.findIndex(
          (turn) => turn.role === "user",
        );
        const latestCallState = newTurns.find(
          (turn) => turn.callState,
        )?.callState;
        if (latestCallState) setCallState(latestCallState);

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
          ...prev.filter(
            (turn) =>
              turn.id !== pendingTurnId && turn.id !== provisionalTurnId,
          ),
          ...turnsWithLocalAudio,
        ]);
      } catch (err) {
        if (version.current !== request) return;
        setTurns((prev) =>
          prev.filter(
            (turn) =>
              turn.id !== pendingTurnId && turn.id !== provisionalTurnId,
          ),
        );
        releaseLocalAudioUrl(localAudioUrl);

        const message = getApiErrorMessage(
          err,
          "Could not send reply to AI. Please try again.",
        );
        toast.error(message);
        throw err;
      } finally {
        if (version.current === request) setIsSendingTurn(false);
      }
    },
    [
      createLocalAudioUrl,
      currentSession,
      busy,
      sessionSummary,
      refreshHistory,
      releaseLocalAudioUrl,
    ],
  );

  const resetSession = useCallback(async (): Promise<StartedSession | null> => {
    if (!selectedScenario) return null;
    return startSession(selectedScenario, { forceNew: true });
  }, [selectedScenario, startSession]);

  const completeSession = useCallback(async () => {
    if (!currentSession || busy || completingRef.current || sessionSummary)
      return null;
    completingRef.current = true;
    const request = version.current;
    setIsCompletingSession(true);
    try {
      const summary = await aiPracticeApi.completeSession(currentSession.id);

      refreshHistory();
      void queryClient.invalidateQueries({
        queryKey: ["ai-practice", "session-detail", currentSession.id],
      });
      queryClient.invalidateQueries({ queryKey: ["ai-practice", "context"] });
      queryClient.invalidateQueries({ queryKey: ["self-study", "daily-plan"] });
      if (version.current !== request) return null;

      // Pronunciation (GOP) is scored in the background after each turn; the server waits for it
      // before completing, so pull the final feedback into the turns the report renders.
      try {
        const detail = await aiPracticeApi.getSessionDetail(currentSession.id);
        if (version.current !== request) return null;
        const feedbackById = new Map(
          detail.turns.map((turn) => [turn.id, turn.feedback]),
        );
        setTurns((prev) =>
          prev.map((turn) =>
            feedbackById.has(turn.id)
              ? {
                  ...turn,
                  feedback: feedbackById.get(turn.id) ?? turn.feedback,
                }
              : turn,
          ),
        );
      } catch {
        // Report still works with the feedback we already have.
      }

      if (version.current !== request) return null;
      setSessionSummary(summary);
      return summary;
    } catch (err) {
      if (version.current !== request) return null;
      const message = getApiErrorMessage(
        err,
        "Failed to complete practice session. Please try again.",
      );
      toast.error(message);
      return null;
    } finally {
      if (version.current === request) {
        completingRef.current = false;
        setIsCompletingSession(false);
      }
    }
  }, [currentSession, queryClient, refreshHistory, busy, sessionSummary]);

  /** "Keep talking": reopen a call that reached its natural end (once per call). */
  const extendCall = useCallback(async () => {
    if (!currentSession || busy || sessionSummary) return null;
    const request = version.current;
    setIsExtendingCall(true);
    try {
      const state = await aiPracticeApi.extendSession(currentSession.id);
      refreshHistory();
      if (version.current !== request) return null;
      setCallState(state);
      return state;
    } catch (err) {
      if (version.current !== request) return null;
      toast.error(
        getApiErrorMessage(
          err,
          "Could not continue the call. Please try again.",
        ),
      );
      return null;
    } finally {
      if (version.current === request) setIsExtendingCall(false);
    }
  }, [currentSession, busy, sessionSummary, refreshHistory]);

  const clearSession = useCallback(() => {
    version.current++;
    completingRef.current = false;
    setIsLoadingSession(false);
    setIsSendingTurn(false);
    setIsCompletingSession(false);
    setIsExtendingCall(false);
    releaseLocalAudioUrls();
    setCurrentSession(null);
    setSelectedScenario(null);
    setTurns([]);
    setSessionSummary(null);
    setSessionError(null);
    setCallState(null);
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
    callState,
    isExtendingCall,
    extendCall,
    startSession,
    sendTurn,
    resetSession,
    completeSession,
    clearSession,
    clearError: () => setSessionError(null),
  };
}
