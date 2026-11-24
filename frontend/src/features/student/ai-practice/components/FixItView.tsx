import { useCallback, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Mic, Square, Volume2, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { useVoiceRecorder } from "../hooks/useVoiceRecorder";
import { PronunciationHeatmap } from "./PronunciationHeatmap";
import type { FixItAttemptResult, FixItItem } from "../types";

const MAX_ATTEMPTS = 3;

/** Average score of one sound across the scored words (e.g. every /θ/ in "think, three"). */
function phoneScore(result: FixItAttemptResult, phone: string | null | undefined): number | null {
  if (!phone) return null;
  const scores = result.words.flatMap((w) => (w.phones ?? []).filter((p) => p.phone === phone).map((p) => p.score));
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
}

interface FixItViewProps {
  items: FixItItem[];
  onSpeak: (text: string) => void;
  onClose: () => void;
}

export function FixItView({ items, onSpeak, onClose }: FixItViewProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [result, setResult] = useState<FixItAttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fixedCount, setFixedCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  // A sentence is said from memory first: the fix shows after the first try (or on request).
  const [revealed, setRevealed] = useState(false);

  const item = items[index];
  const showTarget = item?.kind === "sound" || revealed || result !== null;

  const handleSend = useCallback(
    async ({ audioBlob, fileName }: { audioBlob: Blob; fileName: string }) => {
      if (!item) return;
      setError(null);
      try {
        const res = await aiPracticeApi.submitFixItAttempt({
          mistakeId: item.mistakeId,
          attemptNumber: attempt,
          audioBlob,
          fileName,
        });
        setResult(res);
        if (res.passed) setFixedCount((n) => n + 1);
        if (!res.isFinal) setAttempt((n) => n + 1);
      } catch (err) {
        // Scoring failed (service down, bad audio): the attempt doesn't count, just try again.
        setError(getApiErrorMessage(err, "Could not check your voice. Please try again."));
      }
    },
    [item, attempt],
  );

  const recorder = useVoiceRecorder({ onSend: handleSend, maxDurationSeconds: 20 });
  const isRecording = recorder.status === "recording" || recorder.status === "requesting";
  const isChecking = recorder.status === "sending";
  const isItemDone = !!result?.isFinal;

  const handleMic = () => {
    if (isRecording) {
      recorder.stopRecording();
      return;
    }
    setError(null);
    recorder.clearError();
    recorder.startRecording();
  };

  const handleNext = () => {
    if (index + 1 >= items.length) {
      recorder.releaseMic();
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setAttempt(1);
    setResult(null);
    setError(null);
    setRevealed(false);
  };

  const handleClose = () => {
    recorder.cancelRecording();
    recorder.releaseMic();
    onClose();
  };

  const handleSpeakWord = (word: string) => {
    setSpeakingWord(word);
    onSpeak(word);
    window.setTimeout(() => setSpeakingWord(null), 1500);
  };

  if (finished || !item) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-canvas px-4 text-center">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 shadow-sm">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={28} />
          </div>
          <h2 className="mt-4 text-lg font-black text-ink">
            {fixedCount === items.length ? "All fixed!" : "Nice practice!"}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            You fixed {fixedCount} of {items.length}. We&rsquo;ll bring the rest back in your next calls.
          </p>
          <button
            type="button"
            onClick={handleClose}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-brand-600 px-6 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 cursor-pointer"
          >
            Back to my report
          </button>
        </div>
      </div>
    );
  }

  const failedText =
    result && !result.passed
      ? result.saidOriginal
        ? result.isFinal
          ? "That still sounded like your old sentence. Look at the fix above; we'll practice it again next time."
          : `That sounded like your old sentence. Look at the fix above and try again (try ${attempt} of ${MAX_ATTEMPTS}).`
        : result.isFinal
          ? "Good effort! We'll practice this one again next time."
          : `Almost! Listen once more and try again (try ${attempt} of ${MAX_ATTEMPTS}).`
      : null;

  return (
    <div className="flex h-full flex-col bg-canvas">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-4">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close and go back to the report"
          className="grid h-9 w-9 place-items-center rounded-full text-ink-muted transition hover:bg-surface-muted cursor-pointer"
        >
          <X size={18} />
        </button>
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-ink">Fix it</span>
          <span aria-hidden className="flex gap-1">
            {items.map((it, i) => (
              <span
                key={it.mistakeId}
                className={cn("h-1.5 w-5 rounded-full", i < index ? "bg-emerald-500" : i === index ? "bg-brand-500" : "bg-line")}
              />
            ))}
          </span>
          <span className="sr-only">
            Item {index + 1} of {items.length}
          </span>
        </div>
        <span className="w-9" />
      </header>

      <main className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-8">
        <div className="w-full max-w-xl space-y-5">
          <div className="rounded-2xl border border-line bg-white p-6 text-center shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {item.kind === "sound"
                ? t("studentHome:fixIt.practiceSound", {
                    phone: item.phone ?? "?",
                    defaultValue: `Practice the /${item.phone ?? "?"}/ sound`,
                  })
                : t("studentHome:fixIt.fixFromMemory", "Fix it from memory")}
            </p>
            {item.original && (
              <p className="mt-3 text-sm text-ink-muted">
                {t("studentHome:fixIt.youSaid", "You said:")}{" "}
                <span className="line-through">{item.original}</span>
              </p>
            )}
            {item.kind === "sentence" && item.tipVi && (
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">{item.tipVi}</p>
            )}
            {item.kind === "sound" && item.tipVi && (
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-muted">{item.tipVi}</p>
            )}
            {item.kind === "sound" && item.pairs.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink-muted">
                  {t("studentHome:fixIt.hearDifference", "Hear the difference")}
                </p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {item.pairs.map((pair) => (
                    <span
                      key={`${pair.target}-${pair.contrast}`}
                      className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted px-1 py-1 text-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onSpeak(pair.target)}
                        className="rounded-full bg-white px-2.5 py-0.5 font-bold text-brand-800 shadow-2xs hover:bg-brand-50 cursor-pointer"
                      >
                        {pair.target}
                      </button>
                      <span aria-hidden className="text-ink-muted">≠</span>
                      <span className="sr-only">is different from</span>
                      <button
                        type="button"
                        onClick={() => onSpeak(pair.contrast)}
                        className="rounded-full px-2.5 py-0.5 text-ink-muted hover:bg-white cursor-pointer"
                      >
                        {pair.contrast}
                      </button>
                    </span>
                  ))}
                </div>
                <p className="mt-4 text-xs font-semibold text-ink-muted">
                  {t("studentHome:fixIt.nowSayWords", "Now say these words")}
                </p>
              </div>
            )}
            {showTarget ? (
              <>
                <p className="mt-3 text-2xl font-black leading-snug text-ink">{item.target}</p>
                <button
                  type="button"
                  onClick={() => onSpeak(item.target)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 cursor-pointer"
                >
                  <Volume2 size={15} />
                  {t("studentHome:fixIt.listen", "Listen")}
                </button>
              </>
            ) : (
              <>
                <p className="mt-4 text-base font-semibold text-ink">
                  {t("studentHome:fixIt.sayWholeSentence", "Say the whole sentence the correct way.")}
                </p>
                <button
                  type="button"
                  onClick={() => setRevealed(true)}
                  className="mt-3 inline-flex items-center rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-ink-muted transition hover:bg-surface-muted cursor-pointer"
                >
                  {t("studentHome:fixIt.showAnswer", "Show answer")}
                </button>
              </>
            )}
          </div>

          {result && (
            <div className="space-y-3">
              <p
                role="status"
                className={cn(
                  "rounded-xl px-4 py-2.5 text-center text-sm font-semibold",
                  result.passed ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950",
                )}
              >
                {result.passed ? t("studentHome:fixIt.clearSound", "Great! That sounded clear.") : failedText}
              </p>
              {item.kind === "sentence" && result.isFinal && (
                <p className="text-center text-xs text-ink-muted">
                  Speaking it builds the habit. To master this grammar point, answer it in &ldquo;Practise mistakes&rdquo;.
                </p>
              )}
              {item.kind === "sound" && phoneScore(result, item.phone) !== null && (
                <p className="text-center text-sm font-semibold text-ink">
                  Your /{item.phone}/ sound: {phoneScore(result, item.phone)}/100
                </p>
              )}
              <PronunciationHeatmap
                words={result.words}
                scores={result.scores}
                onSpeakWord={handleSpeakWord}
                speakingWord={speakingWord}
              />
            </div>
          )}

          {(error || recorder.errorMessage) && (
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-center text-sm text-rose-900">
              {error || recorder.errorMessage}
            </p>
          )}
        </div>
      </main>

      <footer className="flex shrink-0 flex-col items-center gap-3 border-t border-line bg-white px-4 py-5">
        {isItemDone ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-600 px-8 text-sm font-bold text-white shadow-md transition hover:bg-brand-700 cursor-pointer"
          >
            {index + 1 >= items.length
              ? t("studentHome:fixIt.finish", "Finish")
              : t("studentHome:fixIt.nextMistake", "Next")}
            <ArrowRight size={16} />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleMic}
              disabled={isChecking}
              aria-label={isRecording ? "Stop and check" : "Start talking"}
              className={cn(
                "grid h-[72px] w-[72px] place-items-center rounded-full bg-brand-600 text-white shadow-xl transition active:scale-95 disabled:opacity-60 cursor-pointer",
                isRecording && "ring-4 ring-brand-300/60",
              )}
            >
              {isChecking ? (
                <Loader2 size={26} className="animate-spin" />
              ) : isRecording ? (
                <Square size={22} className="fill-current" />
              ) : (
                <Mic size={28} />
              )}
            </button>
            <p className="text-sm font-semibold text-ink-muted" role="status">
              {isChecking
                ? t("studentHome:call.finishing", "Checking…")
                : isRecording
                  ? t(
                      "studentHome:call.listeningTap",
                      "Listening… tap ■ when you're done",
                    )
                  : t(
                      "studentHome:fixIt.sayWholeSentence",
                      "Tap the mic and say it",
                    )}
            </p>
          </>
        )}
      </footer>
    </div>
  );
}
