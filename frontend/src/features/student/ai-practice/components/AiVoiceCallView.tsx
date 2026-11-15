import { useEffect, useState } from "react";
import {
  Captions,
  Lightbulb,
  Loader2,
  MessageSquare,
  Mic,
  PhoneOff,
  Play,
  Square,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { getScenarioPersona } from "../data/scenarios";
import type {
  AiCallState,
  AiConversationTurn,
  AiScenarioPreset,
} from "../types";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

/** Everything the call screen can be doing, resolved by the workspace. */
export type CallStatus =
  | "aiSpeaking"
  | "yourTurn"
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
  onStartCall: () => void;
  /** Pause/resume (hands-free) or start/stop recording (tap). */
  onPrimary: () => void;
  /** Tap on the avatar: interrupt the AI, or send now while talking. */
  onAvatarTap: () => void;
  onEndCall?: () => void;
  onSpeak: (text: string) => void;
  /** Shows a sentence the learner can say; undefined when there is nothing to offer now. */
  onHint?: () => void;
  onToggleSubtitles?: () => void;
  onOpenTranscript?: () => void;
  /** Mission goals and turn budget; null for older sessions. */
  callState?: AiCallState | null;
  /** "Keep talking" after the call ended (once per call). */
  onExtend?: () => void;
  isExtending?: boolean;
  /** Guided (beginner) mode: show the Vietnamese meaning under the subtitle. */
  showVietnamese?: boolean;
}

const STATUS_TEXT: Record<
  CallStatus,
  (name: string, mode: SpeakingMode) => string
> = {
  aiSpeaking: (name) => `${name} is talking…`,
  yourTurn: (_, mode) =>
    mode === "handsFree" ? "Your turn" : "Tap the mic and talk",
  listening: (_, mode) =>
    mode === "handsFree" ? "Listening…" : "Listening… tap ■ when you're done",
  finishing: () => "Got it…",
  thinking: (name) => `${name} is thinking…`,
  paused: () => "Paused — tap ▶ to continue",
  completing: () => "Wrapping up your call…",
  ended: () => "Call finished",
};

