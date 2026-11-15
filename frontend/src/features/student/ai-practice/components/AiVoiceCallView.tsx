import { useEffect, useState } from "react";
import {
  Check,
  Lightbulb,
  Loader2,
  Mic,
  Pause,
  PhoneOff,
  Play,
  Square,
  Volume2,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { getScenarioPersona } from "../data/scenarios";
import type {
  AiCallState,
  AiConversationTurn,
  AiScenarioPreset,
} from "../types";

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
    mode === "handsFree" ? "Your turn — just talk" : "Tap the mic and talk",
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
    <div className="relative h-full overflow-hidden bg-radial from-brand-900/5 via-canvas to-canvas select-none">
      {/* Goals: a left column on wide screens; phones keep the small chip under the name */}
      {objectives.length > 0 && (
        <GoalsPanel objectives={objectives} callState={callState} />
      )}

      {/* Equal padding on both sides keeps the call centred on the screen, clear of the goals column */}
      <div
        className={cn(
          "flex h-full flex-col items-center justify-between px-4 pt-6 pb-6 sm:pb-8",
          objectives.length > 0 && "lg:px-72",
        )}
      >
        {/* Persona */}
        <div className="flex w-full max-w-xl flex-1 flex-col items-center justify-center text-center">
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
            {/* Ambient ring: green while the AI talks, follows your voice while you talk */}
            <span
              aria-hidden
              className={cn(
                "absolute inset-0 rounded-full transition-all duration-150",
                isAiSpeaking &&
                  "animate-pulse bg-emerald-400/25 ring-8 ring-emerald-300/30",
                isUserTalking && "bg-brand-400/15",
              )}
              style={
                isUserTalking
                  ? { transform: `scale(${1.08 + micLevel * 0.25})` }
                  : undefined
              }
            />

            <div
              className={cn(
                "relative z-10 h-40 w-40 sm:h-48 sm:w-48 overflow-hidden rounded-full border-4 shadow-xl transition-all duration-150",
                isAiSpeaking
                  ? "border-emerald-500"
                  : isUserTalking
                    ? "border-brand-500"
                    : "border-white",
                status === "paused" && "opacity-60 grayscale",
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
                <div className="flex h-full w-full items-center justify-center bg-linear-to-tr from-brand-700 to-brand-900 text-4xl font-black text-white">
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
                  className="stroke-brand-500 transition-[stroke-dashoffset] duration-100"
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
                className="absolute z-20 h-[calc(100%+16px)] w-[calc(100%+16px)] rounded-full border-2 border-dashed border-brand-400 animate-spin [animation-duration:3s]"
              />
            )}
          </button>

          <h2 className="mt-5 text-xl sm:text-2xl font-black tracking-tight text-ink">
            {persona.name}
          </h2>
          <p className="text-sm font-medium text-ink-muted">{persona.role}</p>

          {objectives.length > 0 && !showIntro && (
            <div className="lg:hidden">
              <GoalProgress
                objectives={objectives}
                nextTurn={(callState?.userTurnCount ?? 0) + 1}
              />
            </div>
          )}

          {/* Subtitle: only the line being said (or the last one, for reference) */}
          {showSubtitles && subtitle && (
            <p
              className={cn(
                "mt-6 max-w-lg text-base sm:text-lg leading-relaxed transition-colors duration-300",
                isAiSpeaking ? "font-semibold text-ink" : "text-ink-muted",
              )}
            >
              &ldquo;{subtitle}&rdquo;
            </p>
          )}
          {showSubtitles &&
            showVietnamese &&
            lastAiTurn?.contentVi &&
            subtitle === lastAiTurn.content && (
              <p
                lang="vi"
                className="mt-2 max-w-lg text-sm italic text-ink-muted"
              >
                {lastAiTurn.contentVi}
              </p>
            )}
        </div>

        {/* Bottom: one line of guidance + at most two buttons */}
        <div className="flex w-full max-w-md flex-col items-center gap-5">
          {showIntro ? (
            <div className="w-full rounded-2xl border border-line bg-white p-5 text-center shadow-sm">
              <p className="text-base font-bold text-ink">
                Talk like a phone call
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {mode === "handsFree"
                  ? `Just speak when it's your turn. ${persona.name} listens and replies when you finish.`
                  : "Tap the mic, talk, then tap again to send."}
              </p>
              {objectives.length > 0 && (
                <div className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-left lg:hidden">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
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
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500"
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
                className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-brand-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 cursor-pointer"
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
            <>
              <StatusLine
                text={STATUS_TEXT[status](persona.name, mode)}
                helper={helper}
                showLevel={isUserTalking}
                micLevel={micLevel}
                onSpeak={onSpeak}
              />

              <div className="flex items-center justify-center gap-8">
                <PrimaryButton
                  status={status}
                  mode={mode}
                  isRecordingTap={isRecordingTap}
                  onClick={onPrimary}
                />

                {onEndCall && (
                  <button
                    type="button"
                    onClick={onEndCall}
                    disabled={status === "completing"}
                    aria-label="End call and see your feedback"
                    title="End call and see your feedback"
                    className="grid h-14 w-14 place-items-center rounded-full bg-rose-500 text-white shadow-lg transition hover:bg-rose-600 disabled:opacity-50 cursor-pointer"
                  >
                    {status === "completing" ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <PhoneOff size={20} />
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function GoalsPanel({
  objectives,
  callState,
}: {
  objectives: AiCallState["objectives"];
  callState?: AiCallState | null;
}) {
  const done = objectives.filter((goal) => goal.completed).length;
  const maxTurns = callState?.maxUserTurns ?? 0;
  const turn = Math.min(callState?.userTurnCount ?? 0, maxTurns);

  return (
    <aside
      aria-label="Call goals"
      className="absolute inset-y-0 left-0 z-10 hidden w-64 flex-col overflow-y-auto border-r border-line bg-white/70 px-6 py-8 lg:flex"
    >
      <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
        In this call, try to
      </p>
      <p className="mt-1 text-sm font-semibold text-ink">
        {done}/{objectives.length} goals done
      </p>

      <div className="flex flex-1 flex-col justify-center py-6">
        <GoalList objectives={objectives} nextTurn={turn + 1} />
      </div>

      {maxTurns > 0 && (
        <p className="text-xs font-medium text-ink-muted">
          Turn {turn} of {maxTurns}
        </p>
      )}
    </aside>
  );
}

/** Goals as a vertical timeline: one line runs through the steps and fills in as goals are done. */
/**
 * `nextTurn` is the turn the learner is about to speak: goals that open later are shown dimmed
 * as "coming up" so the learner knows more is ahead without being told what to say yet.
 */
function GoalList({
  objectives,
  nextTurn,
}: {
  objectives: AiCallState["objectives"];
  nextTurn?: number;
}) {
  const isUpcoming = (goal: AiCallState["objectives"][number]) =>
    !goal.completed &&
    nextTurn !== undefined &&
    (goal.unlockTurn ?? 1) > nextTurn;
  const current = objectives.findIndex(
    (goal) => !goal.completed && !isUpcoming(goal),
  );

  return (
    <ol className="text-left">
      {objectives.map((goal, index) => {
        const isCurrent = index === current;
        const upcoming = isUpcoming(goal);
        const isLast = index === objectives.length - 1;
        return (
          <li key={goal.text} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                aria-hidden
                className={cn(
                  "grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold transition-colors duration-500",
                  goal.completed
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : isCurrent
                      ? "border-brand-500 bg-white text-brand-600 ring-4 ring-brand-100"
                      : "border-line bg-white text-ink-subtle",
                )}
              >
                {goal.completed ? (
                  <Check size={12} strokeWidth={3} />
                ) : (
                  index + 1
                )}
              </span>
              {!isLast && (
                <span
                  aria-hidden
                  className={cn(
                    "w-0.5 flex-1 transition-colors duration-500",
                    goal.completed ? "bg-emerald-500" : "bg-line",
                  )}
                />
              )}
            </div>
            <p
              className={cn(
                "pt-0.5 text-sm",
                isLast ? "pb-0" : "pb-6",
                goal.completed
                  ? "text-ink-muted line-through"
                  : isCurrent
                    ? "font-semibold text-ink"
                    : "text-ink-muted",
                upcoming && "opacity-60",
              )}
            >
              <span className="sr-only">
                {goal.completed
                  ? "Done: "
                  : isCurrent
                    ? "Now: "
                    : upcoming
                      ? "Coming up: "
                      : ""}
              </span>
              {goal.text}
              {upcoming && (
                <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                  Coming up
                </span>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function GoalProgress({
  objectives,
  nextTurn,
}: {
  objectives: AiCallState["objectives"];
  nextTurn?: number;
}) {
  const [open, setOpen] = useState(false);
  const done = objectives.filter((goal) => goal.completed).length;

  return (
    <div className="relative mt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Goals: ${done} of ${objectives.length} done. Show goals`}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink-muted shadow-xs transition hover:bg-surface-muted cursor-pointer"
      >
        <span aria-hidden className="flex items-center gap-1">
          {objectives.map((goal) => (
            <span
              key={goal.text}
              className={cn(
                "h-2 w-2 rounded-full transition-colors duration-500",
                goal.completed ? "bg-emerald-500" : "bg-line",
              )}
            />
          ))}
        </span>
        {done}/{objectives.length} goals
      </button>

      {open && (
        <div className="absolute left-1/2 top-full z-30 mt-2 w-64 -translate-x-1/2 rounded-xl border border-line bg-white p-3 shadow-lg">
          <GoalList objectives={objectives} nextTurn={nextTurn} />
        </div>
      )}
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
      className="w-full rounded-2xl border border-line bg-white p-5 text-center shadow-sm"
    >
      <p className="text-base font-bold text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-muted">{detail}</p>
      <div className="mt-4 flex flex-col items-center gap-2">
        {onSeeFeedback && (
          <button
            type="button"
            onClick={onSeeFeedback}
            className="inline-flex h-11 items-center justify-center rounded-full bg-brand-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 cursor-pointer"
          >
            See my feedback
          </button>
        )}
        {onExtend && (
          <button
            type="button"
            onClick={onExtend}
            disabled={isExtending}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-60 cursor-pointer"
          >
            {isExtending && <Loader2 size={14} className="animate-spin" />}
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
  micLevel,
  onSpeak,
}: {
  text: string;
  helper: CallHelper | null;
  showLevel: boolean;
  micLevel: number;
  onSpeak: (text: string) => void;
}) {
  if (helper) {
    return (
      <div
        role="status"
        className={cn(
          "flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 py-2 text-sm shadow-xs",
          helper.tone === "warning"
            ? "border border-amber-200 bg-amber-50 text-amber-950"
            : "border border-line bg-white text-ink",
        )}
      >
        {helper.tone !== "warning" && (
          <Lightbulb size={15} className="shrink-0 text-amber-500" />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2">{helper.text}</span>
          {helper.textVi && (
            <span
              lang="vi"
              className="line-clamp-1 text-xs italic text-ink-muted"
            >
              {helper.textVi}
            </span>
          )}
        </span>
        {helper.actionLabel && helper.onAction && (
          <button
            type="button"
            onClick={helper.onAction}
            className="shrink-0 rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-brand-700 cursor-pointer"
          >
            {helper.actionLabel}
          </button>
        )}
        {helper.speakText && (
          <button
            type="button"
            onClick={() => onSpeak(helper.speakText!)}
            aria-label="Hear this sentence"
            className="shrink-0 rounded-full p-1 text-brand-700 hover:bg-brand-50 cursor-pointer"
          >
            <Volume2 size={15} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-ink-muted"
    >
      {showLevel && <LevelBars level={micLevel} />}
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
          className="w-1 rounded-full bg-brand-500 transition-[height] duration-100"
          style={{
            height: `${Math.max(4, Math.min(20, 4 + level * w * 22))}px`,
          }}
        />
      ))}
    </span>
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

  let icon = <Pause size={26} className="fill-current" />;
  let label = "Pause call";
  if (mode === "handsFree") {
    if (status === "paused") {
      icon = <Play size={26} className="fill-current translate-x-0.5" />;
      label = "Continue call";
    }
  } else if (isRecordingTap) {
    icon = <Square size={22} className="fill-current" />;
    label = "Send what you said";
  } else if (isBusy) {
    icon = <Loader2 size={26} className="animate-spin" />;
    label = "Waiting for reply";
  } else {
    icon = <Mic size={28} />;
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
        "grid h-[72px] w-[72px] place-items-center rounded-full shadow-xl transition-all duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 active:scale-95",
        mode === "tap" && !isRecordingTap && !isBusy
          ? "bg-brand-600 text-white hover:bg-brand-700"
          : isRecordingTap
            ? "bg-brand-600 text-white ring-4 ring-brand-300/50"
            : "border border-line bg-white text-ink hover:bg-surface-muted",
      )}
    >
      {icon}
    </button>
  );
}
