import { useEffect, useRef } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { RecorderStatus } from "../hooks/useVoiceRecorder";
import { AiHintPopover } from "./AiHintPopover";
import type { AiConversationTurn } from "../types";

interface AiVoiceDockProps {
  status: RecorderStatus;
  recordingSeconds: number;
  errorMessage: string | null;
  hasLastBlob: boolean;
  isAiResponding: boolean;
  lastTurn?: AiConversationTurn | null;
  retryingTurn?: AiConversationTurn | null;
  isElementary?: boolean;
  autoSpeechEnabled?: boolean;
  isAiSpeaking?: boolean;
  onSpeak?: (text: string) => void;
  onToggleAutoSpeech?: () => void;
  onStopSpeech?: () => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onCancelRecord: () => void;
  onCancelRetry?: () => void;
  onRetryBlob: () => void;
  onClearError: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AiVoiceDock({
  status,
  recordingSeconds,
  errorMessage,
  hasLastBlob,
  isAiResponding,
  lastTurn,
  retryingTurn = null,
  isElementary = false,
  autoSpeechEnabled = true,
  isAiSpeaking = false,
  onSpeak,
  onToggleAutoSpeech,
  onStopSpeech,
  onStartRecord,
  onStopRecord,
  onCancelRecord,
  onCancelRetry,
  onRetryBlob,
  onClearError,
}: AiVoiceDockProps) {
  const micButtonRef = useRef<HTMLButtonElement>(null);
  const isRecording = status === "recording";
  const isRequesting = status === "requesting";
  const isSending = status === "sending";
  const isUnsupported = status === "unsupported";
  const isBusy = isRequesting || isSending || isAiResponding;

  // Handle Escape shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isRecording) {
        e.preventDefault();
        onCancelRecord();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRecording, onCancelRecord]);

  const handleMicClick = () => {
    if (isUnsupported || isBusy) return;
    if (isRecording) {
      onStopRecord();
    } else {
      onStartRecord();
    }
  };

  const getStatusLabel = () => {
    if (isUnsupported) return "Microphone is not supported on this browser";
    if (isRequesting) return "Opening microphone…";
    if (isRecording)
      return retryingTurn ? "Tap to stop & send retry" : "Tap to stop & send";
    if (isSending)
      return retryingTurn ? "Sending retry audio…" : "Sending audio…";
    if (isAiResponding)
      return retryingTurn
        ? "AI is evaluating pronunciation retry…"
        : "AI is replying…";
    if (retryingTurn) return "Tap mic to speak this phrase again";
    return "Tap to speak";
  };

  return (
    <div className="relative border-t border-line bg-white px-4 py-3 sm:py-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Centered container up to 420px */}
      <div className="relative mx-auto flex w-full max-w-[420px] flex-col items-center">
        {/* Retry Banner when in Retry Mode */}
        {retryingTurn && !isRecording && (
          <div className="mb-3 flex w-full items-center justify-between gap-3 rounded-xl border border-brand-300 bg-brand-50/90 px-3.5 py-2.5 text-xs text-brand-950 shadow-xs animate-in fade-in-50 duration-150">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-200 text-brand-900">
                <RotateCcw size={13} />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-brand-900 text-[10px] uppercase tracking-wider block">
                  Retry Mode (Comparative Practice)
                </span>
                <p className="truncate font-semibold text-ink text-[12px] mt-0.5">
                  &ldquo;
                  {retryingTurn.feedback?.correctedSentence ||
                    retryingTurn.content}
                  &rdquo;
                </p>
              </div>
            </div>
            {onCancelRetry && (
              <button
                type="button"
                onClick={onCancelRetry}
                className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-white px-2 py-1 text-[11px] font-semibold text-brand-800 hover:bg-brand-50 cursor-pointer shrink-0"
                title="Cancel retry mode"
              >
                <X size={12} />
                <span>Cancel</span>
              </button>
            )}
          </div>
        )}

        {/* Error Banner if mic error or sending error */}
        {errorMessage && (
          <div
            className="mb-3 flex w-full items-center justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800 shadow-sm"
            role="alert"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle size={15} className="shrink-0 text-rose-600" />
              <span className="truncate">{errorMessage}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {hasLastBlob && (
                <button
                  type="button"
                  onClick={onRetryBlob}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClearError}
                className="grid h-6 w-6 place-items-center rounded-md text-rose-600 hover:bg-rose-100 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Main controls row: Cancel on left, Mic in center, Hint on right */}
        <div className="relative flex w-full items-center justify-center">
          {/* Left action button: Cancel when recording, or Auto-speech toggle */}
          <div className="absolute left-4">
            {isRecording ? (
              <button
                type="button"
                onClick={onCancelRecord}
                aria-label="Cancel recording"
                title="Cancel recording"
                className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-ink-muted transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            ) : onToggleAutoSpeech ? (
              <button
                type="button"
                onClick={isAiSpeaking ? onStopSpeech : onToggleAutoSpeech}
                aria-label={
                  isAiSpeaking
                    ? "Stop speaking"
                    : autoSpeechEnabled
                      ? "Mute AI auto-speech"
                      : "Enable AI auto-speech"
                }
                title={
                  isAiSpeaking
                    ? "Stop speaking"
                    : autoSpeechEnabled
                      ? "AI Voice: Auto-playing (Click to mute)"
                      : "AI Voice: Muted (Click to auto-play)"
                }
                className={cn(
                  "grid h-10 w-10 place-items-center rounded-xl border transition-all cursor-pointer",
                  isAiSpeaking
                    ? "border-brand-500 bg-brand-50 text-brand-900 ring-2 ring-brand-500/30 animate-pulse"
                    : autoSpeechEnabled
                      ? "border-line bg-white text-brand-800 hover:border-brand-500 hover:bg-brand-50"
                      : "border-line bg-surface-muted text-ink-muted hover:border-line hover:bg-white hover:text-ink",
                )}
              >
                {autoSpeechEnabled ? (
                  <Volume2
                    size={18}
                    className={isAiSpeaking ? "text-brand-700" : ""}
                  />
                ) : (
                  <VolumeX size={18} />
                )}
              </button>
            ) : null}
          </div>

          {/* Central mic unit */}
          <div className="flex flex-col items-center">
            {/* Audio wave visualizer + timer while recording */}
            {isRecording && (
              <div className="mb-2 flex items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-rose-600">
                  {formatDuration(recordingSeconds)}
                </span>
                {/* 5 wave bars */}
                <div
                  className="flex items-center gap-1 h-3"
                  aria-hidden="true"
                >
                  <span className="w-1 rounded-full bg-rose-500 animate-pulse h-2" />
                  <span className="w-1 rounded-full bg-rose-600 animate-pulse h-3.5 delay-75" />
                  <span className="w-1 rounded-full bg-rose-500 animate-pulse h-2 delay-150" />
                  <span className="w-1 rounded-full bg-rose-600 animate-pulse h-3 delay-100" />
                  <span className="w-1 rounded-full bg-rose-500 animate-pulse h-1.5 delay-200" />
                </div>
              </div>
            )}

            {/* Mic round 64px button */}
            <button
              ref={micButtonRef}
              type="button"
              disabled={isUnsupported || isBusy}
              onClick={handleMicClick}
              aria-pressed={isRecording}
              aria-label={
                isRecording ? "Stop recording and send" : "Start speaking"
              }
              className={cn(
                "relative grid h-16 w-16 place-items-center rounded-full transition-all cursor-pointer focus:outline-none focus:ring-4 focus:ring-offset-2",
                isRecording
                  ? "bg-rose-600 text-white hover:bg-rose-700 ring-8 ring-rose-100 focus:ring-rose-500"
                  : isBusy
                    ? "bg-accent-500/70 text-white cursor-not-allowed opacity-80"
                    : isUnsupported
                      ? "bg-surface-muted text-ink-subtle border border-line cursor-not-allowed opacity-60"
                      : "bg-accent-600 text-white hover:bg-accent-700 shadow-md hover:scale-[1.03] active:scale-[0.98] focus:ring-accent-500",
              )}
            >
              {isRequesting || isSending ? (
                <Loader2 size={26} className="animate-spin text-white" />
              ) : isRecording ? (
                <Square size={22} className="fill-current" />
              ) : (
                <Mic size={26} />
              )}
            </button>

            {/* Status label under mic */}
            <span
              className={cn(
                "mt-2 text-xs font-medium transition-colors select-none",
                isRecording
                  ? "text-rose-600 font-semibold"
                  : isBusy
                    ? "text-accent-700 font-semibold"
                    : "text-ink-muted",
              )}
            >
              {getStatusLabel()}
            </span>
          </div>

          {/* Hint icon anchored on the right */}
          <div className="absolute right-4 flex items-center">
            <AiHintPopover
              lastTurn={lastTurn}
              isDisabled={isRecording || isSending || isAiResponding}
              isElementary={isElementary}
              onSpeak={onSpeak}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
