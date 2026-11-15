import { useState } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import { useAiSpeech } from "../../hooks/useAiSpeech";
import { useVoiceRecorder } from "../../hooks/useVoiceRecorder";
import type { ShadowingAttemptResult } from "../../types";
import type { ShadowingSentence } from "../../types/listening";
import { ColouredSentence } from "../ColouredWords";

const MAX_ATTEMPTS = 3;

interface ShadowingSentenceViewProps {
  sentence: ShadowingSentence;
  /** Without a lesson id (a custom clip) the score is shown but not saved. */
  lessonId?: string;
  isLast: boolean;
  onNext: () => void;
  /** Called after each scored try, so the list can show the best result. */
  onScored: (result: ShadowingAttemptResult) => void;
  /** Plays the sentence in the video. */
  onPlaySentence: () => void;
  /** The video stops while you record, so its sound does not end up in your recording. */
  onPauseVideo: () => void;
}

/** How your speed compares with the clip; only when we know how long the clip is. */
function paceHint(spokenSeconds: number, clipSeconds?: number): string | null {
  if (!clipSeconds || clipSeconds <= 0 || spokenSeconds <= 0) return null;
  const ratio = spokenSeconds / clipSeconds;
  if (ratio > 1.35) return "A bit slower than the speaker. Try to keep up.";
  if (ratio < 0.75)
    return "A bit faster than the speaker. Slow down so every word is clear.";
  return "About the same speed as the speaker.";
}

function ScoreRing({ score }: { score: number }) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  return (
    <div
      role="img"
      aria-label={`Score ${score} out of 100`}
      className="relative size-16 shrink-0"
    >
      <svg viewBox="0 0 48 48" className="size-full -rotate-90">
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          strokeWidth="5"
          className="stroke-slate-200"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className={score >= 60 ? "stroke-brand-600" : "stroke-accent-600"}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.min(100, score) / 100)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-lg font-bold text-ink">
        {score}
      </span>
    </div>
  );
}

export function ShadowingSentenceView({
  sentence,
  lessonId,
  isLast,
  onNext,
  onScored,
  onPlaySentence,
  onPauseVideo,
}: ShadowingSentenceViewProps) {
  const { speak } = useAiSpeech();
  const [result, setResult] = useState<ShadowingAttemptResult | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [scoringError, setScoringError] = useState<string | null>(null);

  const clipSeconds = sentence.endSeconds - sentence.startSeconds;

  const {
    status,
    isRecording,
    isSending,
    recordingSeconds,
    errorMessage,
    hasLastBlob,
    startRecording,
    stopRecording,
    retryLastBlob,
    clearError,
  } = useVoiceRecorder({
    maxDurationSeconds: 20,
    onSend: async ({ audioBlob, fileName }) => {
      setScoringError(null);
      try {
        const scored = await aiPracticeApi.submitShadowingAttempt({
          targetText: sentence.text,
          lessonId,
          segmentId: lessonId ? sentence.id : undefined,
          attemptNumber: attempts + 1,
          audioBlob,
          fileName,
        });
        setResult(scored);
        setAttempts((n) => n + 1);
        onScored(scored);
      } catch (error) {
        setScoringError(
          getApiErrorMessage(
            error,
            "Could not score your voice. Please try again.",
          ),
        );
        throw error;
      }
    },
  });

  const handleMic = () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    onPauseVideo();
    setScoringError(null);
    clearError();
    void startRecording();
  };

  const pace = result
    ? paceHint(result.scores.durationSeconds, clipSeconds)
    : null;
  const failed = status === "error";
  const canTryAgain =
    attempts > 0 && attempts < MAX_ATTEMPTS && !isRecording && !isSending;

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-[13px] font-semibold text-ink-muted">
              Say it like{" "}
              {sentence.speaker ? sentence.speaker : "the speaker"}
            </p>
            {result ? (
              <ColouredSentence
                text={sentence.text}
                words={result.words}
                onSpeak={(word) => speak(word)}
                className="text-xl font-semibold"
              />
            ) : (
              <p className="text-xl font-semibold leading-relaxed text-ink">
                {sentence.text}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onPlaySentence}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 self-start rounded-full bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
          >
            <Volume2 size={16} aria-hidden />
            Listen
          </button>
        </div>

        {(sentence.tip || sentence.vietnameseMeaning) && (
          <div className="space-y-1 rounded-xl bg-brand-50 px-4 py-3 text-sm">
            {sentence.tip && (
              <p className="text-ink">
                <span className="font-semibold">Tip: </span>
                {sentence.tip}
              </p>
            )}
            {sentence.vietnameseMeaning && (
              <p lang="vi" className="text-ink-muted">
                {sentence.vietnameseMeaning}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-white p-6 text-center">
        <button
          type="button"
          onClick={handleMic}
          disabled={isSending}
          aria-label={isRecording ? "Stop recording" : "Record yourself"}
          className={cn(
            "grid size-16 cursor-pointer place-items-center rounded-full text-white transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60",
            isRecording
              ? "animate-pulse bg-rose-600"
              : "bg-brand-600 hover:bg-brand-700",
          )}
        >
          {isSending ? (
            <Loader2 size={26} className="animate-spin" aria-hidden />
          ) : isRecording ? (
            <Square size={22} className="fill-current" aria-hidden />
          ) : (
            <Mic size={26} aria-hidden />
          )}
        </button>
        <div role="status">
          <p className="text-[15px] font-semibold text-ink">
            {isSending
              ? "Scoring your voice…"
              : isRecording
                ? `Recording… ${recordingSeconds}s. Tap to stop`
                : attempts > 0
                  ? "Tap the mic to try again"
                  : "Tap the mic and say the sentence"}
          </p>
          <p className="text-sm text-ink-muted">
            {isRecording
              ? "Speak at the speaker's speed."
              : "Listen first, then say it. Headphones help."}
          </p>
        </div>

        {failed && (
          <div
            role="alert"
            className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-sm text-amber-950"
          >
            <span className="flex items-start gap-2">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
              {scoringError ?? errorMessage}
            </span>
            {hasLastBlob && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void retryLastBlob()}
              >
                Score again
              </Button>
            )}
          </div>
        )}
      </section>

      {result && !isRecording && (
        <section
          aria-label="Your result"
          className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-brand-200 bg-brand-50 p-5"
        >
          <ScoreRing score={result.scores.overallScore} />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[15px] font-semibold text-ink">
              {result.passed
                ? "Nice, that was clear."
                : "Close. Look at the marked words and try again."}
            </p>
            <p className="text-sm text-ink-muted">
              Try {attempts} of {MAX_ATTEMPTS} ·{" "}
              {result.scores.completenessScore}% of the words heard
            </p>
            {pace && <p className="text-sm text-ink-muted">{pace}</p>}
            <p className="text-[13px] text-ink-muted">
              Measured from your voice, so it can be off in a noisy room.
            </p>
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Button
          variant="ghost"
          size="sm"
          icon={Volume2}
          onClick={onPlaySentence}
        >
          Listen again
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {canTryAgain && (
            <Button variant="outline" icon={RotateCcw} onClick={handleMic}>
              Try again
            </Button>
          )}
          <Button
            variant={
              result?.passed || attempts >= MAX_ATTEMPTS ? "primary" : "outline"
            }
            disabled={attempts === 0 || isRecording || isSending}
            onClick={onNext}
          >
            {isLast ? "Finish" : "Next sentence →"}
          </Button>
        </div>
      </div>
    </div>
  );
}
