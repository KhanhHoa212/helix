import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2, Play, Search } from "lucide-react";
import { Button } from "@/components/ui";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import { formatDuration } from "../../data/listeningLessons";
import type {
  ListeningQuiz,
  ListeningQuizResultItem,
  ListeningVideo,
} from "../../types/listening";

interface ListeningLobbyViewProps {
  onOpen: (quiz: ListeningQuiz) => void;
}

const LEVELS = ["All", "A1", "A2", "B1", "B2", "C1"] as const;

/** The grid grows by this many videos each time the student asks for more. */
const PAGE_SIZE = 12;

const RESULTS_KEY = ["ai-practice", "listening-quiz-results"] as const;
const VIDEOS_KEY = ["ai-practice", "listening-videos"] as const;

// The first student at a level to start a video waits while the AI writes questions for that level.
const LOADING_LABEL = "Writing questions for your level…";

const thumbnail = (videoId: string) =>
  `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

const inputClass =
  "min-h-11 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-200";

/** One bar per question: the same bar idea as the HELIX mark, used as a score. */
function BestBars({ best, total }: { best: number; total: number }) {
  return (
    <span aria-hidden className="inline-flex gap-[3px]">
      {Array.from({ length: total }, (_, i) => (
        <i
          key={i}
          className={cn(
            "h-[5px] w-3 rounded-sm",
            i < best ? "bg-emerald-600" : "bg-line-dark",
          )}
        />
      ))}
    </span>
  );
}

/** A video's picture. The box clips the image, so the black bars YouTube bakes into 4:3 pictures stay out of sight. */
function VideoThumb({
  video,
  loading,
  large = false,
}: {
  video: ListeningVideo;
  loading: boolean;
  large?: boolean;
}) {
  return (
    <span className="relative block aspect-video overflow-hidden bg-brand-950">
      <img
        src={thumbnail(video.videoId)}
        alt=""
        loading="lazy"
        className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
      />
      <span
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent"
      />
      <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-brand-800">
        {video.cefrLevel}
      </span>
      <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 px-2 py-0.5 text-xs font-semibold tabular-nums text-white">
        {formatDuration(video.durationSeconds)}
      </span>
      <span
        aria-hidden
        className={cn(
          "absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/95 text-brand-800 shadow-lg transition-opacity duration-200",
          large ? "size-14" : "size-12",
          loading
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
        )}
      >
        {loading ? (
          <Loader2 size={20} className="animate-spin" />
        ) : (
          <Play size={20} className="ml-0.5 fill-current" />
        )}
      </span>
    </span>
  );
}

/** A video in the grid: the whole card is the button. */
function VideoCard({
  video,
  result,
  loading,
  disabled,
  onStart,
}: {
  video: ListeningVideo;
  result?: ListeningQuizResultItem;
  loading: boolean;
  disabled: boolean;
  onStart: () => void;
}) {
  // Opened but not finished: it has a row in the student's results, but no score.
  const unfinished = result !== undefined && result.attempts === 0;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onStart}
      aria-label={`${unfinished ? "Continue" : "Start"}: ${video.title}`}
      className="group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-white text-left shadow-sm transition-all duration-200 enabled:hover:-translate-y-0.5 enabled:hover:border-brand-300 enabled:hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-70"
    >
      <VideoThumb video={video} loading={loading} />
      <span className="flex flex-1 flex-col gap-1.5 px-4 pb-2 pt-3.5">
        <span className="line-clamp-2 text-base font-semibold leading-snug text-ink xl:text-lg">
          {video.title}
        </span>
        <span className="text-[13px] font-medium text-ink-muted xl:text-sm">
          {video.channelTitle} · {video.topic}
        </span>
        <span className="line-clamp-2 text-[13.5px] text-ink-muted xl:text-[15px]">
          {video.description}
        </span>
      </span>
      <span className="flex items-center justify-between gap-3 px-4 pb-3.5 pt-2">
        <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-ink-muted">
          {unfinished ? (
            "Not finished yet"
          ) : result ? (
            <>
              <BestBars
                best={result.bestFirstTryCorrect}
                total={result.totalQuestions}
              />
              Best {result.bestFirstTryCorrect}/{result.totalQuestions}
            </>
          ) : (
            "Not tried yet"
          )}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand-700 group-hover:text-brand-800">
          {loading ? LOADING_LABEL : unfinished ? "Continue" : "Start"}
          {!loading && <ArrowRight size={15} aria-hidden />}
        </span>
      </span>
    </button>
  );
}

export function ListeningLobbyView({ onOpen }: ListeningLobbyViewProps) {
  const queryClient = useQueryClient();
  const library = useQuery({
    queryKey: VIDEOS_KEY,
    queryFn: aiPracticeApi.getListeningVideos,
    // The library only changes with a new release.
    staleTime: 60 * 60 * 1000,
  });
  const allVideos = useMemo(() => library.data ?? [], [library.data]);
  const { data: results } = useQuery({
    queryKey: RESULTS_KEY,
    queryFn: aiPracticeApi.getListeningQuizResults,
  });
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("All");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resultOf = (videoId: string) =>
    results?.find((r) => r.videoId === videoId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allVideos.filter(
      (video) =>
        (level === "All" || video.cefrLevel === level) &&
        (!q ||
          video.title.toLowerCase().includes(q) ||
          video.channelTitle.toLowerCase().includes(q) ||
          video.topic.toLowerCase().includes(q)),
    );
  }, [allVideos, level, search]);
  const videos = filtered.slice(0, shown);

  /** The video the student most likely wants next: the last one they finished, else the first in the library. */
  const featured = useMemo<{
    video: ListeningVideo;
    result?: ListeningQuizResultItem;
  } | null>(() => {
    const latest = [...(results ?? [])]
      .filter((r) => r.lastAttemptAt !== null)
      .sort((a, b) =>
        (b.lastAttemptAt ?? "").localeCompare(a.lastAttemptAt ?? ""),
      )
      .map((result) => ({
        result,
        video: allVideos.find((v) => v.videoId === result.videoId),
      }))
      .find((entry) => entry.video);
    if (latest?.video) return { video: latest.video, result: latest.result };
    const first = allVideos[0];
    return first ? { video: first } : null;
  }, [allVideos, results]);

  /** Starting a video asks for its questions: the AI writes them for the student's level the first time. */
  const openVideo = async (videoId: string) => {
    setError(null);
    setLoadingId(videoId);
    try {
      const quiz = await queryClient.fetchQuery({
        queryKey: ["ai-practice", "listening-quiz", videoId],
        queryFn: () => aiPracticeApi.getListeningQuiz(videoId),
        staleTime: 60 * 60 * 1000,
      });
      // Opening a video counts as a visit, even if the quiz is left unfinished.
      void queryClient.invalidateQueries({ queryKey: RESULTS_KEY });
      onOpen(quiz);
    } catch (e) {
      setError(getApiErrorMessage(e, "Could not load this video. Try again."));
    } finally {
      setLoadingId(null);
    }
  };

  const busy = loadingId !== null;
  const levelCount = (item: (typeof LEVELS)[number]) =>
    item === "All"
      ? allVideos.length
      : allVideos.filter((v) => v.cefrLevel === item).length;
  const featuredLoading =
    featured !== null && loadingId === featured.video.videoId;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 max-md:pb-28 sm:px-6 lg:px-8 lg:py-8 xl:max-w-[1400px] xl:space-y-8 2xl:max-w-[1680px]">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-ink xl:text-4xl">
            Listening
          </h1>
          <p className="max-w-2xl text-[15px] text-ink-muted xl:max-w-3xl xl:text-lg">
            Watch a real 5-6 minute English video. When you start it, the AI
            writes questions about what is said, for your level. The video
            pauses to ask them, and you can replay the part with the answer.
          </p>
        </div>

        {library.isError && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            {getApiErrorMessage(
              library.error,
              "Could not load the videos. Try again.",
            )}{" "}
            <button
              type="button"
              onClick={() => void library.refetch()}
              className="cursor-pointer font-semibold underline"
            >
              Retry
            </button>
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            {error}
          </p>
        )}

        {featured && (
          <section
            aria-label={featured.result ? "Continue practising" : "Start here"}
            className="grid items-center gap-5 rounded-2xl border border-line bg-white p-4 shadow-sm md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-7 md:p-5 xl:gap-10 xl:p-7"
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => void openVideo(featured.video.videoId)}
              aria-label={`Start: ${featured.video.title}`}
              className="group block w-full cursor-pointer overflow-hidden rounded-xl text-left shadow-md ring-1 ring-black/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait"
            >
              <VideoThumb
                video={featured.video}
                loading={featuredLoading}
                large
              />
            </button>

            <div className="space-y-3">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.1em] text-brand-900">
                <span
                  aria-hidden
                  className="size-2 rounded-full bg-orange-500"
                />
                {featured.result
                  ? `Continue practising · Best ${featured.result.bestFirstTryCorrect}/${featured.result.totalQuestions}`
                  : "Start here"}
              </p>
              <h2 className="text-balance text-2xl font-bold leading-tight tracking-tight text-ink sm:text-[28px] xl:text-4xl">
                {featured.video.title}
              </h2>
              <p className="text-sm font-medium text-ink-muted xl:text-base">
                {[
                  featured.video.channelTitle,
                  featured.video.topic,
                  featured.video.cefrLevel,
                ].join(" · ")}
              </p>
              <p className="max-w-xl text-[15px] text-ink-muted xl:text-lg">
                {featured.video.description}
              </p>
              <Button
                icon={featuredLoading ? Loader2 : Play}
                disabled={busy}
                onClick={() => void openVideo(featured.video.videoId)}
              >
                {featuredLoading
                  ? LOADING_LABEL
                  : featured.result
                    ? "Practise again"
                    : "Start"}
              </Button>
            </div>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <h2 className="text-xl font-bold tracking-tight text-ink">
            All videos
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Level"
              className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-white p-[3px]"
            >
              {LEVELS.map((item) => {
                const count = levelCount(item);
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={level === item}
                    onClick={() => {
                      setLevel(item);
                      setShown(PAGE_SIZE);
                    }}
                    className={cn(
                      "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-colors",
                      level === item
                        ? "bg-brand-50 text-brand-800 ring-1 ring-brand-100"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink",
                      count === 0 && level !== item && "opacity-55",
                    )}
                  >
                    {item}
                    <span className="font-medium opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>
            <label className="relative block min-w-52 flex-1 sm:max-w-xs">
              <span className="sr-only">Search videos</span>
              <Search
                size={16}
                aria-hidden
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setShown(PAGE_SIZE);
                }}
                placeholder="Search videos"
                className={inputClass}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:gap-6 2xl:grid-cols-4">
          {videos.map((video) => (
            <VideoCard
              key={video.videoId}
              video={video}
              result={resultOf(video.videoId)}
              loading={loadingId === video.videoId}
              disabled={busy}
              onStart={() => void openVideo(video.videoId)}
            />
          ))}
        </div>

        {library.isPending && (
          <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-white p-10 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin" aria-hidden />
            Loading videos…
          </p>
        )}

        {library.isSuccess && filtered.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-sm text-ink-muted">
            No videos match. Try another level or search.
          </p>
        )}

        {filtered.length > videos.length && (
          <div className="flex flex-col items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setShown((count) => count + PAGE_SIZE)}
            >
              Show more videos
            </Button>
            <p className="text-[13px] text-ink-muted">
              Showing {videos.length} of {filtered.length}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
