import { Keyboard, ListChecks, Play } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { formatDuration } from "../../data/listeningLessons";
import type {
  ListeningQuizResultItem,
  ListeningVideo,
} from "../../types/listening";
import { wordShare, type DictationProgress } from "./listeningDictation";
import type { ListeningProgress } from "./listeningProgress";

/**
 * The two ways to practise a video: `quiz` has the AI write questions about what is said (understanding the meaning);
 * `dictation` plays real sentences of it one by one to type (hearing every word).
 */
export type ListeningMode = "quiz" | "dictation";

/** The two modes, kept to a word and a line: the students are young, and the video does the teaching. */
export const MODES: Record<
  ListeningMode,
  {
    label: string;
    icon: typeof ListChecks;
    /** What the student does, in a few words. */
    lede: string;
    loading: string;
  }
> = {
  quiz: {
    label: "Quiz",
    icon: ListChecks,
    lede: "Watch and answer questions",
    loading: "Writing questions…",
  },
  dictation: {
    label: "Dictation",
    icon: Keyboard,
    lede: "Listen and type each sentence",
    loading: "Getting the script…",
  },
};

export const thumbnail = (videoId: string) =>
  `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/** One bar per question: the same bar idea as the HELIX mark, used as a score. */
export function BestBars({
  best,
  total,
  large = false,
}: {
  best: number;
  total: number;
  large?: boolean;
}) {
  return (
    <span aria-hidden className="inline-flex gap-[3px]">
      {Array.from({ length: total }, (_, i) => (
        <i
          key={i}
          className={cn(
            "rounded-sm",
            large ? "h-2 w-5" : "h-[5px] w-3",
            i < best ? "bg-[var(--tone-healthy-fill)]" : "bg-line-dark",
          )}
        />
      ))}
    </span>
  );
}

/** The best dictation of a video: a bar filled to its share of right words, and the share. */
export function BestDictation({
  result,
  large = false,
}: {
  result: ListeningQuizResultItem;
  large?: boolean;
}) {
  const share = wordShare(
    result.bestDictationCorrectWords,
    result.bestDictationTotalWords,
  );
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "relative inline-block overflow-hidden rounded-sm bg-line-dark",
          large ? "h-2 w-28" : "h-[5px] w-16",
        )}
      >
        <i
          className="absolute inset-y-0 left-0 bg-[var(--tone-healthy-fill)]"
          style={{ width: `${share}%` }}
        />
      </span>
      <span className="tabular-nums">Best {share}%</span>
    </>
  );
}

/** What a student left unfinished in this browser: a quiz, or the script of a dictation. */
export type Kept = ListeningProgress | DictationProgress;

export const keptMode = (kept: Kept): ListeningMode =>
  "quiz" in kept ? "quiz" : "dictation";

/** Where an unfinished quiz or dictation stopped: question 3 of 6, sentence 41 of 98. */
export const keptStep = (kept: Kept) =>
  "quiz" in kept
    ? { step: "question", at: kept.index + 1, of: kept.quiz.questions.length }
    : {
        step: "sentence",
        // Every sentence tried, the last one still to type right: "sentence 98 of 98", not 99.
        at: Math.min(
          Object.keys(kept.done).length + 1,
          kept.dictation.items.length,
        ),
        of: kept.dictation.items.length,
      };

/** "Question 3 of 6", "Sentence 41 of 98". */
export const keptAt = (kept: Kept) => {
  const { step, at, of } = keptStep(kept);
  return `${step[0].toUpperCase()}${step.slice(1)} ${at} of ${of}`;
};

/** How much of an unfinished quiz or dictation is done, 0–100, for the bar along the bottom of its picture. */
export const keptShare = (kept: Kept) => {
  const { at, of } = keptStep(kept);
  return of > 0 ? Math.round(((at - 1) / of) * 100) : 0;
};

/** Of a quiz and a dictation left unfinished on the same video, the one touched last. */
export const latestKept = (
  quiz: Kept | null | undefined,
  dictation: Kept | null | undefined,
): Kept | undefined => {
  if (quiz && dictation)
    return quiz.savedAt >= dictation.savedAt ? quiz : dictation;
  return quiz ?? dictation ?? undefined;
};

/**
 * What one mode of a video offers, in one word: continue an unfinished try kept in this browser, try again after
 * finishing it (a quiz gets new questions), or start. `status` is where the unfinished try stopped.
 */
export function modeState(
  progress: Kept | null | undefined,
  result: ListeningQuizResultItem | undefined,
  mode: ListeningMode,
) {
  if (progress) return { action: "Continue", status: keptAt(progress) };
  const tried =
    result !== undefined &&
    (mode === "dictation" ? result.dictationAttempts : result.attempts) > 0;
  return { action: tried ? "Try again" : "Start", status: null };
}

/**
 * Where a video stands, in a few words and an icon per mode: the try left unfinished, else the best of each mode
 * tried. Nothing for a video not tried yet, so a new student sees no empty labels.
 */
export function VideoSummary({
  result,
  quizKept,
  dictationKept,
}: {
  result?: ListeningQuizResultItem;
  quizKept?: Kept | null;
  dictationKept?: Kept | null;
}) {
  const kept = latestKept(quizKept, dictationKept);
  if (kept) {
    const Icon = MODES[keptMode(kept)].icon;
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 tabular-nums text-orange-700">
        <Icon size={14} aria-hidden />
        <span className="sr-only">{MODES[keptMode(kept)].label}:</span>
        <span className="truncate">{keptAt(kept)}</span>
      </span>
    );
  }
  const quizDone = result !== undefined && result.attempts > 0;
  const dictationDone = result !== undefined && result.dictationAttempts > 0;
  if (!quizDone && !dictationDone) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      {quizDone && (
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <ListChecks size={14} aria-hidden className="text-brand-700" />
          <span className="sr-only">Quiz best:</span>
          {result.bestFirstTryCorrect}/{result.totalQuestions}
        </span>
      )}
      {dictationDone && (
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Keyboard size={14} aria-hidden className="text-brand-700" />
          <span className="sr-only">Dictation best:</span>
          {wordShare(
            result.bestDictationCorrectWords,
            result.bestDictationTotalWords,
          )}
          %
        </span>
      )}
    </span>
  );
}

/**
 * A video's picture. The box clips the image, so the black bars YouTube bakes into 4:3 pictures stay out of sight.
 * An unfinished try draws how far it got along the bottom edge, like a video player's watched bar.
 */
export function VideoThumb({
  video,
  progress,
  compact = false,
  badges = !compact,
  play = true,
}: {
  video: ListeningVideo;
  progress?: Kept | null;
  compact?: boolean;
  /** The level and length over the picture; off where they are written beside it. */
  badges?: boolean;
  /** The play mark shown on hover, for a picture inside a button. */
  play?: boolean;
}) {
  return (
    <span className="relative block aspect-video overflow-hidden rounded-lg bg-brand-950">
      <img
        src={thumbnail(video.videoId)}
        alt=""
        width={480}
        height={360}
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
      />
      {badges && (
        <>
          <span className="absolute bottom-2 left-2 rounded bg-white px-1.5 py-0.5 text-xs font-bold text-brand-800">
            {video.cefrLevel}
          </span>
          <span className="absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
            {formatDuration(video.durationSeconds)}
          </span>
        </>
      )}
      {play && (
        <span
          aria-hidden
          className={cn(
            "absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-brand-800 opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100",
            compact ? "size-8" : "size-12",
          )}
        >
          <Play size={compact ? 14 : 20} className="ml-0.5 fill-current" />
        </span>
      )}
      {progress && (
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-1 bg-black/40"
        >
          <i
            className="absolute inset-y-0 left-0 bg-accent-600"
            style={{ width: `${Math.max(4, keptShare(progress))}%` }}
          />
        </span>
      )}
    </span>
  );
}
