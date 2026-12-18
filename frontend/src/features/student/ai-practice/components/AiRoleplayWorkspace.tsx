import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";
import { useAiSpeech } from "../hooks/useAiSpeech";
import { useAutoSpeakAiTurns } from "../hooks/useAutoSpeakAiTurns";
import type { StartedSession } from "../hooks/useAiRoleplaySession";
import { NOISY_ROOM_FLOOR, silenceMsForLevel } from "../hooks/voiceActivity";
import { getLocalizedScenario, getScenarioPersona } from "../data/scenarios";
import { NUDGE_PHRASES, nudgeStage, youCouldSay } from "../utils/nudge";
import { AiSpeakingHeader } from "./AiSpeakingHeader";
import {
  AiVoiceCallView,
  type CallHelper,
  type CallStatus,
  type SpeakingMode,
} from "./AiVoiceCallView";
import { FixItView } from "./FixItView";
import { CallTranscriptDrawer } from "./CallTranscriptDrawer";
import { AiSessionReportView } from "./AiSessionReportView";
import { AiTopicLobby, type LobbyTab } from "./AiTopicLobby";
import { AiContextPopover } from "./AiContextPopover";
import type {
  AiCallState,
  AiConversationTurn,
  AiPracticeSession,
  AiScenarioPreset,
  AiSessionSummary,
  StudentAiContextSummary,
  WorkoutMode,
} from "../types";

interface AiRoleplayWorkspaceProps {
  context: StudentAiContextSummary | null;
  session: AiPracticeSession | null;
  selectedScenario: AiScenarioPreset | null;
  turns: AiConversationTurn[];
  isLoadingSession: boolean;
  isSendingTurn: boolean;
  isCompletingSession?: boolean;
  sessionSummary?: AiSessionSummary | null;
  sessionError: string | null;
  onStartSession: (
    scenario: AiScenarioPreset,
    options?: { forceNew?: boolean },
  ) => Promise<StartedSession | null>;
  onSendTurn: (payload: {
    audioBlob?: Blob;
    fileName?: string;
    text?: string;
    usedHint?: boolean;
  }) => Promise<void>;
  /** The lobby's first tab when no call is open (the free chat tab when the learner came for it). */
  lobbyTab?: LobbyTab;
  /** Keeps the lobby's tab in the address. */
  onLobbyTabChange?: (tab: LobbyTab) => void;
  onResetSession: () => Promise<StartedSession | null>;
  onCompleteSession?: () => Promise<unknown>;
  contextError?: boolean;
  onRetryContext?: () => void;
  onNavigateToWorkout?: (sessionId: number, mode: WorkoutMode) => void;
  onExitToSpeakingHub?: () => void;
  onBackToHub: () => void;
  /** Mission goals and turn budget of the live call. */
  callState?: AiCallState | null;
  isExtendingCall?: boolean;
  onExtendCall?: () => Promise<unknown>;
}

const MODE_KEY = "helix-ai-speaking-mode";
const SUBTITLES_KEY = "helix-ai-subtitles";
const INTRO_KEY = "helix-ai-call-intro-seen";

/** Delay between the AI finishing and the mic opening, so the turn change feels natural. */
const MIC_OPEN_DELAY_MS = 350;
/** Hands-free: pause the call if nobody speaks for this long. */
const NO_SPEECH_TIMEOUT_MS = 25_000;
/** Offer a hint after this much silence on the learner's turn. */
const HINT_AFTER_SECONDS = 6;
/** Guided (beginner) mode offers it sooner. */
const GUIDED_HINT_AFTER_SECONDS = 3;
/**
 * Only a slow reply gets a "Just a moment..." so a long wait isn't dead silence. A normal
 * 1-2 s pause is what a real call sounds like, so most turns get no filler at all.
 */
const FILLER_DELAY_MS = 3000;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode / blocked storage: preference just isn't remembered.
  }
}

export function AiRoleplayWorkspace(props: AiRoleplayWorkspaceProps) {
  const [liveId, setLiveId] = useState<number | null>(null);
  if (!props.session && liveId !== null) setLiveId(null);

  // A new call gets its own recorder, retry buffer, hints and dialogs.
  return (
    <SpeakingSession
      key={props.session?.id ?? "lobby"}
      {...props}
      callLive={liveId === props.session?.id && !props.sessionSummary}
      onOpenCall={setLiveId}
    />
  );
}

