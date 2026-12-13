import { useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Play,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import { formatDuration } from "../../data/listeningLessons";
import type {
  ListeningDictation,
  ListeningQuiz,
  ListeningQuizResultItem,
  ListeningVideo,
} from "../../types/listening";
import {
  readDictationProgress,
  type DictationProgress,
} from "./listeningDictation";
import {
  VideoSummary,
  VideoThumb,
  focusRing,
  keptMode,
  latestKept,
  type Kept,
  type ListeningMode,
} from "./listeningLobbyParts";
import {
  hideFromRecent,
  isHiddenFromRecent,
  readHiddenRecent,
  readListeningProgress,
  showInRecent,
  type HiddenRecent,
  readPreviousQuestions,
  sweepListeningStorage,
  type ListeningAnswer,
  type ListeningProgress,
} from "./listeningProgress";
import { ListeningVideoView } from "./ListeningVideoView";

interface ListeningLobbyViewProps {
  /** `resume` is set when the student continues a quiz they did not finish. */
  onOpen: (
    quiz: ListeningQuiz,
    resume: { answers: Record<string, ListeningAnswer>; index: number } | null,
  ) => void;
  onOpenDictation: (dictation: ListeningDictation) => void;
  /** Back to all the practice modes, from the video list. */
  onBackToHub: () => void;
  backToHubLabel: string;
}

const LEVELS = ["All", "A1", "A2", "B1", "B2", "C1"] as const;
type Level = (typeof LEVELS)[number];

/** The grid grows by this many videos each time the student asks for more. */
const PAGE_SIZE = 12;

/** "Recent videos" stays one short list: enough to get back to what the student was doing. */
const RECENT_LIMIT = 4;

const RESULTS_KEY = ["ai-practice", "listening-quiz-results"] as const;
const VIDEOS_KEY = ["ai-practice", "listening-videos"] as const;

const inputClass =
  "min-h-11 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-200";

/** A video in the grid: the whole card is the button, and it opens the video to choose a mode. */
function VideoCard({
  video,
  result,
  quizKept,
  dictationKept,
  onOpen,
}: {
  video: ListeningVideo;
  result?: ListeningQuizResultItem;
  quizKept?: Kept | null;
  dictationKept?: Kept | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${video.title}`}
      className={cn(
        "group flex w-full cursor-pointer flex-col gap-3 rounded-lg text-left",
        focusRing,
      )}
    >
      <VideoThumb
        video={video}
        progress={latestKept(quizKept, dictationKept)}
      />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="line-clamp-2 text-pretty text-base font-semibold leading-snug text-ink transition-colors duration-150 group-hover:text-brand-800">
          {video.title}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-ink-muted">
          <span>{video.topic}</span>
          <VideoSummary
            result={result}
            quizKept={quizKept}
            dictationKept={dictationKept}
          />
        </span>
      </span>
    </button>
  );
}

/** A video in "Recent videos": a short row, so the list reads apart from the library grid. */
function RecentRow({
  video,
  result,
  quizKept,
  dictationKept,
  onOpen,
  onHide,
}: {
  video: ListeningVideo;
  result: ListeningQuizResultItem;
  quizKept?: Kept | null;
  dictationKept?: Kept | null;
  onOpen: () => void;
  /** Takes the video out of the list only: its scores and any unfinished try stay. */
  onHide: () => void;
}) {
  return (
    <li className="relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${video.title}`}
        className={cn(
          "group flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left transition-colors duration-150 hover:bg-surface-hover",
          "pr-11",
          focusRing,
        )}
      >
        <span className="w-28 shrink-0">
          <VideoThumb
            video={video}
            progress={latestKept(quizKept, dictationKept)}
            compact
          />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink">
            {video.title}
          </span>
          <span className="inline-flex min-w-0 items-center text-[12.5px] font-medium text-ink-muted">
            <VideoSummary
              result={result}
              quizKept={quizKept}
              dictationKept={dictationKept}
            />
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onHide}
        aria-label={`Hide ${video.title} from recent videos`}
        title="Hide from recent videos"
        className={cn(
          "absolute right-1 top-1/2 grid size-11 -translate-y-1/2 md:size-9 cursor-pointer place-items-center rounded-full text-ink-subtle transition-colors hover:bg-surface-2 hover:text-ink",
          focusRing,
        )}
      >
        <X size={16} aria-hidden />
      </button>
    </li>
  );
}

