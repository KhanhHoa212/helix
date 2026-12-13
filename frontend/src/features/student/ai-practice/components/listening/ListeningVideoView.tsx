import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import { formatDuration } from "../../data/listeningLessons";
import type {
  ListeningQuizResultItem,
  ListeningVideo,
} from "../../types/listening";
import {
  BestBars,
  BestDictation,
  MODES,
  VideoThumb,
  keptShare,
  modeState,
  type Kept,
  type ListeningMode,
} from "./listeningLobbyParts";

interface ListeningVideoViewProps {
  video: ListeningVideo;
  result?: ListeningQuizResultItem;
  quizKept?: Kept | null;
  dictationKept?: Kept | null;
  /** The mode whose quiz or script is being fetched, if any. */
  loadingMode: ListeningMode | null;
  error: string | null;
  onStart: (mode: ListeningMode) => void;
}

/** Where one mode of the video stands, as a bar and a number: how far an unfinished try got, or the best try. */
function ModeStatus({
  mode,
  kept,
  result,
  status,
}: {
  mode: ListeningMode;
  kept?: Kept | null;
  result?: ListeningQuizResultItem;
  status: string | null;
}) {
  if (kept)
    return (
      <span className="flex items-center gap-3 text-orange-700">
        <span
          aria-hidden
          className="relative h-2 w-28 overflow-hidden rounded-sm bg-line-dark"
        >
          <i
            className="absolute inset-y-0 left-0 bg-accent-600"
            style={{ width: `${Math.max(4, keptShare(kept))}%` }}
          />
        </span>
        <span className="tabular-nums">{status}</span>
      </span>
    );
  if (mode === "dictation") {
    if (!result || result.dictationAttempts === 0) return null;
    return (
      <span className="flex items-center gap-3">
        <BestDictation result={result} large />
      </span>
    );
  }
  if (!result || result.attempts === 0) return null;
  return (
    <span className="flex items-center gap-3">
      <BestBars
        best={result.bestFirstTryCorrect}
        total={result.totalQuestions}
        large
      />
      <span className="tabular-nums">
        Best {result.bestFirstTryCorrect}/{result.totalQuestions}
      </span>
    </span>
  );
}

/** One way to practise the video: its icon and name, a line on what to do, where the student stands, one button. */
function ModeOption({
  mode,
  kept,
  result,
  loading,
  disabled,
  onStart,
}: {
  mode: ListeningMode;
  kept?: Kept | null;
  result?: ListeningQuizResultItem;
  loading: boolean;
  disabled: boolean;
  onStart: () => void;
}) {
  const m = MODES[mode];
  const Icon = m.icon;
  const { action, status } = modeState(kept, result, mode);
  return (
    <section
      aria-labelledby={`mode-${mode}`}
      className="flex flex-col gap-4 py-6 first:pt-0 last:pb-0"
    >
      <div className="flex items-center gap-4">
        <span
          aria-hidden
          className="grid size-14 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"
        >
          <Icon size={28} />
        </span>
        <div className="min-w-0">
          <h3
            id={`mode-${mode}`}
            className="text-xl font-bold leading-tight tracking-tight text-ink"
          >
            {m.label}
          </h3>
          <p className="text-[15px] text-ink-muted">{m.lede}</p>
        </div>
      </div>
      <p className="text-[14px] font-semibold text-ink empty:hidden">
        <ModeStatus mode={mode} kept={kept} result={result} status={status} />
      </p>
      <Button
        size="lg"
        className="w-full"
        icon={loading ? Loader2 : Play}
        disabled={disabled}
        onClick={onStart}
        aria-label={loading ? undefined : `${action}: ${m.label}`}
      >
        {loading ? m.loading : action}
      </Button>
    </section>
  );
}

/**
 * A video picked from the library: the video on the left, the two ways to practise it on the right. The student
 * chooses one and that one begins; the other stays a separate mode with its own result. Few words: the students
 * are young, so the picture, the icons and one button per mode carry the screen.
 */
export function ListeningVideoView({
  video,
  result,
  quizKept,
  dictationKept,
  loadingMode,
  error,
  onStart,
}: ListeningVideoViewProps) {
  const busy = loadingMode !== null;
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-6 xl:max-w-[1400px] 2xl:max-w-[1680px]">
      {/* The floating Phin would sit on the full-width Start buttons on a phone. */}
      <PhinPageContextBridge
        data={{ key: "listening-video", hideDock: true }}
        syncKey="listening-video"
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start xl:gap-12">
        <section aria-labelledby="video-title" className="min-w-0 space-y-4">
          <VideoThumb video={video} badges={false} play={false} />
          <div className="space-y-2">
            <h1
              id="video-title"
              className="text-balance text-2xl font-bold leading-tight tracking-tight text-ink sm:text-[28px] xl:text-[32px]"
            >
              {video.title}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink-muted">
              <span className="rounded bg-brand-50 px-1.5 py-px text-xs font-bold text-brand-800">
                {video.cefrLevel}
              </span>
              <span>{video.topic}</span>
              <span className="tabular-nums">
                {formatDuration(video.durationSeconds)}
              </span>
            </p>
          </div>
        </section>

        <section aria-labelledby="choose-mode" className="min-w-0">
          <h2 id="choose-mode" className="sr-only">
            Choose how to practise
          </h2>
          {error && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              {error}
            </p>
          )}
          <div className="divide-y divide-line">
            <ModeOption
              mode="quiz"
              kept={quizKept}
              result={result}
              loading={loadingMode === "quiz"}
              disabled={busy}
              onStart={() => onStart("quiz")}
            />
            <ModeOption
              mode="dictation"
              kept={dictationKept}
              result={result}
              loading={loadingMode === "dictation"}
              disabled={busy}
              onStart={() => onStart("dictation")}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