function SpeakingSession({
  callLive,
  onOpenCall,
  contextError,
  onRetryContext,
  context,
  session,
  selectedScenario,
  turns,
  isLoadingSession,
  isSendingTurn,
  isCompletingSession = false,
  sessionSummary = null,
  sessionError,
  onStartSession,
  onSendTurn,
  lobbyTab,
  onLobbyTabChange,
  onResetSession,
  onCompleteSession,
  onNavigateToWorkout,
  onExitToSpeakingHub,
  onBackToHub,
  callState = null,
  isExtendingCall = false,
  onExtendCall,
}: AiRoleplayWorkspaceProps & {
  callLive: boolean;
  onOpenCall: (id: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith("vi");
  const [isChangingTopic, setIsChangingTopic] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [isTranscriptOpen, setIsTranscriptOpen] = useState(false);
  const [isFixItOpen, setIsFixItOpen] = useState(false);

  // "Fix it" items for the finished call (built on the server from this session's mistakes): the student says each
  // sentence again, corrected.
  const fixItSessionId =
    sessionSummary && !sessionSummary.isAbandoned
      ? sessionSummary.sessionId
      : null;
  const fixItQuery = useQuery({
    queryKey: ["ai-practice", "fix-it", fixItSessionId],
    queryFn: () => aiPracticeApi.getFixItItems(fixItSessionId!),
    enabled: fixItSessionId !== null,
    staleTime: Infinity,
  });
  const fixItItems = fixItQuery.data ?? [];
  const infoButtonRef = useRef<HTMLButtonElement>(null);

  // The call is held at the student's speaking level: the one the call started at, else the level the next call will start at.
  const cefrLevel = session?.cefrLevel || context?.speakingLevel;
  const isElementary = cefrLevel === "A1" || cefrLevel === "A2";
  // Same rule as the server: only a call held at A1 gets beginner help.
  const isGuided = cefrLevel === "A1";
  const persona = getScenarioPersona(selectedScenario);

  // Call preferences (remembered per browser)
  const [mode, setMode] = useState<SpeakingMode>(() =>
    readStorage(MODE_KEY) === "tap" ? "tap" : "handsFree",
  );
  const [subtitlesPref, setSubtitlesPref] = useState<boolean | null>(() => {
    const saved = readStorage(SUBTITLES_KEY);
    return saved === null ? null : saved === "true";
  });
  const showSubtitles = subtitlesPref ?? isElementary;

  const [isPaused, setIsPaused] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  // A suggestion was on screen during this turn: the turn is sent with it, and is then not judged for grammar.
  const hintUsedRef = useRef(false);
  const hintedRecording = useRef<Blob | null>(null);
  // Nudges already given for the learner's current turn (keyed by the length of the conversation).
  const nudgeRef = useRef({ turn: -1, stage: 0 });
  const [noisyDismissed, setNoisyDismissed] = useState(false);
  const [tapIdleSeconds, setTapIdleSeconds] = useState(0);

  // Speech playback & Auto-speak hook
  const {
    isPlaying: isAiSpeaking,
    currentText: speakingText,
    autoSpeechEnabled,
    playbackSpeed,
    setPlaybackSpeed,
    blockedText,
    speak: speakAiVoice,
    stop: stopAiVoice,
    warmFillers,
    playFiller,
  } = useAiSpeech();

  const speak = useCallback(
    (text: string, expressive = false) =>
      speakAiVoice(text, {
        expressive,
        voiceName: selectedScenario?.voiceName,
        cefrLevel,
        isElementary,
        speedMultiplier: playbackSpeed,
      }),
    [
      speakAiVoice,
      selectedScenario?.voiceName,
      cefrLevel,
      isElementary,
      playbackSpeed,
    ],
  );

  // The partner's new turns are read out while the call is live (see utils/autoSpeak for which ones).
  const speakReply = useCallback((text: string) => speak(text, true), [speak]);
  useAutoSpeakAiTurns({
    sessionId: session?.id ?? null,
    turns,
    enabled: callLive && autoSpeechEnabled,
    speak: speakReply,
    stop: stopAiVoice,
  });

  // Recorder hook
  const {
    status: recorderStatus,
    errorMessage: recorderError,
    isPermissionDenied,
    hasLastBlob,
    level: micLevel,
    voicePhase,
    silenceProgress,
    waitingSeconds,
    noiseFloor,
    vadDebug,
    startRecording,
    stopRecording,
    cancelRecording,
    releaseMic,
    retryLastBlob,
    clearError: clearRecorderError,
  } = useVoiceRecorder({
    onSend: async ({ audioBlob, fileName }) => {
      if (hintUsedRef.current) hintedRecording.current = audioBlob;
      const usedHint = hintedRecording.current === audioBlob;
      hintUsedRef.current = false;
      await onSendTurn({ audioBlob, fileName, usedHint });
      hintedRecording.current = null;
    },
    // Matches pronunciation-service MAX_AUDIO_SECONDS: a longer turn could not be scored.
    maxDurationSeconds: 60,
    handsFree:
      mode === "handsFree"
        ? {
            silenceMs: silenceMsForLevel(cefrLevel),
            noSpeechTimeoutMs: NO_SPEECH_TIMEOUT_MS,
            onTimeout: () => setIsPaused(true),
          }
        : null,
    // The call keeps the mic open in tap mode too: reopening it on every tap cut the first word.
    keepMicOpen: true,
  });

  const hasUserTurns = turns.some((t) => t.role === "user");
  const lastTurn = turns[turns.length - 1];
  const isUserTurnNext = lastTurn?.role === "assistant" && !lastTurn.isPending;
  const isRecorderActive =
    recorderStatus === "recording" || recorderStatus === "requesting";
  const isOverlayOpen =
    isChangingTopic || isExitConfirmOpen || isResetConfirmOpen || isContextOpen;
  const busy =
    isSendingTurn || recorderStatus === "sending" ||
    isCompletingSession || isLoadingSession || isExtendingCall;

  // The call reached its natural end (all goals / turn limit): no more listening.
  const hasCallEnded = !!callState?.hasEnded;

  let callStatus: CallStatus;
  if (isCompletingSession) callStatus = "completing";
  else if (isAiSpeaking) callStatus = "aiSpeaking";
  else if (recorderStatus === "sending" || isSendingTurn)
    callStatus = "thinking";
  else if (hasCallEnded) callStatus = "ended";
  // The mic is still opening (first turn, permission prompt): nothing is recorded yet, so the
  // learner must not be told to speak.
  else if (recorderStatus === "requesting") callStatus = "connecting";
  else if (isRecorderActive) {
    callStatus =
      voicePhase === "speaking"
        ? "listening"
        : voicePhase === "finishing"
          ? "finishing"
          : mode === "tap"
            ? "listening"
            : "yourTurn";
  } else if (mode === "handsFree" && isPaused) callStatus = "paused";
  else callStatus = "yourTurn";

  // Filler audio during AI thinking
  const voiceName = selectedScenario?.voiceName;
  const voiceOptions = useMemo(
    () => ({ voiceName, cefrLevel, isElementary }),
    [voiceName, cefrLevel, isElementary],
  );

  useEffect(() => {
    if (!session || sessionSummary || !autoSpeechEnabled) return;
    warmFillers(voiceOptions);
    warmFillers(voiceOptions, NUDGE_PHRASES);
  }, [session, sessionSummary, autoSpeechEnabled, voiceOptions, warmFillers]);

  // A streamed reply was already given; the call only waits for it to be saved.
  const replyAlreadyGiven = !!lastTurn?.isProvisional;

  useEffect(() => {
    if (
      callStatus !== "thinking" ||
      !autoSpeechEnabled ||
      !callLive ||
      replyAlreadyGiven
    )
      return;
    const timer = window.setTimeout(
      () => playFiller(voiceOptions),
      FILLER_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [
    callStatus,
    autoSpeechEnabled,
    callLive,
    replyAlreadyGiven,
    voiceOptions,
    playFiller,
  ]);

  // Hands-free loop: open mic on learner's turn
  const isLoopActive =
    !!session &&
    !sessionSummary &&
    mode === "handsFree" &&
    callLive &&
    !isPaused &&
    !hasCallEnded &&
    !busy &&
    !isOverlayOpen;

  useEffect(() => {
    if (
      !isLoopActive ||
      recorderStatus !== "idle" ||
      isAiSpeaking ||
      isSendingTurn ||
      !isUserTurnNext
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      startRecording();
    }, MIC_OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [
    isLoopActive,
    recorderStatus,
    isAiSpeaking,
    isSendingTurn,
    isUserTurnNext,
    startRecording,
  ]);

  // Close the mic whenever the call is paused or left (privacy + battery).
  useEffect(() => {
    if (
      isPaused ||
      hasCallEnded ||
      !session ||
      sessionSummary ||
      isOverlayOpen
    ) {
      releaseMic();
    }
  }, [
    isPaused,
    hasCallEnded,
    session,
    sessionSummary,
    isOverlayOpen,
    releaseMic,
  ]);

  // Pause when the learner switches tab / locks the phone.
  useEffect(() => {
    if (mode !== "handsFree" || !callLive) return;
    const handleVisibility = () => {
      if (document.hidden) {
        stopAiVoice();
        setIsPaused(true);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [mode, callLive, stopAiVoice]);

  // Tap mode keeps the mic open between turns: close it when the learner leaves the tab, unless a
  // turn is being recorded (that one is kept; the mic reopens on the next tap).
  useEffect(() => {
    if (mode !== "tap" || !callLive || isRecorderActive) return;
    const handleVisibility = () => {
      if (document.hidden) releaseMic();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [mode, callLive, isRecorderActive, releaseMic]);

  // When the call moves to another state, the idle counter restarts and a shown hint goes away.
  const [prevCallStatus, setPrevCallStatus] = useState(callStatus);
  if (prevCallStatus !== callStatus) {
    setPrevCallStatus(callStatus);
    setTapIdleSeconds(0);
    if (callStatus !== "yourTurn") setHintText(null);
  }

  // Tap mode: count idle seconds on the learner's turn so we can offer a hint.
  useEffect(() => {
    if (mode !== "tap" || callStatus !== "yourTurn" || !callLive) return;
    const interval = window.setInterval(
      () => setTapIdleSeconds((s) => s + 1),
      1000,
    );
    return () => window.clearInterval(interval);
  }, [mode, callStatus, callLive]);

  // Start (first time) or Continue (a conversation picked up again): the call goes live, so the
  // partner may talk and the mic may open. Tap mode waits for the learner's tap on the mic.
  const handleStartCall = () => {
    if (!session) return;
    writeStorage(INTRO_KEY, "true");
    onOpenCall(session.id);
  };

  const handlePrimary = () => {
    if (busy || isOverlayOpen) return;
    if (mode === "handsFree") {
      if (isPaused) {
        clearRecorderError();
        setIsPaused(false);
      } else {
        stopAiVoice();
        setIsPaused(true);
      }
      return;
    }
    if (isRecorderActive) {
      stopRecording();
    } else {
      stopAiVoice();
      clearRecorderError();
      startRecording();
    }
  };

  const handleAvatarTap = () => {
    if (isOverlayOpen || busy) return;
    if (isAiSpeaking) {
      stopAiVoice();
      // Hands-free reopens the mic on its own; tap mode starts right away.
      if (mode === "tap") startRecording();
      return;
    }
    if (isRecorderActive) stopRecording();
  };

  const handleSpeakHint = (text: string) => {
    cancelRecording();
    speak(text);
  };

  const handleToggleMode = () => {
    const next: SpeakingMode = mode === "handsFree" ? "tap" : "handsFree";
    releaseMic();
    setIsPaused(false);
    setNoisyDismissed(false);
    setMode(next);
    writeStorage(MODE_KEY, next);
  };

  const handleToggleSubtitles = () => {
    const next = !showSubtitles;
    setSubtitlesPref(next);
    writeStorage(SUBTITLES_KEY, String(next));
  };

  const handleRetryMic = () => {
    clearRecorderError();
    setIsPaused(false);
    startRecording();
  };

  const handleExtendCall = async () => {
    await onExtendCall?.();
    setIsPaused(false);
    // Tap mode waits for the learner; hands-free reopens the mic on its own.
  };

  const handleEndCall = () => {
    stopAiVoice();
    releaseMic();
    if (!busy) void onCompleteSession?.();
  };

  // Sentences the learner can be offered: the AI's own suggestions, or the scenario's starters.
  const fromAi =
    lastTurn?.role === "assistant" && !!lastTurn.suggestedReplies?.length;
  const suggestions = fromAi
    ? lastTurn!.suggestedReplies!
    : (selectedScenario?.suggestedStarters ?? []);
  const canHint = callStatus === "yourTurn" && suggestions.length > 0;

  // From the first nudge on, the first suggestion is on screen by itself (tap mode only, see the nudge effect below).
  const firstSuggestion = suggestions[0];
  const nudgeHint =
    mode === "tap" &&
    callStatus === "yourTurn" &&
    nudgeStage(tapIdleSeconds, isGuided) >= 1
      ? (firstSuggestion ?? null)
      : null;
  const shownHint = hintText ?? nudgeHint;

  // A suggestion on screen means the sentence may be read out: the turn is sent with that flag.
  useEffect(() => {
    if (shownHint) hintUsedRef.current = true;
  }, [shownHint]);

  // A learner who does not know what to say gets two gentle nudges, never more: first something kind and a suggestion on
  // screen, then the suggestion read out. They are not turns (nothing is saved or scored) and the mic or a tap cuts them off.
  // Tap mode only: with hands-free on, the open mic could hear the partner.
  useEffect(() => {
    if (nudgeRef.current.turn !== turns.length)
      nudgeRef.current = { turn: turns.length, stage: 0 };
    if (
      mode !== "tap" ||
      callStatus !== "yourTurn" ||
      !callLive ||
      isOverlayOpen ||
      recorderError ||
      document.hidden
    )
      return;
    const stage = nudgeStage(tapIdleSeconds, isGuided);
    if (stage <= nudgeRef.current.stage) return;
    nudgeRef.current.stage = stage;
    if (!autoSpeechEnabled) return;
    if (stage === 1) playFiller(voiceOptions, NUDGE_PHRASES);
    else if (firstSuggestion)
      playFiller(voiceOptions, [youCouldSay(firstSuggestion)]);
  }, [
    turns.length,
    mode,
    callStatus,
    callLive,
    isOverlayOpen,
    recorderError,
    tapIdleSeconds,
    isGuided,
    firstSuggestion,
    autoSpeechEnabled,
    playFiller,
    voiceOptions,
  ]);

  // History panel: once the learner's line is in the list the wait is on the
  // AI's reply; before that (recording still uploading) it is on the learner.
  const transcriptPending: "user" | "ai" | null =
    callStatus !== "thinking" || lastTurn?.isProvisional
      ? null
      : lastTurn?.role === "user"
        ? "ai"
        : "user";

  let helper: CallHelper | null = null;
  if (hasCallEnded) {
    helper = null;
  } else if (recorderError) {
    if (isPermissionDenied) {
      helper = {
        text: t("studentHome:call.allowMic", { name: persona.name }),
        actionLabel: "Allow",
        onAction: handleRetryMic,
        tone: "warning",
      };
    } else if (hasLastBlob) {
      helper = {
        text: t("studentHome:call.retryAudio"),
        actionLabel: "Retry",
        onAction: retryLastBlob,
        tone: "warning",
      };
    } else {
      helper = {
        text: t("studentHome:call.micError"),
        actionLabel: "Try again",
        onAction: handleRetryMic,
        tone: "warning",
      };
    }
  } else if (blockedText && callLive) {
    helper = {
      text: t("studentHome:call.tapListen", { name: persona.name }),
      actionLabel: "Listen",
      onAction: () => speak(blockedText, true),
    };
  } else if (
    mode === "handsFree" &&
    !noisyDismissed &&
    noiseFloor > NOISY_ROOM_FLOOR &&
    (callStatus === "yourTurn" || callStatus === "listening")
  ) {
    helper = {
      text: t("studentHome:call.noisyRoom"),
      actionLabel: "Switch",
      onAction: handleToggleMode,
      tone: "warning",
    };
  } else if (callStatus === "yourTurn") {
    const waited =
      mode === "handsFree"
        ? isRecorderActive
          ? waitingSeconds
          : 0
        : tapIdleSeconds;
    // The suggestions go in different directions; "Another idea" steps through them.
    const hintIndex = shownHint
      ? Math.max(0, suggestions.indexOf(shownHint))
      : 0;
    const hintVi =
      isGuided && fromAi ? lastTurn!.suggestedRepliesVi?.[hintIndex] : null;
    const hintAfter = isGuided ? GUIDED_HINT_AFTER_SECONDS : HINT_AFTER_SECONDS;
    if (shownHint) {
      helper = {
        text: `“${shownHint}”`,
        speakText: shownHint,
        textVi: hintVi,
        ...(suggestions.length > 1 && {
          onNext: () =>
            setHintText(suggestions[(hintIndex + 1) % suggestions.length]),
          nextLabel: `${hintIndex + 1}/${suggestions.length}`,
        }),
      };
    } else if (waited >= hintAfter && suggestions.length > 0) {
      helper = {
        text: t("studentHome:call.notSureWhatToSay"),
        actionLabel: "Hint",
        onAction: () => setHintText(suggestions[0]),
      };
    }
  }

  // ---- Existing session handlers ---------------------------------------------------
  // Handle topic change from lobby
  const handleStartFromLobby = async (
    scenario: AiScenarioPreset,
    options?: { forceNew?: boolean },
  ) => {
    stopAiVoice();
    cancelRecording();
    setIsPaused(false);
    const started = await onStartSession(scenario, options);
    // A new conversation was asked for by this very tap, so it starts talking. One that is picked up
    // again waits behind "Continue": the learner has not heard it yet this time.
    if (!started) return;
    if (!started.isResumed) openCall(started.session.id);
    setIsChangingTopic(false);
  };

  /** A call the learner just asked for goes live, unless the first-run explainer has not been read. */
  const openCall = (sessionId: number) => {
    if (readStorage(INTRO_KEY) === "true") onOpenCall(sessionId);
  };

  const restartCall = async () => {
    const started = await onResetSession();
    if (started) openCall(started.session.id);
  };

  const handleTriggerReset = () => {
    stopAiVoice();
    cancelRecording();
    if (hasUserTurns) {
      setIsResetConfirmOpen(true);
      return;
    }
    setIsPaused(false);
    void restartCall();
  };

  const handleConfirmReset = () => {
    setIsResetConfirmOpen(false);
    setIsFixItOpen(false);
    stopAiVoice();
    cancelRecording();
    setIsPaused(false);
    void restartCall();
  };

  const handleTriggerExit = () => {
    stopAiVoice();
    cancelRecording();
    if (hasUserTurns) {
      setIsExitConfirmOpen(true);
      return;
    }
    releaseMic();
    onExitToSpeakingHub?.();
  };

  const handleConfirmExit = () => {
    setIsExitConfirmOpen(false);
    stopAiVoice();
    releaseMic();
    setIsPaused(false);
    onExitToSpeakingHub?.();
  };

  const handleOpenChangeTopic = () => {
    stopAiVoice();
    cancelRecording();
    setIsChangingTopic(true);
  };

  if (!session) {
    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        <AiSpeakingHeader
          cefrLevel={context?.speakingLevel}
          hasActiveSession={false}
          onBackToHub={onBackToHub}
          onToggleContext={() => setIsContextOpen((v) => !v)}
          isContextOpen={isContextOpen}
          infoButtonRef={infoButtonRef}
        />

        <AiContextPopover
          context={context}
          error={contextError}
          onRetry={onRetryContext}
          isOpen={isContextOpen}
          onClose={() => setIsContextOpen(false)}
          anchorRef={infoButtonRef}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          <AiTopicLobby
            tab={lobbyTab}
            onTabChange={onLobbyTabChange}
            context={context}
            isLoadingSession={isLoadingSession}
            errorMessage={sessionError}
            onStartSession={handleStartFromLobby}
            onNavigateToWorkout={(sessionId) => {
              onNavigateToWorkout?.(sessionId, "adaptive_mix");
            }}
          />
        </main>
      </div>
    );
  }

  const topicOverlay = isChangingTopic && (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("studentHome:roleplay.changeTopic")}
        className="w-full max-w-5xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-canvas border border-line shadow-2xl"
      >
        <AiTopicLobby
          context={context}
          currentScenarioId={sessionSummary ? undefined : selectedScenario?.id}
          hasUserTurns={!sessionSummary && hasUserTurns}
          isLoadingSession={isLoadingSession}
          errorMessage={sessionError}
          onStartSession={handleStartFromLobby}
          onNavigateToWorkout={(sessionId) => {
            setIsChangingTopic(false);
            onNavigateToWorkout?.(sessionId, "adaptive_mix");
          }}
          onCancelChange={() => setIsChangingTopic(false)}
        />
      </div>
    </div>
  );

  if (sessionSummary) {
    if (isFixItOpen && fixItItems.length > 0) {
      return (
        <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
          <FixItView
            items={fixItItems}
            onSpeak={speak}
            onClose={() => setIsFixItOpen(false)}
          />
        </div>
      );
    }

    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        <AiSessionReportView
          summary={sessionSummary}
          turns={turns}
          scenario={selectedScenario}
          session={session}
          onPracticeMistakes={onNavigateToWorkout}
          onRestartSession={handleConfirmReset}
          onChangeTopic={handleOpenChangeTopic}
          onBackToSpeakingHub={handleConfirmExit}
          onSpeak={speak}
          fixItCount={fixItItems.length}
          onStartFixIt={() => setIsFixItOpen(true)}
        />
        {topicOverlay}
      </div>
    );
  }

  // The live call is a focused stage: it covers the app navigation so nothing competes with the
  // conversation, and "Leave call" in the header is the way out.
  const localizedPreset = selectedScenario
    ? getLocalizedScenario(selectedScenario, isVi)
    : null;
  const currentScenarioTitle =
    localizedPreset?.title || selectedScenario?.title || session.scenarioTitle;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-white text-ink">
      <AiSpeakingHeader
        currentScenarioTitle={currentScenarioTitle}
        cefrLevel={cefrLevel}
        hasActiveSession={true}
        hasUserTurns={hasUserTurns}
        isSending={busy}
        isCompleting={isCompletingSession}
        onBackToHub={onBackToHub}
        onExitToSpeakingHub={handleTriggerExit}
        onChangeTopic={handleOpenChangeTopic}
        onResetSession={handleTriggerReset}
        onToggleContext={() => setIsContextOpen((v) => !v)}
        isContextOpen={isContextOpen}
        infoButtonRef={infoButtonRef}
      />

      <AiContextPopover
        context={context}
        error={contextError}
        onRetry={onRetryContext}
        isOpen={isContextOpen}
        onClose={() => setIsContextOpen(false)}
        anchorRef={infoButtonRef}
      />

      {/* Modal to confirm leaving active session */}
      {isExitConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[400px] rounded-2xl border border-line bg-white p-6 shadow-xl space-y-3">
            <h3 className="text-base font-bold text-ink">
              {t("studentHome:header.confirmLeaveTitle", "Leave the call?")}
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {t(
                "studentHome:header.confirmLeaveDesc",
                "What you said so far is saved in your practice history.",
              )}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsExitConfirmOpen(false)}
              >
                {t("studentHome:header.stay", "Stay")}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmExit}
                className="font-bold"
              >
                {t("studentHome:header.leave", "Leave")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal to confirm session reset */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[400px] rounded-2xl border border-line bg-white p-6 shadow-xl space-y-3">
            <h3 className="text-base font-bold text-ink">
              {t("studentHome:header.confirmStartOverTitle", "Start over?")}
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {t(
                "studentHome:header.confirmStartOverDesc",
                "This conversation will restart from the beginning.",
              )}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsResetConfirmOpen(false)}
              >
                {t("studentHome:lobby.cancel", "Cancel")}
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmReset}>
                {t("studentHome:header.startOver", "Start over")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {topicOverlay}

      <div inert={isOverlayOpen || isLoadingSession} className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <main className="flex-1 min-h-0 min-w-0 overflow-hidden">
          <AiVoiceCallView
            scenario={selectedScenario}
            turns={turns}
            status={callStatus}
            mode={mode}
            speakingText={speakingText}
            showSubtitles={showSubtitles}
            micLevel={micLevel}
            silenceProgress={silenceProgress}
            helper={helper}
            showIntro={!callLive}
            isResume={hasUserTurns}
            blocked={isOverlayOpen || busy}
            onStartCall={handleStartCall}
            onPrimary={handlePrimary}
            onAvatarTap={handleAvatarTap}
            onEndCall={onCompleteSession ? handleEndCall : undefined}
            onSpeak={handleSpeakHint}
            onHint={canHint ? () => setHintText(suggestions[0]) : undefined}
            onToggleSubtitles={handleToggleSubtitles}
            onOpenTranscript={() => setIsTranscriptOpen((open) => !open)}
            isTranscriptOpen={isTranscriptOpen}
            callState={callState}
            onExtend={onExtendCall ? handleExtendCall : undefined}
            isExtending={isExtendingCall}
            showVietnamese={isGuided}
            speechSpeed={playbackSpeed}
            onChangeSpeechSpeed={setPlaybackSpeed}
            onToggleMode={handleToggleMode}
            vadDebug={mode === "handsFree" ? vadDebug : null}
          />
        </main>

        <CallTranscriptDrawer
          open={isTranscriptOpen}
          personaName={persona.name}
          turns={turns}
          onClose={() => setIsTranscriptOpen(false)}
          onSpeak={handleSpeakHint}
          pending={transcriptPending}
        />
      </div>
    </div>
  );
}
