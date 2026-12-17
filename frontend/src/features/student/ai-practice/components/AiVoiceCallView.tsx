import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Captions,
  CheckCircle2,
  Gauge,
  Hand,
  History,
  Lightbulb,
  Loader2,
  Mic,
  PhoneOff,
  Play,
  ClipboardCheck,
  Square,
  Target,
  Volume2,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { MicWave } from "./MicWave";
import { useTranslation } from "@/shared/i18n";
import { getScenarioPersona } from "../data/scenarios";
import { isFreeChat } from "../data/freeChat";
import type {
  AiCallState,
  AiConversationTurn,
  AiObjective,
  AiScenarioPreset,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";
import type { VadDebugInfo } from "../hooks/useVoiceRecorder";

/** Everything the call screen can be doing, resolved by the workspace. */
export type CallStatus =
  | "aiSpeaking"
  | "yourTurn"
  /** The microphone is opening: nothing is recorded yet. */
  | "connecting"
  | "listening"
  | "finishing"
  | "thinking"
  | "paused"
  | "completing"
  /** Every goal done or turn limit reached, and the goodbye has been said. */
  | "ended";

export type SpeakingMode = "handsFree" | "tap";

/** One contextual helper at a time, shown in place of the status line. */
export interface CallHelper {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Adds a small speaker button that reads this sentence aloud (hints). */
  speakText?: string;
  /** Vietnamese meaning shown under the text (guided mode). */
  textVi?: string | null;
  /** Shows the next idea when there are several ("1/3"); each one goes in a different direction. */
  onNext?: () => void;
  nextLabel?: string;
  tone?: "neutral" | "warning";
}

interface AiVoiceCallViewProps {
  scenario: Partial<AiScenarioPreset> | null;
  turns: AiConversationTurn[];
  status: CallStatus;
  mode: SpeakingMode;
  speakingText: string | null;
  showSubtitles: boolean;
  /** 0–1 live microphone level. */
  micLevel: number;
  /** 0–1 countdown before a hands-free turn is sent. */
  silenceProgress: number;
  helper: CallHelper | null;
  /** First-run explainer; the call only starts listening after "Start call". */
  showIntro: boolean;
  blocked: boolean;
  /** The gate is for a conversation picked up again, not the first-run explainer: "Continue" instead of "Start". */
  isResume?: boolean;
  onStartCall: () => void;
  /** Pause/resume (hands-free) or start/stop recording (tap). */
  onPrimary: () => void;
  /** Tap on the voice core: interrupt the AI, or send now while talking. */
  onAvatarTap: () => void;
  onEndCall?: () => void;
  onSpeak: (text: string) => void;
  /** Shows a sentence the learner can say; undefined when there is nothing to offer now. */
  onHint?: () => void;
  onToggleSubtitles?: () => void;
  onOpenTranscript?: () => void;
  isTranscriptOpen?: boolean;
  /** Mission goals and turn budget; null for older sessions. */
  callState?: AiCallState | null;
  /** "Keep talking" after the call ended (once per call). */
  onExtend?: () => void;
  isExtending?: boolean;
  /** Guided (beginner) mode: show the Vietnamese meaning under the subtitle. */
  showVietnamese?: boolean;
  /** Playback speed (0.8x, 1.0x, 1.2x) */
  speechSpeed?: number;
  onChangeSpeechSpeed?: (speed: number) => void;
  /** Switch between hands-free and tap to talk. */
  onToggleMode?: () => void;
  /** Hands-free detector numbers (`?vadDebug=1`): shown in a corner to tune turn-taking. */
  vadDebug?: VadDebugInfo | null;
}

export function AiVoiceCallView({
  scenario,
  turns,
  status,
  mode,
  speakingText,
  showSubtitles,
  micLevel,
  silenceProgress,
  helper,
  showIntro,
  blocked,
  isResume = false,
  onStartCall,
  onPrimary,
  onAvatarTap,
  onEndCall,
  onSpeak,
  onHint,
  onToggleSubtitles,
  onOpenTranscript,
  isTranscriptOpen = false,
  callState = null,
  onExtend,
  isExtending = false,
  showVietnamese = false,
  speechSpeed = 1.0,
  onChangeSpeechSpeed,
  onToggleMode,
  vadDebug = null,
}: AiVoiceCallViewProps) {
  const { t } = useTranslation();
  const persona = getScenarioPersona(scenario);
  // Free chat: no goals or limit, so the call has no mission to announce and only the learner ends it.
  const freeChat = isFreeChat(scenario?.id);
  const [isConfirmEndOpen, setIsConfirmEndOpen] = useState(false);

  const getStatusText = (): string => {
    switch (status) {
      case "aiSpeaking":
        return t("studentHome:call.aiSpeaking", {
          name: persona.name,
          defaultValue: `${persona.name} is speaking…`,
        });
      case "yourTurn":
        return mode === "handsFree"
          ? t("studentHome:call.yourTurnHandsFree", "Your turn to speak")
          : t("studentHome:call.yourTurnTap", "Tap the mic and speak");
      case "connecting":
        return t("studentHome:call.connecting", "Getting your mic ready…");
      case "listening":
        return mode === "handsFree"
          ? t("studentHome:call.listeningHandsFree", "Listening to your voice…")
          : t("studentHome:call.listeningTap", "Listening… tap ■ to send");
      case "finishing":
        return t("studentHome:call.finishing", "Processing your response…");
      case "thinking":
        return t("studentHome:call.thinking", {
          name: persona.name,
          defaultValue: `${persona.name} is thinking…`,
        });
      case "paused":
        return t("studentHome:call.paused", "Paused · tap ▶ to resume");
      case "completing":
        return t("studentHome:call.completing", "Analyzing your conversation…");
      case "ended":
        return t("studentHome:call.ended", "Call completed");
    }
  };

  const lastAiTurn = [...turns].reverse().find((t) => t.role === "assistant");
  const subtitle =
    status === "aiSpeaking" && speakingText
      ? speakingText
      : lastAiTurn?.content;

  const isAiSpeaking = status === "aiSpeaking";
  const isUserTalking = status === "listening" || status === "finishing";
  const isRecordingTap = mode === "tap" && isUserTalking;
  const isWaitingForAi = status === "thinking" || status === "completing";
  const isEnded = status === "ended";
  const objectives = callState?.objectives ?? [];

  const waveActionHint = isAiSpeaking
    ? t("studentHome:call.tapToInterrupt")
    : isUserTalking
      ? t("studentHome:call.tapWhenDone")
      : undefined;

  // Spacebar hotkey
  useEffect(() => {
    if (showIntro || isEnded || blocked || isConfirmEndOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))
      ) {
        return;
      }
      e.preventDefault();
      if (isAiSpeaking || isUserTalking) onAvatarTap();
      else if (!isWaitingForAi) onPrimary();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    showIntro,
    blocked,
    isConfirmEndOpen,
    isEnded,
    isAiSpeaking,
    isUserTalking,
    isWaitingForAi,
    onAvatarTap,
    onPrimary,
  ]);

  const handleNextSpeed = () => {
    if (!onChangeSpeechSpeed) return;
    if (speechSpeed === 1.0) onChangeSpeechSpeed(0.8);
    else if (speechSpeed === 0.8) onChangeSpeechSpeed(1.2);
    else onChangeSpeechSpeed(1.0);
  };

  return (
    <div className="relative flex h-full select-none flex-col items-center justify-between overflow-hidden bg-white text-slate-900">
      {/* 1. Subtle, gentle stage lighting */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[580px] h-[400px] bg-gradient-to-b from-sky-100/40 via-indigo-50/20 to-transparent rounded-full blur-[90px]"
      />

      {vadDebug && <VadDebugPanel info={vadDebug} />}

      {/* 2. Top Header: Mission Progress */}
      {objectives.length > 0 && !showIntro && (
        <div className="relative z-10 w-full shrink-0 pt-2 pb-1">
          <GoalStepper objectives={objectives} callState={callState} />
        </div>
      )}

      {/* 3. Center Stage: Volumetric Voice Core + Dialogue */}
      <div inert={isConfirmEndOpen} className={cn(
        "relative z-10 flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overscroll-contain px-3 py-2 text-center",
        (showIntro || isEnded) && "hidden",
      )}>
        <div className="my-auto flex w-full max-w-2xl shrink-0 flex-col items-center justify-center">

          {/* Volumetric Fluid Voice Core (ChatGPT Voice / Siri Orb Style) */}
          <div className={cn("relative my-2 flex items-center justify-center [@media(max-height:500px)]:hidden", isTranscriptOpen && "max-md:hidden")}>
            <button
              type="button"
              onClick={waveActionHint ? onAvatarTap : undefined}
              disabled={!waveActionHint}
              aria-label={waveActionHint ?? `${persona.name} voice orb`}
              title={waveActionHint}
              className={cn(
                "group relative size-[min(31dvh,14rem)] sm:size-[min(32dvh,16rem)] md:size-[min(33dvh,18rem)] [@media(max-height:620px)]:size-24 flex items-center justify-center p-0 border-0 bg-transparent outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-95",
                waveActionHint ? "cursor-pointer" : "cursor-default",
              )}
            >
              <VolumetricVoiceOrb
                status={status}
                isAiSpeaking={isAiSpeaking}
                isUserTalking={isUserTalking}
                isWaitingForAi={isWaitingForAi}
                micLevel={micLevel}
              />

              {/* Tap to interrupt hint tooltip */}
              {isAiSpeaking && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-2xs backdrop-blur-xs transition group-hover:scale-105 pointer-events-none">
                  {t("studentHome:call.tapToInterrupt")}
                </span>
              )}

              {/* Hands-free: the turn is sent when the ring around the orb closes */}
              {mode === "handsFree" && (
                <SendCountdownRing
                  visible={status === "finishing"}
                  progress={status === "finishing" ? silenceProgress : 0}
                />
              )}
            </button>
          </div>

          {/* 4. Anchored Dialogue Stage (Zero-Void) */}
          <div className={cn("mt-2 flex w-full flex-col items-center justify-center px-1 sm:px-4", isTranscriptOpen && "max-md:mt-0")}>
            {showSubtitles && subtitle ? (
              <div className="animate-in fade-in-50 duration-200 flex flex-col items-center max-w-xl">
                <div className="flex items-center justify-center gap-2">
                  <p
                    className={cn(
                      "text-base sm:text-xl md:text-2xl font-bold tracking-tight leading-relaxed transition-colors",
                      isTranscriptOpen && "max-md:text-sm max-md:leading-snug",
                      isAiSpeaking ? "text-slate-900" : "text-slate-700",
                    )}
                  >
                    &ldquo;{subtitle}&rdquo;
                  </p>
                  {isAiSpeaking && (
                    <button
                      type="button"
                      onClick={() => onSpeak(subtitle)}
                      aria-label={t("studentHome:call.replaySentence")}
                      title={t("studentHome:call.replaySentence")}
                      className="grid size-7 shrink-0 place-items-center rounded-full text-brand-600 transition hover:bg-brand-50 hover:text-brand-800 cursor-pointer"
                    >
                      <Volume2 size={16} />
                    </button>
                  )}
                </div>

                {showVietnamese &&
                  lastAiTurn?.contentVi &&
                  subtitle === lastAiTurn.content && (
                    <p
                      lang="vi"
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200/80 px-3.5 py-0.5 text-xs sm:text-sm font-medium text-slate-700 shadow-2xs"
                    >
                      <span className="text-xs">🇻🇳</span>
                      <span>{lastAiTurn.contentVi}</span>
                    </p>
                  )}
              </div>
            ) : (
              /* When subtitles are off: Reassuring status with voice bars so screen is NEVER a blank void */
              <div className="flex flex-col items-center gap-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-slate-50 border border-slate-200/80 px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs">
                  <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{getStatusText()}</span>
                </div>
                {!showSubtitles && (
                  <p className="text-[11px] text-slate-400">
                    {t(
                      "studentHome:call.captionsHidden",
                      "Captions hidden · Tap CC to show them",
                    )}
                  </p>
                )}
              </div>
            )}

            {/* Contextual Single Hint (Clean, no duplicates, neutral harmony) */}
            {!showIntro && !isEnded && (
              <div className={cn("mt-3", isTranscriptOpen && "max-md:mt-1")}>
                {helper ? (
                  helper.onAction ? (
                    <button
                      type="button"
                      onClick={helper.onAction}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:border-slate-300 shadow-2xs transition cursor-pointer"
                    >
                      <Lightbulb size={13} className="shrink-0 text-amber-500" />
                      <span>{helper.text}</span>
                    </button>
                  ) : (
                    <div className="inline-flex max-w-md flex-col items-start gap-1 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2 text-left text-xs font-medium text-slate-800 shadow-2xs">
                      <div className="flex items-start gap-2">
                        <Lightbulb size={13} className="mt-0.5 shrink-0 text-amber-500" />
                        <span className="leading-snug">{helper.text}</span>
                        {helper.speakText && onSpeak && (
                          <button
                            type="button"
                            onClick={() => onSpeak(helper.speakText!)}
                            aria-label={t("studentHome:call.listenHint")}
                            className="mt-0.5 ml-1 shrink-0 cursor-pointer text-slate-500 hover:text-slate-900"
                          >
                            <Volume2 size={13} />
                          </button>
                        )}
                      </div>
                      {helper.textVi && (
                        <span className="pl-5 font-normal leading-snug text-slate-500">{helper.textVi}</span>
                      )}
                      {helper.onNext && (
                        <button
                          type="button"
                          onClick={helper.onNext}
                          className="cursor-pointer pl-5 font-semibold text-brand-700 hover:text-brand-800"
                        >
                          {t("studentHome:call.anotherIdea")}{helper.nextLabel ? ` · ${helper.nextLabel}` : ""}
                        </button>
                      )}
                    </div>
                  )
                ) : onHint && status === "yourTurn" ? (
                  <button
                    type="button"
                    onClick={onHint}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:border-slate-300 shadow-2xs transition cursor-pointer"
                  >
                    <Lightbulb size={13} className="text-amber-500" />
                    <span>{t("studentHome:call.needHint")}</span>
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. Unified 3-Block Dock (No redundant stacked bars) */}
      <div inert={isConfirmEndOpen} className={cn(
        "relative z-10 flex w-full flex-col items-center px-3",
        showIntro || isEnded
          ? "min-h-0 flex-1 overflow-y-auto py-4 [&>*]:my-auto [&>*]:shrink-0"
          : "shrink-0 pb-3 sm:pb-5 [@media(max-height:500px)]:pb-1",
      )}>
        {showIntro ? (
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-center shadow-lg">
            <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
              <Mic size={24} />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {isResume
                ? t("studentHome:call.resumeTitle", "Pick up where you left off")
                : freeChat
                  ? t("studentHome:freeChat.introTitle", "Say anything you like")
                  : t("studentHome:call.readyToBegin")}
            </h3>
            {isResume && lastAiTurn?.content && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {t("studentHome:call.resumeLastLine", {
                    name: persona.name,
                    defaultValue: `${persona.name} last said`,
                  })}
                </p>
                <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">
                  {lastAiTurn.content}
                </p>
                <button
                  type="button"
                  onClick={() => onSpeak(lastAiTurn.content)}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                >
                  <Volume2 size={14} />
                  {t("studentHome:call.hearAgain", "Hear again")}
                </button>
              </div>
            )}
            <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {isResume
                ? t(
                    "studentHome:call.resumeBody",
                    "Your conversation is saved. Continue when you are ready to talk.",
                  )
                : freeChat
                ? t("studentHome:freeChat.introBody", {
                    name: persona.name,
                    defaultValue: `No topic, no goals, no time limit. ${persona.name} is happy to listen. Tap the microphone, speak, then tap again to send. End the chat whenever you want.`,
                  })
                : mode === "handsFree"
                  ? t("studentHome:call.introHandsFree", { name: persona.name })
                  : t("studentHome:call.introTap")}
            </p>

            {objectives.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {t("studentHome:call.goals")}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {objectives.map((goal, idx) => (
                    <li
                      key={goal.text}
                      className="flex items-start gap-2 text-xs sm:text-sm text-slate-700"
                    >
                      <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-brand-600 text-white text-[10px] font-bold">
                        {idx + 1}
                      </span>
                      <span>{goal.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {onToggleMode && (
              <div className="mt-4 flex justify-center">
                <ModeSwitch mode={mode} onToggle={onToggleMode} />
              </div>
            )}

            <button
              type="button"
              onClick={onStartCall}
              className="mt-5 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 active:scale-[0.98]"
            >
              <Mic size={17} />
              {isResume
                ? t("studentHome:call.resumeButton", "Continue call")
                : freeChat
                  ? t("studentHome:freeChat.introButton", "Start chatting")
                  : t("studentHome:call.startSession")}
            </button>
          </div>
        ) : isEnded ? (
          <EndCard
            personaName={persona.name}
            callState={callState}
            isExtending={isExtending}
            onSeeFeedback={onEndCall}
            onExtend={callState?.canExtend ? onExtend : undefined}
          />
        ) : (
          <>
          {onToggleMode && (
            <div className="mb-3">
              <ModeSwitch
                mode={mode}
                onToggle={onToggleMode}
                // Switching drops a turn being recorded or sent: wait until it is done.
                disabled={isUserTalking || isWaitingForAi || status === "connecting"}
              />
            </div>
          )}
          {/* The Single, Unified 5-Block Ergonomic Dock */}
          <div className="flex items-center justify-center gap-2 sm:gap-6 rounded-full border border-slate-200/90 bg-white/95 px-3 sm:px-7 py-2.5 sm:py-3 shadow-xl backdrop-blur-md">
            {/* 1. Speaking Pace Button (Outermost Left) */}
            <button
              type="button"
              onClick={handleNextSpeed}
              title={`${t("studentHome:call.pace")}: ${speechSpeed}x`}
              aria-label={`${t("studentHome:call.pace")}: ${speechSpeed}x`}
              className="flex cursor-pointer flex-col items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-800 transition outline-none"
            >
              <span className="relative grid size-11 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-2xs hover:bg-slate-50 transition active:scale-95">
                <Gauge size={18} />
                <span className="absolute -top-1 -right-1 rounded-full bg-brand-600 px-1 py-0.2 text-[9px] font-bold text-white shadow-2xs">
                  {speechSpeed}x
                </span>
              </span>
              <span className="text-[10px]">{t("studentHome:call.pace")}</span>
            </button>

            {/* 2. Subtitles / CC Button (Inner Left) */}
            {onToggleSubtitles && (
              <button
                type="button"
                onClick={onToggleSubtitles}
                aria-label={showSubtitles ? t("studentHome:call.hideCC") : t("studentHome:call.showCC")}
                aria-pressed={showSubtitles}
                className={cn(
                  "flex cursor-pointer flex-col items-center gap-1 text-[11px] font-bold transition outline-none",
                  showSubtitles
                    ? "text-brand-700"
                    : "text-slate-500 hover:text-slate-800",
                )}
              >
                <span
                  className={cn(
                    "grid size-11 place-items-center rounded-full border transition active:scale-95 shadow-2xs",
                    showSubtitles
                      ? "border-brand-300 bg-brand-50 text-brand-600 shadow-brand-100"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <Captions size={18} />
                </span>
                <span className="text-[10px]">CC</span>
              </button>
            )}

            {/* 3. Hero Glowing Microphone Button (Center) */}
            <PrimaryButton
              status={status}
              mode={mode}
              isRecordingTap={isRecordingTap}
              isUserTalking={isUserTalking}
              micLevel={micLevel}
              onClick={onPrimary}
            />

            {/* 4. History / Transcript Drawer Button (Inner Right - Replacing Pace) */}
            {onOpenTranscript && (
              <button
                type="button"
                onClick={onOpenTranscript}
                aria-pressed={isTranscriptOpen}
                aria-label={t("studentHome:call.historyButton")}
                className="flex cursor-pointer flex-col items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-800 transition outline-none"
              >
                <span
                  className={cn(
                    "grid size-11 place-items-center rounded-full border shadow-2xs transition active:scale-95",
                    isTranscriptOpen
                      ? "border-brand-300 bg-brand-50 text-brand-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <History size={18} />
                </span>
                <span className="text-[10px]">{t("studentHome:call.historyLabel")}</span>
              </button>
            )}

            {/* 5. Safe End Button (Outermost Right) */}
            {onEndCall && (
              <button
                type="button"
                onClick={() => setIsConfirmEndOpen(true)}
                disabled={blocked || isWaitingForAi}
                aria-label={t("studentHome:call.finishSession")}
                className="flex cursor-pointer flex-col items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 transition outline-none disabled:opacity-40"
              >
                <span className="grid size-11 place-items-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 shadow-2xs hover:bg-rose-100 transition active:scale-95">
                  {status === "completing" ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <PhoneOff size={18} />
                  )}
                </span>
                <span className="text-[10px] text-rose-500">{t("studentHome:call.endLabel")}</span>
              </button>
            )}
          </div>
          </>
        )}
      </div>

      {/* Confirmation Dialog before manual ending */}
      {isConfirmEndOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3">
            <h4 className="text-base font-bold text-slate-900">
              {t("studentHome:call.confirmEndTitle", "Finish this speaking session?")}
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {t(
                "studentHome:call.confirmEndDesc",
                "Your conversation, pronunciation scores, and personalized feedback will be compiled into your session report.",
              )}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmEndOpen(false)}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                {t("studentHome:call.keepPracticing", "Continue speaking")}
              </button>
              <button
                type="button"
                disabled={blocked || isWaitingForAi}
                onClick={() => {
                  setIsConfirmEndOpen(false);
                  onEndCall?.();
                }}
                className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-rose-700 shadow-sm cursor-pointer"
              >
                {t("studentHome:call.endCallNow", "End & Review")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Volumetric 3D Voice Sphere (Gentle, Pastel, Organic)
 * Renders a soothing, serene 3D glowing pearl sphere with gentle pastel tones,
 * calm breathing physics, soft satin specular shine, and subtle ethereal acoustic shockwaves.
 */
function VolumetricVoiceOrb({
  status,
  isAiSpeaking,
  isUserTalking,
  isWaitingForAi,
  micLevel,
}: {
  status: CallStatus;
  isAiSpeaking: boolean;
  isUserTalking: boolean;
  isWaitingForAi: boolean;
  micLevel: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | 0>(0);
  const phaseRef = useRef<number>(0);
  const rippleCooldownRef = useRef<number>(0);
  const shockwavesRef = useRef<
    Array<{ r: number; opacity: number; speed: number; color: string }>
  >([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = window.devicePixelRatio || 1;

    const updateSize = () => {
      dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (targetW > 0 && targetH > 0) {
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
      }
    };

    updateSize();
    window.addEventListener("resize", updateSize);

    const render = () => {
      updateSize();
      const width = canvas.width;
      const height = canvas.height;
      if (width === 0 || height === 0) {
        animFrameRef.current = requestAnimationFrame(render);
        return;
      }
      const cx = width / 2;
      const cy = height / 2;

      ctx.clearRect(0, 0, width, height);

      // Phase & time physics — Slow, gentle, zen breathing pace (~3x slower than before)
      const speed = isAiSpeaking ? 0.015 : isUserTalking ? 0.012 : 0.008;
      phaseRef.current += speed;
      const phase = phaseRef.current;

      // Base radius (sleek proportion of the viewport)
      const baseR = Math.min(width, height) * 0.32;

      // Dynamic surface amplitude — Ultra-subtle, serene breathing (1.2px - 3.5px max)
      let dynamicAmp = 1.2 * dpr;
      if (isAiSpeaking) {
        dynamicAmp = (1.8 + Math.sin(phase * 0.9) * 1.0) * dpr;
      } else if (isUserTalking) {
        const energy = Math.max(0.05, Math.min(micLevel * 1.2, 0.8));
        dynamicAmp = (1.5 + energy * 2.5) * dpr;
      } else if (isWaitingForAi) {
        dynamicAmp = (1.0 + Math.sin(phase * 1.1) * 0.8) * dpr;
      } else if (status === "paused") {
        dynamicAmp = 0.8 * dpr;
      }

      // 1. Subtle, Ethereal Acoustic Shockwaves (Gentle, rare, slow-moving)
      rippleCooldownRef.current += 1;
      const shockwaves = shockwavesRef.current;
      const cooldownThreshold = isAiSpeaking ? 160 : isUserTalking ? 130 : 260;

      if (rippleCooldownRef.current > cooldownThreshold && shockwaves.length < 2) {
        rippleCooldownRef.current = 0;
        shockwaves.push({
          r: baseR * 0.95,
          opacity: 0.28,
          speed: 0.38 * dpr, // Very slow, graceful expansion
          color: isUserTalking
            ? "rgba(52, 211, 153,"
            : isWaitingForAi
              ? "rgba(167, 139, 250,"
              : "rgba(56, 189, 248,",
        });
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += sw.speed;
        sw.opacity -= 0.0035; // Gentle, lingering fadeout

        if (sw.opacity <= 0 || sw.r > baseR * 1.55) {
          shockwaves.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(cx, cy, sw.r, 0, Math.PI * 2);
        ctx.strokeStyle = `${sw.color}${sw.opacity})`;
        ctx.lineWidth = 1.2 * dpr;
        ctx.stroke();
      }

      // 2. Soft Ambient Bloom Aura (Delicate, low-contrast pastel glow)
      const glowGrad = ctx.createRadialGradient(
        cx,
        cy,
        baseR * 0.4,
        cx,
        cy,
        baseR * 1.5,
      );
      if (isUserTalking) {
        glowGrad.addColorStop(0, "rgba(52, 211, 153, 0.22)");
        glowGrad.addColorStop(0.5, "rgba(45, 212, 191, 0.1)");
        glowGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else if (isWaitingForAi) {
        glowGrad.addColorStop(0, "rgba(167, 139, 250, 0.2)");
        glowGrad.addColorStop(0.5, "rgba(129, 140, 248, 0.09)");
        glowGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else {
        glowGrad.addColorStop(0, "rgba(56, 189, 248, 0.22)");
        glowGrad.addColorStop(0.5, "rgba(129, 140, 248, 0.11)");
        glowGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 1.5, 0, Math.PI * 2);
      ctx.fill();

      // 3. Fluid Organic Sphere Outline (Gentle harmonic surface, retains full sphere shape)
      ctx.save();
      ctx.beginPath();
      const numPoints = 120;
      for (let i = 0; i <= numPoints; i++) {
        const theta = (i / numPoints) * Math.PI * 2;
        // Calm organic surface wave: small harmonic perturbation
        const surfaceWave =
          Math.sin(theta + phase * 1.1) * (dynamicAmp * 0.5) +
          Math.cos(theta * 2 - phase * 0.7) * (dynamicAmp * 0.35) +
          Math.sin(theta * 3 + phase * 1.3) * (dynamicAmp * 0.15);
        const r = baseR + surfaceWave;
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      // Clip inside the organic sphere for layered 3D volumetric rendering
      ctx.clip();

      // 4. Internal Luminous White Core & Prismatic Translucent Rim
      // Core radial gradient (65% Pure Luminous White light at center!)
      const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseR * 1.05);
      coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
      coreGrad.addColorStop(0.35, "rgba(255, 255, 255, 0.92)");
      coreGrad.addColorStop(0.6, "rgba(244, 248, 255, 0.75)");
      if (isUserTalking) {
        coreGrad.addColorStop(0.85, "rgba(209, 250, 229, 0.45)");
        coreGrad.addColorStop(1, "rgba(110, 231, 183, 0.28)");
      } else if (isWaitingForAi) {
        coreGrad.addColorStop(0.85, "rgba(238, 242, 255, 0.45)");
        coreGrad.addColorStop(1, "rgba(196, 181, 253, 0.28)");
      } else {
        coreGrad.addColorStop(0.85, "rgba(224, 242, 254, 0.45)");
        coreGrad.addColorStop(1, "rgba(186, 230, 253, 0.28)");
      }
      ctx.fillStyle = coreGrad;
      ctx.fillRect(
        cx - baseR * 1.2,
        cy - baseR * 1.2,
        baseR * 2.4,
        baseR * 2.4,
      );

      // Swirling delicate rim energy pool 1 (Rotates smoothly clockwise)
      const swirl1X = cx + Math.cos(phase * 0.6) * (baseR * 0.45);
      const swirl1Y = cy + Math.sin(phase * 0.6) * (baseR * 0.45);
      const swirl1Grad = ctx.createRadialGradient(
        swirl1X,
        swirl1Y,
        0,
        swirl1X,
        swirl1Y,
        baseR * 0.75,
      );
      if (isUserTalking) {
        swirl1Grad.addColorStop(0, "rgba(52, 211, 153, 0.4)");
        swirl1Grad.addColorStop(0.55, "rgba(45, 212, 191, 0.15)");
        swirl1Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else if (isWaitingForAi) {
        swirl1Grad.addColorStop(0, "rgba(167, 139, 250, 0.38)");
        swirl1Grad.addColorStop(0.55, "rgba(196, 181, 253, 0.15)");
        swirl1Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else {
        swirl1Grad.addColorStop(0, "rgba(56, 189, 248, 0.38)");
        swirl1Grad.addColorStop(0.55, "rgba(129, 140, 248, 0.14)");
        swirl1Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = swirl1Grad;
      ctx.fillRect(
        cx - baseR * 1.2,
        cy - baseR * 1.2,
        baseR * 2.4,
        baseR * 2.4,
      );

      // Swirling delicate rim energy pool 2 (Rotates smoothly counter-clockwise)
      const swirl2X = cx + Math.cos(-phase * 0.75) * (baseR * 0.48);
      const swirl2Y = cy + Math.sin(-phase * 0.75) * (baseR * 0.48);
      const swirl2Grad = ctx.createRadialGradient(
        swirl2X,
        swirl2Y,
        0,
        swirl2X,
        swirl2Y,
        baseR * 0.7,
      );
      if (isUserTalking) {
        swirl2Grad.addColorStop(0, "rgba(45, 212, 191, 0.35)");
        swirl2Grad.addColorStop(0.6, "rgba(56, 189, 248, 0.12)");
        swirl2Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else if (isWaitingForAi) {
        swirl2Grad.addColorStop(0, "rgba(196, 181, 253, 0.35)");
        swirl2Grad.addColorStop(0.6, "rgba(129, 140, 248, 0.12)");
        swirl2Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      } else {
        swirl2Grad.addColorStop(0, "rgba(167, 139, 250, 0.35)");
        swirl2Grad.addColorStop(0.6, "rgba(56, 189, 248, 0.12)");
        swirl2Grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = swirl2Grad;
      ctx.fillRect(
        cx - baseR * 1.2,
        cy - baseR * 1.2,
        baseR * 2.4,
        baseR * 2.4,
      );

      // 5. 3D Glass Fresnel Rim (Refraction edge effect, gentle and soft)
      const rimGrad = ctx.createRadialGradient(
        cx,
        cy,
        baseR * 0.7,
        cx,
        cy,
        baseR * 1.01,
      );
      rimGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      rimGrad.addColorStop(0.7, "rgba(255, 255, 255, 0.2)");
      rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.92)");
      ctx.fillStyle = rimGrad;
      ctx.fillRect(
        cx - baseR * 1.2,
        cy - baseR * 1.2,
        baseR * 2.4,
        baseR * 2.4,
      );

      // 6. Satin Specular Highlight (Soft, luminous pearl shine at upper-left)
      const specX = cx - baseR * 0.32;
      const specY = cy - baseR * 0.32;
      const specGrad = ctx.createRadialGradient(
        specX,
        specY,
        0,
        specX,
        specY,
        baseR * 0.52,
      );
      specGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
      specGrad.addColorStop(0.4, "rgba(255, 255, 255, 0.48)");
      specGrad.addColorStop(0.75, "rgba(255, 255, 255, 0.08)");
      specGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(specX, specY, baseR * 0.52, 0, Math.PI * 2);
      ctx.fill();

      // Gentle secondary bounce light (Bottom-right soft reflection)
      const bounceX = cx + baseR * 0.36;
      const bounceY = cy + baseR * 0.36;
      const bounceGrad = ctx.createRadialGradient(
        bounceX,
        bounceY,
        0,
        bounceX,
        bounceY,
        baseR * 0.38,
      );
      bounceGrad.addColorStop(0, "rgba(255, 255, 255, 0.3)");
      bounceGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = bounceGrad;
      ctx.beginPath();
      ctx.arc(bounceX, bounceY, baseR * 0.38, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // Exit clip

      // 7. Slender Hairline Glass Rim (Delicate, clean boundary)
      ctx.beginPath();
      for (let i = 0; i <= numPoints; i++) {
        const theta = (i / numPoints) * Math.PI * 2;
        const surfaceWave =
          Math.sin(theta + phase * 1.1) * (dynamicAmp * 0.5) +
          Math.cos(theta * 2 - phase * 0.7) * (dynamicAmp * 0.35) +
          Math.sin(theta * 3 + phase * 1.3) * (dynamicAmp * 0.15);
        const r = baseR + surfaceWave;
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
      ctx.lineWidth = 1.0 * dpr;
      ctx.stroke();

      animFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", updateSize);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [status, isAiSpeaking, isUserTalking, isWaitingForAi, micLevel]);

  return (
    <div className="relative size-full flex items-center justify-center">
      {/* Background breathing aura (Soft, delicate, low opacity) */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 m-auto size-48 sm:size-56 rounded-full blur-3xl transition-all duration-1000",
          isAiSpeaking
            ? "bg-sky-400/20 scale-105"
            : isUserTalking
              ? "bg-emerald-400/20 scale-110"
              : isWaitingForAi
                ? "bg-indigo-400/15 scale-95 animate-pulse"
                : "bg-sky-200/15 scale-95",
        )}
      />

      <canvas
        ref={canvasRef}
        className="relative z-10 size-full block cursor-pointer"
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}

/** Compact, goal stepper with current/upcoming task prompt */
function GoalStepper({
  objectives,
  callState,
}: {
  objectives: AiObjective[];
  callState?: AiCallState | null;
}) {
  const { t } = useTranslation();
  const done = objectives.filter((g) => g.completed).length;
  const turnsLeft =
    callState && callState.maxUserTurns > 0
      ? Math.max(0, callState.maxUserTurns - callState.userTurnCount)
      : null;

  const currentIdx = objectives.findIndex((g) => !g.completed);
  const currentGoal = currentIdx !== -1 ? objectives[currentIdx] : null;

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-1.5">
      {/* 1. Progress Bar Pill */}
      <div
        role="region"
        aria-label={`${t("studentHome:call.goals")} ${done}/${objectives.length}`}
        className="flex w-full items-center justify-between gap-1 px-2 sm:gap-3 sm:px-4 py-1.5 rounded-full bg-slate-50/80 border border-slate-200/70 text-xs shadow-2xs backdrop-blur-xs"
      >
        <div className="flex items-center gap-1.5 text-slate-700 font-semibold shrink-0">
          <Target size={14} className="text-amber-500" />
          <span>{t("studentHome:call.goals")}</span>
          <span className="text-brand-700 font-bold">
            {done}/{objectives.length}
          </span>
        </div>

        <div className="hidden flex-1 items-center gap-1.5 max-w-xs xs:flex">
          {objectives.map((obj, i) => (
            <div
              key={i}
              title={obj.text}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-all duration-300",
                obj.completed ? "bg-emerald-500 shadow-xs" : "bg-slate-200",
              )}
            />
          ))}
        </div>

        {turnsLeft != null && (
          <span className="text-[11px] font-medium text-slate-500 shrink-0">
            {t("studentHome:call.turnsLeft", { count: turnsLeft })}
          </span>
        )}
      </div>

      {/* 2. Upcoming / Current Mission Goal Under the Bar */}
      {currentGoal ? (
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border border-slate-200/80 text-xs text-slate-700 shadow-2xs backdrop-blur-xs max-w-full transition-all animate-in fade-in-50 duration-200">
          <Target size={13} className="text-brand-600 shrink-0" />
          <span className="font-bold text-slate-800 shrink-0">
            {t("studentHome:call.goalIndex", { number: currentIdx + 1 })}
          </span>
          <span className="font-medium text-slate-600 truncate" title={currentGoal.text}>
            {currentGoal.text}
          </span>
        </div>
      ) : done > 0 && done === objectives.length ? (
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50/90 border border-emerald-200/80 text-xs font-semibold text-emerald-700 shadow-2xs backdrop-blur-xs animate-in fade-in-50 duration-200">
          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
          <span>{t("studentHome:call.goalsDone", { count: objectives.length })}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Ergonomic Primary Microphone Button (Tactile white button, does not clash with the Orb) */
function PrimaryButton({
  status,
  mode,
  isRecordingTap,
  isUserTalking,
  micLevel,
  onClick,
}: {
  status: CallStatus;
  mode: SpeakingMode;
  isRecordingTap: boolean;
  /** The mic is recording the learner (talking, or the short wait before a hands-free turn is sent). */
  isUserTalking: boolean;
  micLevel: number;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  // Tap mode: a second tap while the mic is still opening would have nothing to stop.
  const isBusy =
    status === "thinking" ||
    status === "completing" ||
    (mode === "tap" && status === "connecting");

  let icon = <Mic size={26} className="text-brand-600 transition group-hover:scale-105" />;
  let label = t("studentHome:call.pauseSpeaking");
  if (mode === "handsFree") {
    if (status === "paused") {
      icon = <Play size={24} className="translate-x-0.5 fill-brand-600 text-brand-600" />;
      label = t("studentHome:call.resumeSpeaking");
    }
    // Recording: sound-wave bars jump with the voice where the mic icon was.
    if (isUserTalking) icon = <MicWave level={micLevel} bars={5} className="text-emerald-600" />;
  } else if (isRecordingTap) {
    // Stop square in the middle (that is what a tap does), the wave on both sides.
    icon = (
      <span className="flex items-center gap-1.5 text-white">
        <MicWave level={micLevel} bars={[0.45, 0.75, 1]} className="h-6 gap-[2px]" />
        <Square size={16} className="shrink-0 fill-current" />
        <MicWave level={micLevel} bars={[1, 0.75, 0.45]} className="h-6 gap-[2px]" />
      </span>
    );
    label = t("studentHome:call.finishSpeaking");
  } else if (isBusy) {
    icon = <DolphinSpinner size={24} />;
    label = t("studentHome:call.waiting");
  } else {
    label = t("studentHome:call.startTalking");
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isBusy}
      aria-label={label}
      title={label}
      className={cn(
        "group relative grid size-12 sm:size-16 cursor-pointer place-items-center rounded-full transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50",
        isRecordingTap
          ? "bg-rose-600 hover:bg-rose-700 text-white shadow-md ring-4 ring-rose-100"
          : mode === "handsFree" && status !== "paused"
            ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-2 border-emerald-300 shadow-xs ring-4 ring-emerald-50"
            : "bg-white hover:bg-slate-50 border border-slate-200/90 shadow-md hover:border-brand-300 hover:shadow-lg ring-4 ring-slate-100/80",
      )}
    >
      {icon}
    </button>
  );
}

/**
 * Developer readout of the hands-free detector (`?vadDebug=1`): the chance that the sound is a voice,
 * how loud it is next to the learner's usual level, and how much voice the turn holds so far.
 */
function VadDebugPanel({ info }: { info: VadDebugInfo }) {
  const voiceLike = info.probability >= 0.5;
  const seconds = (ms: number) => (ms / 1000).toFixed(1);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute left-3 top-3 z-30 rounded-lg bg-slate-900/85 px-3 py-2 font-mono text-[11px] leading-relaxed text-slate-100 shadow-lg"
    >
      <div>
        phase <span className="font-bold">{info.phase}</span>
      </div>
      <div>
        voice{" "}
        <span className={voiceLike ? "font-bold text-amber-300" : "text-emerald-300"}>
          {info.probability.toFixed(2)}
        </span>{" "}
        · level {info.levelDb} dB · usual{" "}
        {info.referenceDb === null ? "unknown" : `${info.referenceDb} dB`}
      </div>
      <div>
        quiet {seconds(info.quietMs)} / wait {seconds(info.silenceMs)} s
      </div>
      <div>
        voiced {seconds(info.voicedMs)} s ·{" "}
        <span className={info.verified ? "text-emerald-300" : "text-amber-300"}>
          {info.verified ? "will send" : "too little"}
        </span>
      </div>
    </div>
  );
}

/** Ring radius in the 100×100 viewBox: just outside the orb (canvas radius ≈ 0.32 of the box). */
const COUNTDOWN_RING_R = 39;
const COUNTDOWN_RING_LENGTH = 2 * Math.PI * COUNTDOWN_RING_R;

/**
 * Hands-free: while the learner stays quiet a ring fills clockwise around the orb; when it closes the
 * turn is sent. Speaking again empties it.
 */
function SendCountdownRing({ visible, progress }: { visible: boolean; progress: number }) {
  const { t } = useTranslation();
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div
      role="progressbar"
      aria-label={t("studentHome:call.sendCountdown", "Sending when you stay quiet")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-hidden={!visible}
      className={cn(
        "pointer-events-none absolute inset-0 z-20 transition-opacity duration-300 motion-reduce:transition-none",
        visible ? "opacity-100" : "opacity-0",
      )}
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle
          cx={50}
          cy={50}
          r={COUNTDOWN_RING_R}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          className="text-emerald-100/80"
        />
        <circle
          cx={50}
          cy={50}
          r={COUNTDOWN_RING_R}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={COUNTDOWN_RING_LENGTH}
          strokeDashoffset={COUNTDOWN_RING_LENGTH * (1 - percent / 100)}
          className="text-emerald-400/80 drop-shadow-[0_0_3px_rgba(52,211,153,0.3)] transition-[stroke-dashoffset] duration-100 ease-linear motion-reduce:transition-none"
        />
      </svg>
    </div>
  );
}

/** Hands-free / tap to talk, always visible so the learner can see and change how turns are sent. */
function ModeSwitch({
  mode,
  onToggle,
  disabled = false,
}: {
  mode: SpeakingMode;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const options = [
    {
      value: "handsFree" as const,
      icon: AudioLines,
      label: t("studentHome:call.modeHandsFree", "Hands-free"),
      hint: t("studentHome:callMenu.handsFreeHint", "Sends when you stop talking"),
    },
    {
      value: "tap" as const,
      icon: Hand,
      label: t("studentHome:call.modeTap", "Tap to talk"),
      hint: t("studentHome:callMenu.tapHint", "Tap the mic to talk"),
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={t("studentHome:call.modeLabel", "Speaking mode")}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-slate-50 p-0.5 shadow-2xs",
        disabled && "opacity-60",
      )}
    >
      {options.map(({ value, icon: Icon, label, hint }) => {
        const selected = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            title={hint}
            disabled={disabled}
            onClick={selected ? undefined : onToggle}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:cursor-not-allowed",
              selected
                ? value === "handsFree"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-white text-slate-900 shadow-xs"
                : "cursor-pointer text-slate-500 hover:text-slate-800",
            )}
          >
            <Icon size={13} aria-hidden />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** End of call card */
function EndCard({
  personaName,
  callState: _callState,
  isExtending,
  onSeeFeedback,
  onExtend,
}: {
  personaName: string;
  callState?: AiCallState | null;
  isExtending?: boolean;
  onSeeFeedback?: () => void;
  onExtend?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-center shadow-xl">
      <div className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
        <CheckCircle2 size={26} />
      </div>
      <h3 className="text-lg font-bold text-slate-900">
        {t("studentHome:call.ended", "Great session!")}
      </h3>
      <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
        {t(
          "studentHome:call.confirmEndDesc",
          `You had an engaging conversation with ${personaName}. Ready to see your evaluation?`,
        )}
      </p>

      <div className="mt-5 flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onSeeFeedback}
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <ClipboardCheck size={16} />
          {t("studentHome:history.viewReport")}
        </button>

        {onExtend && (
          <button
            type="button"
            onClick={onExtend}
            disabled={isExtending}
            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
          >
            {isExtending ? <Loader2 size={13} className="animate-spin" /> : null}
            {t("studentHome:call.keepTalking", "Continue talking (extend session)")}
          </button>
        )}
      </div>
    </div>
  );
}