const AVATAR_RING_RADIUS = 47;
const AVATAR_RING_CIRCUMFERENCE = 2 * Math.PI * AVATAR_RING_RADIUS;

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
  onStartCall,
  onPrimary,
  onAvatarTap,
  onEndCall,
  onSpeak,
  onHint,
  onToggleSubtitles,
  onOpenTranscript,
  callState = null,
  onExtend,
  isExtending = false,
  showVietnamese = false,
}: AiVoiceCallViewProps) {
  const persona = getScenarioPersona(scenario);
  const [imgError, setImgError] = useState(false);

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
  const avatarScale = isUserTalking ? 1 + Math.min(micLevel, 1) * 0.08 : 1;

  const avatarHint = isAiSpeaking
    ? `Tap to interrupt ${persona.name}`
    : isUserTalking
      ? "Tap when you're done"
      : undefined;

  // Space: same as tapping the avatar while someone is talking, otherwise the main button.
  useEffect(() => {
    if (showIntro || isEnded) return;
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
    isEnded,
    isAiSpeaking,
    isUserTalking,
    isWaitingForAi,
    onAvatarTap,
    onPrimary,
  ]);

  return (
    <div className="flex h-full select-none flex-col items-center">
      {objectives.length > 0 && !showIntro && (
        <GoalStepper objectives={objectives} callState={callState} />
      )}

      {/* `my-auto` (not justify-center) centres the content when there is room and lets it scroll
          from the top when there is not (small phones, landscape). */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto px-4 py-2 text-center [mask-image:linear-gradient(to_bottom,#000_calc(100%-20px),transparent)]">
        {/* A phone held sideways (short screen) puts the portrait beside the text instead of above it. */}
        <div className="my-auto flex w-full flex-col items-center [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:justify-center [@media(max-height:500px)]:gap-6">
          <div className="flex shrink-0 flex-col items-center">
            {/* Two thin rings around the portrait (sized as a share of it); the portrait's own ring shows who is talking */}
            <div className="relative m-[clamp(1.5rem,5vh,2.5rem)] [@media(max-height:500px)]:m-4">
              <span
                aria-hidden
                className="pointer-events-none absolute -inset-[10%] rounded-full border border-brand-200"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -inset-[20%] rounded-full border border-brand-100 [@media(max-height:500px)]:hidden"
              />

              <button
                type="button"
                onClick={avatarHint ? onAvatarTap : undefined}
                disabled={!avatarHint}
                aria-label={avatarHint ?? persona.name}
                title={avatarHint}
                className={cn(
                  "relative grid place-items-center rounded-full outline-none focus-visible:ring-4 focus-visible:ring-brand-300",
                  avatarHint ? "cursor-pointer" : "cursor-default",
                )}
              >
                {/* Halo: pulses while the AI talks, follows your voice while you talk */}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-0 rounded-full transition-all duration-150",
                    isAiSpeaking &&
                      "animate-pulse bg-brand-300/30 ring-8 ring-brand-200/60",
                    isUserTalking && "bg-brand-200/50",
                  )}
                  style={
                    isUserTalking
                      ? { transform: `scale(${1.08 + micLevel * 0.25})` }
                      : undefined
                  }
                />

                <div
                  className={cn(
                    "relative z-10 size-[clamp(6rem,24vh,12rem)] overflow-hidden rounded-full border-4 transition-all duration-150",
                    isAiSpeaking
                      ? "border-brand-500"
                      : isUserTalking
                        ? "border-brand-600"
                        : "border-brand-300",
                    status === "paused" && "opacity-70",
                  )}
                  style={{ transform: `scale(${avatarScale})` }}
                >
                  {!imgError ? (
                    <img
                      src={persona.avatarUrl}
                      alt=""
                      onError={() => setImgError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-brand-100 text-5xl font-semibold text-brand-800">
                      {persona.name.charAt(0)}
                    </div>
                  )}
                </div>

                {/* Countdown before a hands-free turn is sent */}
                {status === "finishing" && mode === "handsFree" && (
                  <svg
                    aria-hidden
                    viewBox="0 0 100 100"
                    className="absolute z-20 h-[calc(100%+16px)] w-[calc(100%+16px)] -rotate-90"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r={AVATAR_RING_RADIUS}
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      className="stroke-brand-600 transition-[stroke-dashoffset] duration-100"
                      strokeDasharray={AVATAR_RING_CIRCUMFERENCE}
                      strokeDashoffset={
                        AVATAR_RING_CIRCUMFERENCE * (1 - silenceProgress)
                      }
                    />
                  </svg>
                )}

                {isWaitingForAi && (
                  <span
                    aria-hidden
                    className="absolute z-20 h-[calc(100%+16px)] w-[calc(100%+16px)] animate-spin rounded-full border-2 border-dashed border-brand-400 [animation-duration:3s]"
                  />
                )}
              </button>
            </div>

            <h2 className="text-xl font-semibold tracking-tight text-ink">
              {persona.name}
            </h2>
            <p className="text-sm text-ink-muted">{persona.role}</p>
          </div>

          <div className="flex min-w-0 flex-col items-center [@media(max-height:500px)]:max-w-md [@media(max-height:500px)]:items-start [@media(max-height:500px)]:text-left">
            {/* Subtitle: only the line being said (or the last one, for reference) */}
            {showSubtitles && subtitle && (
              <p
                className={cn(
                  "mt-4 max-w-2xl text-[clamp(1.25rem,3.2vh,1.875rem)] font-medium leading-snug transition-colors duration-300 [@media(max-height:500px)]:mt-0",
                  isAiSpeaking ? "text-ink" : "text-ink/85",
                )}
              >
                {subtitle}
              </p>
            )}
            {showSubtitles &&
              showVietnamese &&
              lastAiTurn?.contentVi &&
              subtitle === lastAiTurn.content && (
                <p
                  lang="vi"
                  className="mt-2 max-w-2xl text-base text-brand-800"
                >
                  {lastAiTurn.contentVi}
                </p>
              )}

            {!showIntro && !isEnded && (
              <div className="mt-4">
                <StatusLine
                  text={STATUS_TEXT[status](persona.name, mode)}
                  helper={helper}
                  showLevel={isUserTalking}
                  showDot={status === "yourTurn"}
                  micLevel={micLevel}
                  onSpeak={onSpeak}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex w-full shrink-0 flex-col items-center px-4 pb-4 sm:pb-8 [@media(max-height:500px)]:pb-2">
        {showIntro ? (
          <div className="w-full max-w-md rounded-2xl border border-line bg-white p-5 text-center">
            <p className="text-base font-semibold text-ink">
              Talk like a phone call
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {mode === "handsFree"
                ? `Just speak when it's your turn. ${persona.name} listens and replies when you finish.`
                : "Tap the mic, talk, then tap again to send."}
            </p>
            {objectives.length > 0 && (
              <div className="mt-4 rounded-xl bg-brand-50 px-4 py-3 text-left">
                <p className="text-[13px] font-semibold text-ink-muted">
                  In this call, try to
                </p>
                <ul className="mt-2 space-y-1.5">
                  {objectives.map((goal) => (
                    <li
                      key={goal.text}
                      className="flex items-start gap-2 text-sm text-ink"
                    >
                      <span
                        aria-hidden
                        className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500"
                      />
                      {goal.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button
              type="button"
              onClick={onStartCall}
              className="mt-4 inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
            >
              <Mic size={16} />
              Start call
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
          <div className="flex items-center justify-center gap-3 rounded-full border border-line bg-brand-50 px-4 py-3 sm:gap-6 sm:px-7 [@media(max-height:500px)]:py-2">
            <DockButton
              icon={Lightbulb}
              label="Hint"
              onClick={onHint}
              disabled={!onHint}
            />
            <DockButton
              icon={Captions}
              label="Subtitles"
              pressed={showSubtitles}
              onClick={onToggleSubtitles}
              disabled={!onToggleSubtitles}
            />
            <PrimaryButton
              status={status}
              mode={mode}
              isRecordingTap={isRecordingTap}
              onClick={onPrimary}
            />
            <DockButton
              icon={MessageSquare}
              label="Transcript"
              onClick={onOpenTranscript}
              disabled={!onOpenTranscript}
            />
            {onEndCall && (
              <DockButton
                icon={status === "completing" ? Loader2 : PhoneOff}
                spin={status === "completing"}
                label="End call"
                title="End call and see your feedback"
                tone="danger"
                onClick={onEndCall}
                disabled={status === "completing"}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Goals as a short row of dots under the title: filled = done, ringed = the one to work on now.
 * The line below names it; goals that have not opened yet are shown as "Coming up".
 */
function GoalStepper({
  objectives,
  callState,
}: {
  objectives: AiCallState["objectives"];
  callState?: AiCallState | null;
}) {
  const nextTurn = (callState?.userTurnCount ?? 0) + 1;
  const done = objectives.filter((goal) => goal.completed).length;
  const currentIndex = objectives.findIndex((goal) => !goal.completed);
  const current = currentIndex >= 0 ? objectives[currentIndex] : null;
  const upcoming = !!current && (current.unlockTurn ?? 1) > nextTurn;
  const maxTurns = callState?.maxUserTurns ?? 0;
  const turn = Math.min(callState?.userTurnCount ?? 0, maxTurns);

  return (
    <div className="flex shrink-0 flex-col items-center gap-2.5 px-4 pt-1">
      <ol
        aria-label={`Goals: ${done} of ${objectives.length} done`}
        className="flex items-center"
      >
        {objectives.map((goal, index) => {
          const isCurrent = index === currentIndex && !upcoming;
          return (
            <li key={goal.text} className="flex items-center">
              {index > 0 && (
                <span
                  aria-hidden
                  className={cn(
                    "h-0.5 w-10 transition-colors duration-500 sm:w-14",
                    objectives[index - 1].completed
                      ? "bg-brand-600"
                      : "bg-slate-200",
                  )}
                />
              )}
              <span
                aria-hidden
                className={cn(
                  "size-3.5 rounded-full border-2 transition-all duration-500",
                  goal.completed
                    ? "border-brand-600 bg-brand-600"
                    : isCurrent
                      ? "border-brand-600 bg-white ring-4 ring-brand-100"
                      : "border-slate-300 bg-white",
                )}
              />
              <span className="sr-only">
                {goal.text}
                {goal.completed ? " (done)" : isCurrent ? " (now)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-ink-muted">
        {current ? (
          <>
            {upcoming
              ? "Coming up"
              : `Goal ${currentIndex + 1} of ${objectives.length}`}
            {" · "}
            <span className="font-semibold text-ink">{current.text}</span>
          </>
        ) : (
          <span className="font-semibold text-ink">All goals done</span>
        )}
        {maxTurns > 0 && (
          <span className="hidden sm:inline">
            {" · "}Turn {turn} of {maxTurns}
          </span>
        )}
      </p>
    </div>
  );
}

function EndCard({
  personaName,
  callState,
  isExtending,
  onSeeFeedback,
  onExtend,
}: {
  personaName: string;
  callState: AiCallState | null;
  isExtending: boolean;
  onSeeFeedback?: () => void;
  onExtend?: () => void;
}) {
  const objectives = callState?.objectives ?? [];
  const done = objectives.filter((goal) => goal.completed).length;
  const allDone = objectives.length > 0 && done === objectives.length;

  const title = allDone ? "Mission complete!" : "Nice talking!";
  const detail =
    objectives.length > 0
      ? `You reached ${done} of ${objectives.length} goals with ${personaName}.`
      : `You finished your call with ${personaName}.`;

  return (
    <div
      role="status"
      className="w-full max-w-md rounded-2xl border border-line bg-white p-5 text-center"
    >
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-muted">{detail}</p>
      <div className="mt-4 flex flex-col items-center gap-2">
        {onSeeFeedback && (
          <button
            type="button"
            onClick={onSeeFeedback}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-brand-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
          >
            See my feedback
          </button>
        )}
        {onExtend && (
          <button
            type="button"
            onClick={onExtend}
            disabled={isExtending}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-60"
          >
            {isExtending && <DolphinSpinner size={14} />}
            Keep talking
          </button>
        )}
      </div>
    </div>
  );
}

function StatusLine({
  text,
  helper,
  showLevel,
  showDot,
  micLevel,
  onSpeak,
}: {
  text: string;
  helper: CallHelper | null;
  showLevel: boolean;
  showDot: boolean;
  micLevel: number;
  onSpeak: (text: string) => void;
}) {
  if (helper) {
    return (
      <div
        role="status"
        className={cn(
          "flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 py-2 text-sm",
          helper.tone === "warning"
            ? "border border-amber-200 bg-amber-50 text-amber-950"
            : "border border-line bg-white text-ink",
        )}
      >
        {helper.tone !== "warning" && (
          <Lightbulb size={15} className="shrink-0 text-accent-600" />
        )}
        <span className="flex min-w-0 flex-col text-left">
          <span className="line-clamp-2">{helper.text}</span>
          {helper.textVi && (
            <span lang="vi" className="line-clamp-1 text-[13px] text-ink-muted">
              {helper.textVi}
            </span>
          )}
        </span>
        {helper.actionLabel && helper.onAction && (
          <button
            type="button"
            onClick={helper.onAction}
            className="shrink-0 cursor-pointer rounded-full bg-brand-600 px-3.5 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-700"
          >
            {helper.actionLabel}
          </button>
        )}
        {helper.speakText && (
          <button
            type="button"
            onClick={() => onSpeak(helper.speakText!)}
            aria-label="Hear this sentence"
            className="shrink-0 cursor-pointer rounded-full p-1.5 text-brand-700 hover:bg-brand-50"
          >
            <Volume2 size={16} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex min-h-11 items-center gap-2.5 text-[15px] font-medium text-brand-800"
    >
      {showLevel && <LevelBars level={micLevel} />}
      {showDot && (
        <span aria-hidden className="size-2 rounded-full bg-accent-600" />
      )}
      <span>{text}</span>
    </div>
  );
}

function LevelBars({ level }: { level: number }) {
  const weights = [0.5, 0.8, 1, 0.8, 0.5];
  return (
    <span aria-hidden className="flex h-5 items-center gap-0.5">
      {weights.map((w, i) => (
        <span
          key={i}
          className="w-1 rounded-full bg-brand-600 transition-[height] duration-100"
          style={{
            height: `${Math.max(4, Math.min(20, 4 + level * w * 22))}px`,
          }}
        />
      ))}
    </span>
  );
}

/** A small round button with its label underneath (the label hides on phones to keep the dock narrow). */
function DockButton({
  icon: Icon,
  label,
  title,
  pressed,
  tone = "neutral",
  spin = false,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  title?: string;
  pressed?: boolean;
  tone?: "neutral" | "danger";
  spin?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={title ?? label}
      aria-pressed={pressed}
      title={title ?? label}
      className="group flex cursor-pointer flex-col items-center gap-1.5 text-[13px] font-medium text-ink-muted outline-none disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        className={cn(
          "grid size-11 place-items-center rounded-full border transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 sm:size-12 [@media(max-height:500px)]:size-10",
          tone === "danger"
            ? "border-transparent bg-rose-600 text-white group-hover:bg-rose-700"
            : pressed
              ? "border-brand-600 bg-brand-100 text-brand-800"
              : "border-line-dark bg-white text-ink-muted group-hover:bg-surface-muted group-hover:text-ink",
        )}
      >
        <Icon size={20} className={spin ? "animate-spin" : undefined} />
      </span>
      <span className="hidden sm:block [@media(max-height:500px)]:hidden">
        {label}
      </span>
    </button>
  );
}

function PrimaryButton({
  status,
  mode,
  isRecordingTap,
  onClick,
}: {
  status: CallStatus;
  mode: SpeakingMode;
  isRecordingTap: boolean;
  onClick: () => void;
}) {
  const isBusy = status === "thinking" || status === "completing";

  // Hands-free: the mic is live while the call runs; tapping it pauses, and ▶ resumes.
  let icon = <Mic size={28} />;
  let label = "Pause call";
  if (mode === "handsFree") {
    if (status === "paused") {
      icon = <Play size={26} className="translate-x-0.5 fill-current" />;
      label = "Continue call";
    }
  } else if (isRecordingTap) {
    icon = <Square size={22} className="fill-current" />;
    label = "Send what you said";
  } else if (isBusy) {
    icon = <DolphinSpinner size={26} />;
    label = "Waiting for reply";
  } else {
    label = "Start talking";
  }

  const disabled = status === "completing" || (mode === "tap" && isBusy);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-[72px] [@media(max-height:500px)]:size-14 cursor-pointer place-items-center rounded-full bg-brand-600 text-white transition-all duration-150 hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60 active:scale-95",
        isRecordingTap && "ring-4 ring-brand-300/60",
      )}
    >
      {icon}
    </button>
  );
}
