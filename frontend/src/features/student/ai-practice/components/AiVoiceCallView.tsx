import { useEffect, useState } from "react";
import {
  AlertCircle,
  History,
  Lightbulb,
  Mic,
  PhoneOff,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { getScenarioPersona } from "../data/scenarios";
import type { RecorderStatus } from "../hooks/useVoiceRecorder";
import type { AiConversationTurn, AiScenarioPreset } from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

interface AiVoiceCallViewProps {
  scenario: Partial<AiScenarioPreset> | null;
  cefrLevel?: string;
  turns: AiConversationTurn[];
  isAiSpeaking: boolean;
  speakingText: string | null;
  isAiResponding: boolean;
  recorderStatus: RecorderStatus;
  recordingSeconds: number;
  recorderError: string | null;
  hasLastBlob: boolean;
  retryingTurn: AiConversationTurn | null;
  autoSpeechEnabled: boolean;
  isCompleting: boolean;
  hasUserTurns: boolean;
  onSpeak: (text: string) => void;
  onStopSpeech: () => void;
  onToggleAutoSpeech: () => void;
  onStartRecord: () => void;
  onStopRecord: () => void;
  onCancelRecord: () => void;
  onCancelRetry: () => void;
  onRetryBlob: () => void;
  onClearError: () => void;
  onCompleteSession?: () => void;
  onTriggerReset?: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AiVoiceCallView({
  scenario,
  cefrLevel,
  turns,
  isAiSpeaking,
  speakingText,
  isAiResponding,
  recorderStatus,
  recordingSeconds,
  recorderError,
  hasLastBlob,
  retryingTurn,
  autoSpeechEnabled,
  isCompleting,
  hasUserTurns,
  onSpeak,
  onStopSpeech,
  onToggleAutoSpeech,
  onStartRecord,
  onStopRecord,
  onCancelRecord,
  onCancelRetry,
  onRetryBlob,
  onClearError,
  onCompleteSession,
  onTriggerReset,
}: AiVoiceCallViewProps) {
  const persona = getScenarioPersona(scenario);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);
  const [imgError, setImgError] = useState(false);

  const isRecording = recorderStatus === "recording";
  const isRequesting = recorderStatus === "requesting";
  const isSending = recorderStatus === "sending";
  const isBusy = isRequesting || isSending || isAiResponding || isCompleting;

  // Find latest AI turn
  const lastAiTurn = [...turns].reverse().find((t) => t.role === "assistant");

  // Keyboard shortcut: Esc to cancel recording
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
    if (isBusy) return;
    if (isRecording) {
      onStopRecord();
    } else {
      if (isAiSpeaking) {
        onStopSpeech();
      }
      onStartRecord();
    }
  };

  // Determine current status message
  const getStatusText = () => {
    if (isCompleting) return "Analyzing your conversation...";
    if (isAiSpeaking) return `${persona.name} is speaking...`;
    if (isRecording) return `Listening to your voice (${formatDuration(recordingSeconds)})`;
    if (isSending) return "Recognizing speech...";
    if (isAiResponding) return `${persona.name} is thinking...`;
    if (retryingTurn) return `Practicing pronunciation retry`;
    return "Tap the microphone to speak";
  };

  // Suggested starters / responses
  const suggestedReplies =
    lastAiTurn?.suggestedReplies && lastAiTurn.suggestedReplies.length > 0
      ? lastAiTurn.suggestedReplies
      : scenario?.suggestedStarters ?? [];

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden bg-radial from-brand-900/5 via-canvas to-canvas px-4 py-4 sm:py-6 select-none">
      {/* Top Floating Bar: Call Status + Subtitles toggle + History drawer button */}
      <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span
              className={cn(
                "absolute inline-flex h-full w-full rounded-full opacity-75",
                isAiSpeaking
                  ? "animate-ping bg-emerald-400"
                  : isRecording
                    ? "animate-ping bg-rose-400"
                    : "bg-emerald-500",
              )}
            />
            <span
              className={cn(
                "relative inline-flex h-2.5 w-2.5 rounded-full",
                isAiSpeaking
                  ? "bg-emerald-500"
                  : isRecording
                    ? "bg-rose-500"
                    : "bg-emerald-500",
              )}
            />
          </span>
          <span className="font-bold text-ink">Live Voice Call</span>
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-extrabold text-brand-900 border border-brand-200">
            {cefrLevel || scenario?.cefrLevel || "A2"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Subtitles Toggle */}
          <button
            type="button"
            onClick={() => setShowSubtitles((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer",
              showSubtitles
                ? "border-brand-200 bg-brand-50 text-brand-900"
                : "border-line bg-white text-ink-muted hover:text-ink",
            )}
            title="Toggle live captions on screen"
          >
            <span>{showSubtitles ? "Subtitles: ON" : "Subtitles: OFF"}</span>
          </button>

          {/* Transcript History Drawer Button */}
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTranscriptDrawer(true)}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:border-brand-300 hover:text-brand-900 transition cursor-pointer"
              title="View conversation history log"
            >
              <History size={13} />
              <span>Transcript ({turns.length})</span>
            </button>
          )}

          {/* Speaker Sound Toggle */}
          <button
            type="button"
            onClick={onToggleAutoSpeech}
            className={cn(
              "grid h-7 w-7 place-items-center rounded-full border transition cursor-pointer",
              autoSpeechEnabled
                ? "border-brand-200 bg-brand-50 text-brand-900"
                : "border-line bg-white text-ink-muted hover:text-ink",
            )}
            title={autoSpeechEnabled ? "Voice output enabled" : "Voice output muted"}
          >
            {autoSpeechEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>
        </div>
      </div>

      {/* Main Center Stage: Virtual Persona Avatar & Dynamic Sound Wave Pulses */}
      <div className="relative my-auto flex flex-col items-center justify-center py-2 text-center">
        {/* Pulsing Concentric Sound Waves Container */}
        <div className="relative flex items-center justify-center">
          {/* AI Speaking Waves (Emerald Ripples) */}
          {isAiSpeaking && (
            <>
              <div className="absolute h-48 w-48 sm:h-60 sm:w-60 rounded-full border border-emerald-400/40 bg-emerald-100/20 animate-ping duration-1000" />
              <div className="absolute h-56 w-56 sm:h-72 sm:w-72 rounded-full border border-emerald-400/25 bg-emerald-50/15 animate-pulse duration-700" />
            </>
          )}

          {/* User Recording Waves (Rose / Coral Pulsing) */}
          {isRecording && (
            <>
              <div className="absolute h-48 w-48 sm:h-60 sm:w-60 rounded-full border-2 border-rose-400/50 bg-rose-100/30 animate-pulse duration-500" />
              <div className="absolute h-56 w-56 sm:h-72 sm:w-72 rounded-full border border-rose-300/30 animate-ping duration-1000" />
            </>
          )}

          {/* AI Responding (Rotating Gradient Halo) */}
          {isAiResponding && (
            <div className="absolute h-44 w-44 sm:h-56 sm:w-56 rounded-full border-2 border-dashed border-brand-500 animate-spin duration-1000" />
          )}

          {/* Persona Avatar Frame */}
          <div
            className={cn(
              "relative z-10 h-36 w-36 sm:h-44 sm:w-44 overflow-hidden rounded-full border-4 shadow-xl transition-all duration-300",
              isAiSpeaking
                ? "border-emerald-500 ring-4 ring-emerald-300/50 scale-105"
                : isRecording
                  ? "border-rose-500 ring-4 ring-rose-300/50 scale-105"
                  : isAiResponding
                    ? "border-brand-500 ring-4 ring-brand-300/40"
                    : "border-white ring-2 ring-line/80",
            )}
          >
            {!imgError ? (
              <img
                src={persona.avatarUrl}
                alt={persona.name}
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-linear-to-tr from-brand-700 to-brand-900 text-3xl font-black text-white">
                {persona.name.charAt(0)}
              </div>
            )}
          </div>
        </div>

        {/* Character Name & Role Description */}
        <div className="mt-5 space-y-1">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-ink">
            {persona.name}
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-brand-700">
            {persona.role}
          </p>
          <p className="text-[11px] text-ink-muted">
            {scenario?.title || "Conversational English"}
          </p>
        </div>

        {/* Real-time Status Pill with Animated Soundbars */}
        <div className="mt-4 flex items-center justify-center">
          <div
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold shadow-xs transition-all",
              isAiSpeaking
                ? "bg-emerald-500 text-white shadow-emerald-500/20"
                : isRecording
                  ? "bg-rose-500 text-white animate-pulse shadow-rose-500/20"
                  : isAiResponding
                    ? "bg-brand-900 text-white"
                    : "border border-line bg-white/90 text-ink-muted backdrop-blur-xs",
            )}
          >
            {isAiSpeaking && (
              <span className="flex items-center gap-0.5">
                <span className="h-2 w-0.5 rounded bg-white animate-[pulse_0.4s_infinite]" />
                <span className="h-3.5 w-0.5 rounded bg-white animate-[pulse_0.3s_infinite_0.1s]" />
                <span className="h-2 w-0.5 rounded bg-white animate-[pulse_0.5s_infinite_0.2s]" />
              </span>
            )}
            {isRecording && <span className="h-2 w-2 rounded-full bg-white animate-ping" />}
            {isAiResponding && <DolphinSpinner size={13} className="text-white" />}
            <span>{getStatusText()}</span>

            {/* Quick stop AI speaking button */}
            {isAiSpeaking && (
              <button
                type="button"
                onClick={onStopSpeech}
                className="ml-1 rounded-full bg-emerald-600 p-0.5 hover:bg-emerald-700 cursor-pointer"
                title="Mute AI voice"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        {/* Retry Badge when practicing a specific turn */}
        {retryingTurn && !isRecording && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-1.5 text-xs text-brand-950 shadow-2xs">
            <span className="font-semibold">
              Practicing retry: &ldquo;{retryingTurn.content}&rdquo;
            </span>
            <button
              type="button"
              onClick={onCancelRetry}
              className="rounded p-0.5 text-brand-600 hover:bg-brand-100 cursor-pointer"
              title="Cancel retry"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Live Subtitles / Spoken Speech Preview (Subtle Closed Captions Card) */}
        {showSubtitles && (
          <div className="mt-4 w-full max-w-xl transition-all duration-200">
            {lastAiTurn && (
              <div className="rounded-2xl border border-line/80 bg-white/80 p-3.5 sm:p-4 text-center shadow-xs backdrop-blur-sm">
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold text-ink-muted uppercase tracking-wider mb-1">
                  <Sparkles size={11} className="text-brand-600" />
                  <span>{persona.name} said:</span>
                </div>
                <p
                  className={cn(
                    "text-xs sm:text-sm font-medium leading-relaxed text-ink transition-colors",
                    isAiSpeaking && speakingText === lastAiTurn.content && "text-brand-900 font-semibold",
                  )}
                >
                  &ldquo;{lastAiTurn.content}&rdquo;
                </p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSpeak(lastAiTurn.content)}
                    className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-brand-800 hover:bg-brand-50 transition cursor-pointer"
                    title="Listen to this line again"
                  >
                    <Volume2 size={12} />
                    <span>Listen</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Suggested Starter Chips (to inspire the student if hesitant) */}
      {!isRecording && suggestedReplies.length > 0 && (
        <div className="mx-auto w-full max-w-xl pb-2">
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-ink-muted mb-1.5">
            <Lightbulb size={12} className="text-amber-500" />
            <span>Need inspiration? You can say:</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {suggestedReplies.slice(0, 2).map((starter, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSpeak(starter)}
                className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-white/90 px-3 py-1 text-xs text-ink transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-900 cursor-pointer shadow-2xs"
                title="Click to hear how to say this"
              >
                <Volume2 size={11} className="text-brand-600 opacity-60 group-hover:opacity-100" />
                <span className="italic line-clamp-1">&ldquo;{starter}&rdquo;</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Error Banner if mic/session failed */}
      {recorderError && (
        <div className="mx-auto mb-2 flex w-full max-w-md items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 shadow-xs">
          <div className="flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0 text-rose-600" />
            <span>{recorderError}</span>
          </div>
          <div className="flex items-center gap-1">
            {hasLastBlob && (
              <button
                type="button"
                onClick={onRetryBlob}
                className="font-bold text-rose-700 hover:underline"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={onClearError}
              className="p-1 text-rose-500 hover:text-rose-700"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Call Controls Dock */}
      <div className="mx-auto flex w-full max-w-md items-center justify-center gap-6 sm:gap-8 pt-2">
        {/* Left Action: Cancel / Restart Session */}
        {isRecording ? (
          <button
            type="button"
            onClick={onCancelRecord}
            className="grid h-12 w-12 place-items-center rounded-full border border-line bg-white text-ink-muted shadow-sm hover:bg-surface-muted hover:text-ink cursor-pointer transition"
            title="Cancel recording (Esc)"
          >
            <X size={20} />
          </button>
        ) : onTriggerReset ? (
          <button
            type="button"
            onClick={onTriggerReset}
            disabled={isBusy}
            className="grid h-12 w-12 place-items-center rounded-full border border-line bg-white text-ink-muted shadow-sm hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900 disabled:opacity-40 cursor-pointer transition"
            title="Restart call with this character"
          >
            <RotateCcw size={18} />
          </button>
        ) : (
          <div className="h-12 w-12" />
        )}

        {/* Center Primary Action: Big Microphone Button */}
        <button
          type="button"
          onClick={handleMicClick}
          disabled={isBusy && !isRecording}
          aria-label={isRecording ? "Stop recording and reply" : "Start speaking"}
          className={cn(
            "relative grid h-18 w-18 sm:h-20 sm:w-20 place-items-center rounded-full text-white shadow-xl transition-all duration-200 cursor-pointer disabled:cursor-not-allowed",
            isRecording
              ? "bg-rose-600 hover:bg-rose-700 ring-4 ring-rose-400/40 scale-105"
              : isBusy
                ? "bg-slate-400 opacity-80"
                : "bg-brand-600 hover:bg-brand-700 hover:scale-105 active:scale-95 ring-4 ring-brand-300/40 shadow-brand-600/30",
          )}
        >
          {isRecording ? (
            <Square size={26} className="fill-white" />
          ) : isSending || isAiResponding ? (
            <DolphinSpinner size={28} />
          ) : (
            <Mic size={30} />
          )}
        </button>

        {/* Right Action: End & Review Call Button */}
        {onCompleteSession ? (
          <button
            type="button"
            onClick={onCompleteSession}
            disabled={isBusy}
            className={cn(
              "grid h-12 w-12 place-items-center rounded-full border shadow-sm transition cursor-pointer disabled:opacity-40",
              hasUserTurns
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-950"
                : "border-line bg-white text-ink-muted hover:bg-surface-muted hover:text-ink",
            )}
            title="End call and review detailed report"
          >
            {isCompleting ? (
              <DolphinSpinner size={18} className="text-emerald-700" />
            ) : (
              <PhoneOff size={18} />
            )}
          </button>
        ) : (
          <div className="h-12 w-12" />
        )}
      </div>

      {/* Transcript Sliding Drawer for quick inspection during the call */}
      {showTranscriptDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-brand-950/30 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <History size={16} className="text-brand-600" />
                <h3 className="text-sm font-bold text-ink">Dialogue Transcript</h3>
                <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold text-ink-muted">
                  {turns.length} turns
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTranscriptDrawer(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {turns.map((turn, idx) => (
                <div
                  key={turn.id || idx}
                  className={cn(
                    "flex flex-col gap-1 rounded-xl p-3 text-xs leading-relaxed",
                    turn.role === "assistant"
                      ? "border border-line bg-surface-muted/60 text-ink"
                      : "border border-brand-200 bg-brand-50/70 text-brand-950 ml-4",
                  )}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted">
                    <span>{turn.role === "assistant" ? persona.name : "You"}</span>
                    {turn.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => onSpeak(turn.content)}
                        className="text-brand-700 hover:text-brand-900 cursor-pointer"
                        title="Listen"
                      >
                        <Volume2 size={12} />
                      </button>
                    )}
                  </div>
                  <p className="font-medium">{turn.content}</p>
                </div>
              ))}
            </div>

            {/* Drawer Footer */}
            <div className="border-t border-line p-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowTranscriptDrawer(false)}
                className="w-full font-bold"
              >
                Close Transcript
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