/** Grey shapes the size of what is loading, so nothing jumps when the library arrives. */
function LobbySkeleton() {
  return (
    <div aria-hidden className="space-y-8 motion-safe:animate-pulse">
      <div className="grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-8">
        <div className="aspect-video rounded-lg bg-surface-2" />
        <div className="space-y-3 self-center">
          <div className="h-4 w-40 rounded bg-surface-2" />
          <div className="h-8 w-4/5 rounded bg-surface-2" />
          <div className="h-4 w-1/2 rounded bg-surface-2" />
          <div className="h-11 w-36 rounded-xl bg-surface-2" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-3">
            <div className="aspect-video rounded-lg bg-surface-2" />
            <div className="space-y-2">
              <div className="h-4 w-4/5 rounded bg-surface-2" />
              <div className="h-3 w-1/2 rounded bg-surface-2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The video screen's shape while the library loads, so opening a link to a video does not jump. */
function VideoSkeleton() {
  return (
    <div
      aria-hidden
      className="mx-auto grid max-w-6xl gap-6 px-4 py-5 motion-safe:animate-pulse sm:px-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:px-8 lg:py-6 xl:max-w-[1400px] 2xl:max-w-[1680px]"
    >
      <div className="space-y-4">
        <div className="aspect-video rounded-lg bg-surface-2" />
        <div className="h-8 w-4/5 rounded bg-surface-2" />
        <div className="h-4 w-1/2 rounded bg-surface-2" />
      </div>
      <div className="space-y-4">
        <div className="h-44 rounded-lg bg-surface-2" />
        <div className="h-44 rounded-lg bg-surface-2" />
      </div>
    </div>
  );
}

/** Where history entries pushed by the lobby are marked, so "All videos" can step back instead of adding a page. */
interface LobbyHistoryState {
  fromLobby?: boolean;
}

export function ListeningLobbyView({
  onOpen,
  onOpenDictation,
  onBackToHub,
  backToHubLabel,
}: ListeningLobbyViewProps) {
  const queryClient = useQueryClient();
  const userId = useAuth().user?.id;
  const navigate = useNavigate();
  const location = useLocation();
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
  // The open video, the level and the search live in the address, so coming back from a video returns to the
  // same screen and the same list.
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get("video");
  const levelParam = searchParams.get("level");
  const level: Level = LEVELS.includes(levelParam as Level)
    ? (levelParam as Level)
    : "All";
  const search = searchParams.get("q") ?? "";
  const setFilter = (key: "level" | "q", value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && value !== "All") next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const [shown, setShown] = useState(PAGE_SIZE);
  const [loadingMode, setLoadingMode] = useState<ListeningMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Videos hidden from "Recent videos" in this browser, read again if the signed-in student changes. */
  const [hiddenState, setHiddenState] = useState(() => ({
    userId,
    hidden: readHiddenRecent(userId),
  }));
  if (hiddenState.userId !== userId)
    setHiddenState({ userId, hidden: readHiddenRecent(userId) });
  const hiddenRecent = hiddenState.hidden;
  const setHiddenRecent = (hidden: HiddenRecent) =>
    setHiddenState({ userId, hidden });

  const resultOf = (videoId: string) =>
    results?.find((r) => r.videoId === videoId);

  /**
   * Unfinished quizzes kept in this browser, by video. Reading them first cleans up what the browser no longer needs
   * (expired or orphaned quizzes, old "last try" lists), now that the library is known.
   */
  const progressByVideo = useMemo(() => {
    // A quiz is dropped from the browser once its result is saved, which also reloads the results: read again then.
    void results;
    if (allVideos.length > 0)
      sweepListeningStorage(
        userId,
        allVideos.map((v) => v.videoId),
      );
    const map = new Map<string, ListeningProgress>();
    for (const video of allVideos) {
      const progress = readListeningProgress(userId, video.videoId);
      if (progress) map.set(video.videoId, progress);
    }
    return map;
  }, [allVideos, userId, results]);

  /** Unfinished dictations kept in this browser, by video; read again with the results, like the quizzes. */
  const dictationByVideo = useMemo(() => {
    void results;
    const map = new Map<string, DictationProgress>();
    for (const video of allVideos) {
      const progress = readDictationProgress(userId, video.videoId);
      if (progress) map.set(video.videoId, progress);
    }
    return map;
  }, [allVideos, userId, results]);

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

  /**
   * The video the student most likely wants next: the quiz or dictation they left unfinished last, else the video
   * they opened last, else the first in the library.
   */
  const featured = useMemo<{
    video: ListeningVideo;
    result?: ListeningQuizResultItem;
    kept?: Kept;
  } | null>(() => {
    const kept = [...progressByVideo.values(), ...dictationByVideo.values()]
      .sort((a, b) => b.savedAt - a.savedAt)
      .map((entry) => ({
        kept: entry as Kept,
        video: allVideos.find(
          (v) =>
            v.videoId ===
            ("quiz" in entry ? entry.quiz.videoId : entry.dictation.videoId),
        ),
      }))
      .find((entry) => entry.video);
    if (kept?.video)
      return {
        video: kept.video,
        result: results?.find((r) => r.videoId === kept.video?.videoId),
        kept: kept.kept,
      };
    const last = [...(results ?? [])]
      .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
      .map((result) => ({
        result,
        video: allVideos.find((v) => v.videoId === result.videoId),
      }))
      .find((entry) => entry.video);
    if (last?.video) return { video: last.video, result: last.result };
    const first = allVideos[0];
    return first ? { video: first } : null;
  }, [allVideos, results, progressByVideo, dictationByVideo]);

  /** Library videos the student opened lately, newest first, without the one already featured above. */
  const recent = useMemo(
    () =>
      [...(results ?? [])]
        .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
        .map((result) => ({
          result,
          video: allVideos.find((v) => v.videoId === result.videoId),
        }))
        .filter(
          (
            entry,
          ): entry is {
            result: ListeningQuizResultItem;
            video: ListeningVideo;
          } =>
            entry.video !== undefined &&
            entry.video.videoId !== featured?.video.videoId &&
            !isHiddenFromRecent(
              hiddenRecent,
              entry.video.videoId,
              entry.result.lastOpenedAt,
            ),
        )
        .slice(0, RECENT_LIMIT),
    [allVideos, results, featured, hiddenRecent],
  );

  /** Opens a video's screen, where the student chooses Quiz or Dictation. */
  const showVideo = (videoId: string) => {
    setError(null);
    if (videoId in hiddenRecent) setHiddenRecent(showInRecent(userId, videoId));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("video", videoId);
        return next;
      },
      { state: { fromLobby: true } satisfies LobbyHistoryState },
    );
  };

  /** Back to the library: a step back in history when the lobby opened the video, else the same page without it. */
  const closeVideo = () => {
    setError(null);
    if ((location.state as LobbyHistoryState | null)?.fromLobby) {
      navigate(-1);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("video");
        return next;
      },
      { replace: true },
    );
  };

  /**
   * Starts one mode of a video. Continuing reopens the unfinished quiz or dictation kept in this browser where the
   * student stopped; starting (or starting again) asks the server for new questions or the script.
   */
  const openVideo = async (videoId: string, mode: ListeningMode) => {
    setError(null);
    const progress =
      mode === "quiz"
        ? progressByVideo.get(videoId)
        : dictationByVideo.get(videoId);
    if (progress) {
      if ("quiz" in progress)
        onOpen(progress.quiz, {
          answers: progress.answers,
          index: progress.index,
        });
      else onOpenDictation(progress.dictation);
      return;
    }
    setLoadingMode(mode);
    try {
      if (mode === "dictation")
        onOpenDictation(await aiPracticeApi.getListeningDictation(videoId));
      else
        onOpen(
          await aiPracticeApi.getListeningQuiz(
            videoId,
            readPreviousQuestions(userId, videoId),
          ),
          null,
        );
      // Opening a video counts as a visit, even if it is left unfinished.
      void queryClient.invalidateQueries({ queryKey: RESULTS_KEY });
    } catch (e) {
      setError(getApiErrorMessage(e, "Could not load this video. Try again."));
    } finally {
      setLoadingMode(null);
    }
  };

  const levelCount = (item: Level) =>
    item === "All"
      ? allVideos.length
      : allVideos.filter((v) => v.cefrLevel === item).length;
  const browsing = level === "All" && search.trim() === "";
  const showRecent = browsing && recent.length > 0;

  const hideVideo = (videoId: string) =>
    setHiddenRecent(hideFromRecent(userId, videoId));

  // One way back at a time: to the video list from a video, else to all the practice modes.
  const backBar = (
    <header className="flex h-14 shrink-0 items-center border-b border-line bg-white px-4 shadow-2xs sm:px-6">
      <Button
        variant="ghost"
        size="sm"
        icon={ArrowLeft}
        onClick={openId ? closeVideo : onBackToHub}
        className="cursor-pointer font-bold text-ink hover:text-brand-900 max-md:min-h-11"
      >
        {openId ? "All videos" : backToHubLabel}
      </Button>
    </header>
  );

  // A video was picked: its screen, with the two ways to practise it.
  if (openId) {
    const video = allVideos.find((v) => v.videoId === openId);
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {backBar}
        <div key={`video-${openId}`} className="min-h-0 flex-1 overflow-y-auto">
          {video ? (
            <ListeningVideoView
              video={video}
              result={resultOf(video.videoId)}
              quizKept={progressByVideo.get(video.videoId)}
              dictationKept={dictationByVideo.get(video.videoId)}
              loadingMode={loadingMode}
              error={error}
              onStart={(mode) => void openVideo(video.videoId, mode)}
            />
          ) : library.isPending ? (
            <>
              <p className="sr-only" role="status">
                Loading the video…
              </p>
              <VideoSkeleton />
            </>
          ) : (
            <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
              <p role="alert" className="text-[15px] font-semibold text-ink">
                {library.isError
                  ? getApiErrorMessage(
                      library.error,
                      "Could not load the videos. Check your connection and try again.",
                    )
                  : "This video is not in the library any more."}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                {library.isError && (
                  <Button
                    variant="outline"
                    icon={RotateCcw}
                    onClick={() => void library.refetch()}
                  >
                    Retry
                  </Button>
                )}
                <Button icon={ArrowLeft} onClick={closeVideo}>
                  All videos
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const featuredMode = featured?.kept ? keptMode(featured.kept) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {backBar}
      <div key="library" className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 xl:max-w-[1400px] 2xl:max-w-[1680px]">
          <header className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight text-ink xl:text-4xl">
              Listening
            </h1>
            <p className="max-w-2xl text-pretty text-[15px] leading-relaxed text-ink-muted xl:text-base">
              Pick a video, then choose Quiz or Dictation.
            </p>
          </header>

          {library.isError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              <span>
                {getApiErrorMessage(
                  library.error,
                  "Could not load the videos. Check your connection and try again.",
                )}
              </span>
              <Button
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => void library.refetch()}
              >
                Retry
              </Button>
            </div>
          )}

          {library.isPending && (
            <>
              <p className="sr-only" role="status">
                Loading videos…
              </p>
              <LobbySkeleton />
            </>
          )}

          {featured && (
            <div
              className={cn(
                "grid gap-6",
                showRecent &&
                  "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start",
              )}
            >
              {/* The one big thing on the page: the video the student most likely wants next. */}
              <section
                aria-labelledby="featured-title"
                className="grid items-center gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-8"
              >
                <button
                  type="button"
                  onClick={() => showVideo(featured.video.videoId)}
                  aria-label={`Open ${featured.video.title}`}
                  tabIndex={-1}
                  className="group block w-full cursor-pointer rounded-lg text-left"
                >
                  <VideoThumb
                    video={featured.video}
                    progress={featured.kept}
                    badges={false}
                  />
                </button>

                <div className="min-w-0 space-y-3">
                  <p className="text-sm font-semibold text-orange-700">
                    {featured.kept
                      ? "Keep going"
                      : featured.result
                        ? "Your last video"
                        : "Start here"}
                  </p>
                  <h2
                    id="featured-title"
                    className="text-balance text-2xl font-bold leading-tight tracking-tight text-ink sm:text-[28px] xl:text-[32px]"
                  >
                    {featured.video.title}
                  </h2>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink-muted">
                    <span className="rounded bg-brand-50 px-1.5 py-px text-xs font-bold text-brand-800">
                      {featured.video.cefrLevel}
                    </span>
                    <span>{featured.video.topic}</span>
                    <span className="tabular-nums">
                      {formatDuration(featured.video.durationSeconds)}
                    </span>
                  </p>
                  <p className="text-[14px] font-semibold text-ink empty:hidden">
                    <VideoSummary
                      result={featured.result}
                      quizKept={featured.kept}
                    />
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {featured.kept && featuredMode ? (
                      <>
                        <Button
                          icon={Play}
                          onClick={() =>
                            void openVideo(featured.video.videoId, featuredMode)
                          }
                        >
                          Continue
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => showVideo(featured.video.videoId)}
                        >
                          Open video
                        </Button>
                      </>
                    ) : (
                      <Button
                        icon={ArrowRight}
                        onClick={() => showVideo(featured.video.videoId)}
                      >
                        Open video
                      </Button>
                    )}
                  </div>
                </div>
              </section>

              {showRecent && (
                <section
                  aria-labelledby="recent-videos"
                  className="min-w-0 xl:border-l xl:border-line xl:pl-6"
                >
                  <h2
                    id="recent-videos"
                    className="px-2 pb-1 text-base font-bold tracking-tight text-ink"
                  >
                    Recent videos
                  </h2>
                  <ul className="grid gap-0.5 sm:grid-cols-2 xl:grid-cols-1">
                    {recent.map(({ video, result }) => (
                      <RecentRow
                        key={video.videoId}
                        video={video}
                        result={result}
                        quizKept={progressByVideo.get(video.videoId)}
                        dictationKept={dictationByVideo.get(video.videoId)}
                        onOpen={() => showVideo(video.videoId)}
                        onHide={() => hideVideo(video.videoId)}
                      />
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {library.isSuccess && (
            <section aria-labelledby="all-videos" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="all-videos"
                  className="text-xl font-bold tracking-tight text-ink"
                >
                  All videos{" "}
                  <span className="font-semibold tabular-nums text-ink-muted">
                    {filtered.length}
                  </span>
                </h2>
                <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                  <div
                    role="group"
                    aria-label="Level"
                    className="inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-line bg-white p-[3px]"
                  >
                    {LEVELS.map((item) => {
                      const count = levelCount(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={level === item}
                          onClick={() => {
                            setFilter("level", item);
                            setShown(PAGE_SIZE);
                          }}
                          className={cn(
                            "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 md:min-h-9 text-[13px] font-semibold transition-colors duration-150",
                            focusRing,
                            level === item
                              ? "bg-brand-600 text-white"
                              : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                            count === 0 && level !== item && "opacity-55",
                          )}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                  <label className="relative block w-full sm:w-64">
                    <span className="sr-only">Search videos</span>
                    <Search
                      size={16}
                      aria-hidden
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
                    />
                    <input
                      type="search"
                      name="q"
                      autoComplete="off"
                      value={search}
                      onChange={(e) => {
                        setFilter("q", e.target.value);
                        setShown(PAGE_SIZE);
                      }}
                      placeholder="Search videos"
                      className={inputClass}
                    />
                  </label>
                </div>
              </div>

              {filtered.length > 0 ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:gap-6 2xl:grid-cols-4">
                  {videos.map((video) => (
                    <VideoCard
                      key={video.videoId}
                      video={video}
                      result={resultOf(video.videoId)}
                      quizKept={progressByVideo.get(video.videoId)}
                      dictationKept={dictationByVideo.get(video.videoId)}
                      onOpen={() => showVideo(video.videoId)}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-dark bg-white px-6 py-10 text-center">
                  <p className="text-[15px] font-semibold text-ink">
                    No videos match
                    {search.trim() ? ` “${search.trim()}”` : ""}
                    {level !== "All" ? ` at ${level}` : ""}.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchParams(
                        (prev) => {
                          const next = new URLSearchParams(prev);
                          next.delete("level");
                          next.delete("q");
                          return next;
                        },
                        { replace: true },
                      );
                      setShown(PAGE_SIZE);
                    }}
                  >
                    Show all videos
                  </Button>
                </div>
              )}

              {filtered.length > videos.length && (
                <div className="flex flex-col items-center gap-2 pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setShown((count) => count + PAGE_SIZE)}
                  >
                    Show more videos
                  </Button>
                  <p className="text-[13px] tabular-nums text-ink-muted">
                    Showing {videos.length} of {filtered.length}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
