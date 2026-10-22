import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";
import { AiConversationThread } from "./AiConversationThread";
import { AiSpeakingHeader } from "./AiSpeakingHeader";
import { AiVoiceDock } from "./AiVoiceDock";
import { AiTopicLobby } from "./AiTopicLobby";
import { AiContextPopover } from "./AiContextPopover";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiScenarioPreset,
  StudentAiContextSummary,
} from "../types";

interface AiRoleplayWorkspaceProps {
  context: StudentAiContextSummary;
  session: AiPracticeSession | null;
  selectedScenario: AiScenarioPreset | null;
  turns: AiConversationTurn[];
  isLoadingSession: boolean;
  isSendingTurn: boolean;
  sessionError: string | null;
  onStartSession: (scenario: AiScenarioPreset) => Promise<void>;
  onSendTurn: (payload: { audioBlob?: Blob; fileName?: string }) => Promise<void>;
  onResetSession: () => Promise<void>;
  onBackToHub: () => void;
}

export function AiRoleplayWorkspace({
  context,
  session,
  selectedScenario,
  turns,
  isLoadingSession,
  isSendingTurn,
  sessionError,
  onStartSession,
  onSendTurn,
  onResetSession,
  onBackToHub,
}: AiRoleplayWorkspaceProps) {
  const [isChangingTopic, setIsChangingTopic] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const infoButtonRef = useRef<HTMLButtonElement>(null);

  const isElementary =
    context.effectiveCefrLevel === "A1" || context.effectiveCefrLevel === "A2";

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
      await onSendTurn({ audioBlob, fileName });
    },
    maxDurationSeconds: 120,
  });

  const lastTurn = turns[turns.length - 1] ?? null;
  const hasUserTurns = turns.some((t) => t.role === "user");

  // Handle topic change from lobby
  const handleStartFromLobby = async (scenario: AiScenarioPreset) => {
    cancelRecording();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    await onStartSession(scenario);
    setIsChangingTopic(false);
  };

  const handleTriggerReset = () => {
    if (hasUserTurns) {
      setIsResetConfirmOpen(true);
      return;
    }
    cancelRecording();
    onResetSession();
  };

  const handleConfirmReset = () => {
    setIsResetConfirmOpen(false);
    cancelRecording();
    onResetSession();
  };

  // State 1: No active session (Topic Lobby)
  if (!session) {
    return (
      <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
        <AiSpeakingHeader
          cefrLevel={context.effectiveCefrLevel}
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
          />
        </main>
      </div>
    );
  }

  // State 2: Active conversation session
  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-canvas">
      {/* Speaking Header */}
      <AiSpeakingHeader
        currentScenarioTitle={selectedScenario?.title || session.scenarioTitle}
        cefrLevel={context.effectiveCefrLevel}
        hasActiveSession={true}
        isSending={isSendingTurn}
        onBackToHub={onBackToHub}
        onChangeTopic={() => setIsChangingTopic(true)}
        onResetSession={handleTriggerReset}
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

      {/* Modal to confirm session reset */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[440px] rounded-xl border border-line bg-white p-5 shadow-lg space-y-4">
            <h3 className="text-base font-bold text-brand-950">
              Start a new session?
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              Starting a new session will reset all speaking turns and suggestions for this topic.
              Are you sure you want to continue?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsResetConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmReset}
              >
                Restart
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Topic change overlay */}
      {isChangingTopic && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-[560px]">
            <AiTopicLobby
              context={context}
              currentScenarioId={selectedScenario?.id}
              hasUserTurns={hasUserTurns}
              isLoadingSession={isLoadingSession}
              errorMessage={sessionError}
              onStartSession={handleStartFromLobby}
              onCancelChange={() => setIsChangingTopic(false)}
            />
          </div>
        </div>
      )}

      {/* Conversation Thread */}
      <main className="flex-1 min-h-0 overflow-hidden">
        <AiConversationThread
          turns={turns}
          isAiResponding={isSendingTurn}
          isElementary={isElementary}
          onRecordAgain={startRecording}
        />
      </main>

      {/* Voice Dock (Mic + Hint) */}
      <AiVoiceDock
        status={recorderStatus}
        recordingSeconds={recordingSeconds}
        errorMessage={recorderError || sessionError}
        hasLastBlob={hasLastBlob}
        isAiResponding={isSendingTurn}
        lastTurn={lastTurn}
        isElementary={isElementary}
        onStartRecord={startRecording}
        onStopRecord={stopRecording}
        onCancelRecord={cancelRecording}
        onRetryBlob={retryLastBlob}
        onClearError={clearRecorderError}
      />
    </div>
  );
}
