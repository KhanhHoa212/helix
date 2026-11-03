import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";
import { useAiSpeech } from "../hooks/useAiSpeech";
import { AiSpeakingHeader } from "./AiSpeakingHeader";
import { AiVoiceCallView } from "./AiVoiceCallView";
import { AiSessionReportView } from "./AiSessionReportView";
import { AiTopicLobby } from "./AiTopicLobby";
import { AiContextPopover } from "./AiContextPopover";
import type {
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
  ) => Promise<void>;
  onSendTurn: (payload: {
    audioBlob?: Blob;
    fileName?: string;
    text?: string;
    retryOfTurnId?: number;
  }) => Promise<void>;
  onResetSession: () => Promise<void>;
  onCompleteSession?: () => Promise<unknown>;
  onClearSummary?: () => void;
  onNavigateToWorkout?: (sessionId: number, mode: WorkoutMode) => void;
  onExitToSpeakingHub?: () => void;
  onBackToHub: () => void;
}

export function AiRoleplayWorkspace({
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
  onResetSession,
  onCompleteSession,
  onNavigateToWorkout,
  onExitToSpeakingHub,
  onBackToHub,
}: AiRoleplayWorkspaceProps) {
  const [isChangingTopic, setIsChangingTopic] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [retryingTurn, setRetryingTurn] = useState<AiConversationTurn | null>(null);
  const infoButtonRef = useRef<HTMLButtonElement>(null);

  const isElementary =
    context?.effectiveCefrLevel === "A1" ||
    context?.effectiveCefrLevel === "A2";

  // Speech playback & Auto-speak hook
  const {
    isPlaying: isAiSpeaking,
    currentText: speakingText,
    autoSpeechEnabled,
    speak: speakAiVoice,
    stop: stopAiVoice,
    toggleAutoSpeech,
  } = useAiSpeech();

  const lastSpokenTurnIdRef = useRef<string | null>(null);

  // Auto-play AI speech for opening turn and subsequent AI responses
  useEffect(() => {
    if (!session || !autoSpeechEnabled || turns.length === 0) return;
    const latestTurn = turns[turns.length - 1];
    if (
      latestTurn &&
      latestTurn.role === "assistant" &&
      latestTurn.content &&
      !latestTurn.isPending &&
      lastSpokenTurnIdRef.current !== latestTurn.id
    ) {
      lastSpokenTurnIdRef.current = latestTurn.id;
      speakAiVoice(latestTurn.content, {
        voiceName: selectedScenario?.voiceName,
        cefrLevel: selectedScenario?.cefrLevel || session?.cefrLevel,
        isElementary,
      });
    }
  }, [
    session,
    autoSpeechEnabled,
    turns,
    selectedScenario?.voiceName,
    selectedScenario?.cefrLevel,
    isElementary,
    speakAiVoice,
  ]);

  // Recorder hook
  const {
    status: recorderStatus,
    recordingSeconds,
    errorMessage: recorderError,
    hasLastBlob,
    startRecording,
    stopRecording,
    cancelRecording,
    retryLastBlob,
    clearError: clearRecorderError,
  } = useVoiceRecorder({
    onSend: async ({ audioBlob, fileName }) => {
      const retryId =
        retryingTurn && !Number.isNaN(Number(retryingTurn.id))
          ? Number(retryingTurn.id)
          : undefined;
      await onSendTurn({ audioBlob, fileName, retryOfTurnId: retryId });
      setRetryingTurn(null);
    },
    maxDurationSeconds: 120,
  });

  const hasUserTurns = turns.some((t) => t.role === "user");

  // Handle topic change from lobby
  const handleStartFromLobby = async (scenario: AiScenarioPreset) => {
    stopAiVoice();
    cancelRecording();
    setRetryingTurn(null);
    lastSpokenTurnIdRef.current = null;
    await onStartSession(scenario);
    setIsChangingTopic(false);
  };

  const handleTriggerReset = () => {
    stopAiVoice();
    setRetryingTurn(null);
    if (hasUserTurns) {
      setIsResetConfirmOpen(true);
      return;
    }
    cancelRecording();
    lastSpokenTurnIdRef.current = null;
    onResetSession();
  };

  const handleConfirmReset = () => {
    setIsResetConfirmOpen(false);
    stopAiVoice();
    cancelRecording();
    setRetryingTurn(null);
    lastSpokenTurnIdRef.current = null;
    onResetSession();
  };

  const handleTriggerExit = () => {
    stopAiVoice();
    setRetryingTurn(null);
    if (hasUserTurns) {
      setIsExitConfirmOpen(true);
      return;
    }
    cancelRecording();
    lastSpokenTurnIdRef.current = null;
    onExitToSpeakingHub?.();
  };

  const handleConfirmExit = () => {
    setIsExitConfirmOpen(false);
    stopAiVoice();
    cancelRecording();
    setRetryingTurn(null);
    lastSpokenTurnIdRef.current = null;
    onExitToSpeakingHub?.();
  };

  // State 1: No active session (Topic Lobby)
  if (!session) {
    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        <AiSpeakingHeader
          cefrLevel={context?.effectiveCefrLevel}
          hasActiveSession={false}
          onBackToHub={onBackToHub}
          onToggleContext={() => setIsContextOpen((v) => !v)}
          isContextOpen={isContextOpen}
          infoButtonRef={infoButtonRef}
        />

        <AiContextPopover
          context={context}
          isOpen={isContextOpen}
          onClose={() => setIsContextOpen(false)}
          anchorRef={infoButtonRef}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          <AiTopicLobby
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

  // State 2: Session Report (In-place review replacing modal)
  if (sessionSummary) {
    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        <AiSessionReportView
          summary={sessionSummary}
          turns={turns}
          scenario={selectedScenario}
          session={session}
          speakingText={speakingText}
          isAiSpeaking={isAiSpeaking}
          onPracticeMistakes={onNavigateToWorkout}
          onRestartSession={handleConfirmReset}
          onChangeTopic={() => setIsChangingTopic(true)}
          onBackToSpeakingHub={handleConfirmExit}
          onSpeak={(text) =>
            speakAiVoice(text, {
              voiceName: selectedScenario?.voiceName,
              cefrLevel: selectedScenario?.cefrLevel || session?.cefrLevel,
              isElementary,
            })
          }
        />

        {/* Topic change overlay */}
        {isChangingTopic && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="w-full max-w-5xl my-auto max-h-[90vh] overflow-hidden rounded-2xl bg-canvas border border-line shadow-2xl flex flex-col">
              <AiTopicLobby
                context={context}
                currentScenarioId={selectedScenario?.id}
                hasUserTurns={hasUserTurns}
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
        )}
      </div>
    );
  }

  // State 3: Active Live Voice Call
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
      {/* Speaking Header */}
      <AiSpeakingHeader
        currentScenarioTitle={selectedScenario?.title || session.scenarioTitle}
        cefrLevel={context?.effectiveCefrLevel}
        voiceName={selectedScenario?.voiceName}
        hasActiveSession={true}
        hasUserTurns={hasUserTurns}
        isSending={isSendingTurn}
        isCompleting={isCompletingSession}
        onBackToHub={onBackToHub}
        onExitToSpeakingHub={handleTriggerExit}
        onChangeTopic={() => setIsChangingTopic(true)}
        onResetSession={handleTriggerReset}
        onCompleteSession={onCompleteSession}
        onToggleContext={() => setIsContextOpen((v) => !v)}
        isContextOpen={isContextOpen}
        infoButtonRef={infoButtonRef}
      />

      {/* AI Context Popover */}
      <AiContextPopover
        context={context}
        isOpen={isContextOpen}
        onClose={() => setIsContextOpen(false)}
        anchorRef={infoButtonRef}
      />

      {/* Modal to confirm leaving active session */}
      {isExitConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[440px] rounded-2xl border border-line bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-ink">
              Exit to Speaking Hub?
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Your spoken turns are saved in your Practice History. You can explore new topics or review past feedback anytime.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsExitConfirmOpen(false)}
              >
                Stay in Room
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmExit}
                className="font-bold"
              >
                Exit to Speaking Hub
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal to confirm session reset */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[440px] rounded-xl border border-line bg-white p-5 shadow-lg space-y-4">
            <h3 className="text-base font-bold text-brand-950">
              Start a new session?
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Starting a new session will reset all speaking turns and
              suggestions for this topic. Are you sure you want to continue?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsResetConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirmReset}>
                Restart
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Topic change overlay */}
      {isChangingTopic && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-5xl my-auto max-h-[90vh] overflow-hidden rounded-2xl bg-canvas border border-line shadow-2xl flex flex-col">
            <AiTopicLobby
              context={context}
              currentScenarioId={selectedScenario?.id}
              hasUserTurns={hasUserTurns}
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
      )}

      {/* Live Voice Call View */}
      <main className="flex-1 min-h-0 overflow-hidden">
        <AiVoiceCallView
          scenario={selectedScenario}
          cefrLevel={context?.effectiveCefrLevel}
          turns={turns}
          isAiSpeaking={isAiSpeaking}
          speakingText={speakingText}
          isAiResponding={isSendingTurn}
          recorderStatus={recorderStatus}
          recordingSeconds={recordingSeconds}
          recorderError={recorderError || sessionError}
          hasLastBlob={hasLastBlob}
          retryingTurn={retryingTurn}
          autoSpeechEnabled={autoSpeechEnabled}
          isCompleting={isCompletingSession}
          hasUserTurns={hasUserTurns}
          onSpeak={(text) =>
            speakAiVoice(text, {
              voiceName: selectedScenario?.voiceName,
              cefrLevel: selectedScenario?.cefrLevel || session?.cefrLevel,
              isElementary,
            })
          }
          onStopSpeech={stopAiVoice}
          onToggleAutoSpeech={toggleAutoSpeech}
          onStartRecord={() => {
            stopAiVoice();
            startRecording();
          }}
          onStopRecord={stopRecording}
          onCancelRecord={cancelRecording}
          onCancelRetry={() => setRetryingTurn(null)}
          onRetryBlob={retryLastBlob}
          onClearError={clearRecorderError}
          onCompleteSession={onCompleteSession}
          onTriggerReset={handleTriggerReset}
        />
      </main>
    </div>
  );
}
