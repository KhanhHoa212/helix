import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Play } from "lucide-react";
import { cn } from "@/shared/utils/cn";

/** The few methods of the YouTube IFrame API player this page uses. */
interface YtPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  getVolume?(): number;
  setVolume(volume: number): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration?(): number;
  getPlayerState(): number;
  getPlaybackRate?(): number;
  setPlaybackRate?(rate: number): void;
  destroy(): void;
  /** Undocumented but long-stable: an empty "captions" track turns the subtitles off. */
  setOption?(module: string, option: string, value: unknown): void;
}

/** How one question ended up, or whether it is still ahead. */
export type StepState = "first" | "second" | "miss" | "current" | "todo";

interface YtNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      host?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onError?: () => void;
        /** A module (captions among them) was loaded or unloaded. */
        onApiChange?: () => void;
        onStateChange?: (event: { data: number }) => void;
      };
    },
  ) => YtPlayer;
}

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const PLAYING = 1;

/** How often the player's time is looked at. */
const TICK_MS = 50;
/** Within this much video time of a stop, the pause is scheduled for the exact moment. */
const STOP_LOOKAHEAD_SECONDS = 0.5;
/**
 * Pausing is not quite instant: measured here, pauseVideo() takes effect about 0.01 s after it is called.
 * It is called that much earlier, so the video stops at the end of the sentence and not a word later.
 */
const STOP_LEAD_SECONDS = 0.03;

let apiPromise: Promise<YtNamespace> | null = null;

/** Loads YouTube's player script once for the whole app. */
function loadYoutubeApi(): Promise<YtNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error("YouTube player could not load"));
      };
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

/** Subtitles are always off in listening: they would give the answers away, and the page has its own transcript. */
function hideCaptions(player: YtPlayer | null) {
  try {
    player?.setOption?.("captions", "track", {});
  } catch {
    // The module calls are not part of the documented API; the video still works without them.
  }
}

/**
 * A YouTube player the page can drive: play, pause, jump, play one part and stop at its end, and
 * pause by itself at a given time (<c>stopAt</c>), then tell the page with <c>onStopped</c>.
 *
 * Stops are exact: when the end is near, the pause is scheduled for the moment the video gets there
 * (less the time pausing takes), and if the video still ran a little past it, it is taken back to the end,
 * so what is shown and where it carries on from are the end of the sentence.
 */
export function useYoutubeClip(
  videoId: string,
  options: {
    /** Pause the video by itself when it reaches this time (null: do not). */
    stopAt?: number | null;
    /** Called when the video paused at <c>stopAt</c>. */
    onStopped?: () => void;
  } = {},
) {
  // A callback ref (kept in state) so the player is created once the box is on the page.
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const clipEndRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | undefined>(undefined);
  const stopAtRef = useRef(options.stopAt ?? null);
  const onStoppedRef = useRef(options.onStopped);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The page's own sound setting: YouTube's controls are hidden, so this is the only one the student has. */
  const [muted, setMutedState] = useState(false);
  const mutedRef = useRef(false);
  const [volume, setVolumeState] = useState(100);

  useEffect(() => {
    stopAtRef.current = options.stopAt ?? null;
    onStoppedRef.current = options.onStopped;
  });

  useEffect(() => {
    if (!host) return;
    let cancelled = false;
    let timer: number | undefined;
    // YouTube replaces the element it is given, so give it one React does not manage.
    const mount = document.createElement("div");
    mount.className = "size-full";
    host.appendChild(mount);

    const target = () => clipEndRef.current ?? stopAtRef.current;

    const stopAtTarget = (at: number) => {
      stopTimerRef.current = undefined;
      const player = playerRef.current;
      if (!player || player.getPlayerState() !== PLAYING) return;
      // A replay or a new question may have changed the plan since this was scheduled.
      if (target() !== at) return;
      const wasClip = clipEndRef.current !== null;
      clipEndRef.current = null;
      player.pauseVideo();
      // If the video ran past the end before it paused, take it back to the end.
      window.setTimeout(() => {
        const p = playerRef.current;
        if (p && p.getCurrentTime() > at + 0.05) p.seekTo(at, true);
      }, 120);
      if (!wasClip) onStoppedRef.current?.();
    };

    loadYoutubeApi()
      .then((YT) => {
        if (cancelled) return;
        playerRef.current = new YT.Player(mount, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            cc_load_policy: 0,
            iv_load_policy: 3,
            // The page draws its own controls inside the picture (<VideoControls/>), so the timeline can carry
            // the question markers. YouTube's bar lives inside its iframe and cannot be drawn on.
            controls: 0,
            disablekb: 1,
            fs: 0,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              hideCaptions(playerRef.current);
              // Keep the volume YouTube remembers, unless it is silent: nothing on the page could be heard.
              const remembered = playerRef.current?.getVolume?.() ?? 100;
              if (remembered === 0) playerRef.current?.setVolume(100);
              setVolumeState(remembered || 100);
              setReady(true);
              timer = window.setInterval(() => {
                const player = playerRef.current;
                if (!player || player.getPlayerState() !== PLAYING) return;
                const at = target();
                if (at === null) return;
                const remaining = at - player.getCurrentTime();
                if (remaining <= 0) {
                  window.clearTimeout(stopTimerRef.current);
                  stopAtTarget(at);
                } else if (
                  remaining <= STOP_LOOKAHEAD_SECONDS &&
                  stopTimerRef.current === undefined
                ) {
                  const rate = player.getPlaybackRate?.() || 1;
                  const delay = Math.max(
                    0,
                    (remaining / rate - STOP_LEAD_SECONDS) * 1000,
                  );
                  stopTimerRef.current = window.setTimeout(
                    () => stopAtTarget(at),
                    delay,
                  );
                }
              }, TICK_MS);
            },
            onError: () => !cancelled && setFailed(true),
            // YouTube loads the subtitles again when a video starts, after a jump, or by the viewer's own setting:
            // take them off each time, so they are never on.
            onApiChange: () => hideCaptions(playerRef.current),
            onStateChange: ({ data }) => {
              if (data === PLAYING) hideCaptions(playerRef.current);
            },
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = undefined;
      playerRef.current?.destroy();
      playerRef.current = null;
      host.replaceChildren();
      setReady(false);
    };
  }, [videoId, host]);

  const cancelStop = () => {
    window.clearTimeout(stopTimerRef.current);
    stopTimerRef.current = undefined;
  };

  const pause = () => {
    cancelStop();
    clipEndRef.current = null;
    playerRef.current?.pauseVideo();
  };

  /**
   * Plays with the page's sound setting. YouTube keeps a mute from earlier visits, and may mute a play the browser
   * would not let start with sound; unless the student muted it here, it is unmuted. Every play comes from a press,
   * so unmuting is allowed.
   */
  const playAloud = (player: YtPlayer) => {
    if (!mutedRef.current) player.unMute();
    player.playVideo();
  };

  const setMuted = (value: boolean) => {
    mutedRef.current = value;
    setMutedState(value);
    if (value) playerRef.current?.mute();
    else playerRef.current?.unMute();
  };

  /** 0 to 100. Moving it up from silence also unmutes, like YouTube's own slider. */
  const setVolume = (value: number) => {
    setVolumeState(value);
    playerRef.current?.setVolume(value);
    setMuted(value === 0);
  };

  /** Plays from <paramref name="startSeconds"/> without stopping on its own (except at <c>stopAt</c>). */
  const playFrom = (startSeconds: number) => {
    const player = playerRef.current;
    if (!player) return;
    cancelStop();
    clipEndRef.current = null;
    player.seekTo(startSeconds, true);
    playAloud(player);
  };

  /** Plays one part of the video and stops exactly at its end. */
  const playClip = (startSeconds: number, endSeconds: number) => {
    playFrom(startSeconds);
    clipEndRef.current = endSeconds;
  };

  /** Where the video is now. Zero until the player is ready (its methods do not exist before that). */
  const getTime = useCallback(() => {
    try {
      return playerRef.current?.getCurrentTime?.() ?? 0;
    } catch {
      return 0;
    }
  }, []);

  /** How long the video is. Zero until YouTube has told the player. */
  const getDuration = useCallback(() => {
    try {
      return playerRef.current?.getDuration?.() ?? 0;
    } catch {
      return 0;
    }
  }, []);

  /** Whether the video is playing right now. */
  const isPlaying = useCallback(() => {
    try {
      return playerRef.current?.getPlayerState?.() === PLAYING;
    } catch {
      return false;
    }
  }, []);

  /** Carries on from where the video is, keeping the pause planned for the next question. */
  const resume = () => {
    if (playerRef.current) playAloud(playerRef.current);
  };

  const getRate = useCallback(() => {
    try {
      return playerRef.current?.getPlaybackRate?.() || 1;
    } catch {
      return 1;
    }
  }, []);

  const setRate = (rate: number) => {
    // The pause for a question is timed from the speed, so a stop already planned is planned again.
    cancelStop();
    playerRef.current?.setPlaybackRate?.(rate);
  };

  return {
    setHost,
    ready,
    failed,
    pause,
    resume,
    playFrom,
    playClip,
    setRate,
    getRate,
    muted,
    setMuted,
    volume,
    setVolume,
    getTime,
    getDuration,
    isPlaying,
  };
}

export type YoutubeClip = ReturnType<typeof useYoutubeClip>;

/**
 * The video's clock for parts of the page that follow it (the controls, the live script). It looks at the player a
 * few times a second in this component only, so the rest of the page does not redraw with every tick.
 */
export function useClipClock(
  {
    ready,
    getTime,
    getDuration,
    isPlaying,
    getRate,
  }: Pick<
    YoutubeClip,
    "ready" | "getTime" | "getDuration" | "isPlaying" | "getRate"
  >,
  everyMs = 200,
) {
  const [clock, setClock] = useState({
    time: 0,
    duration: 0,
    playing: false,
    rate: 1,
  });
  useEffect(() => {
    if (!ready) return;
    const read = () => {
      const time = getTime();
      const duration = getDuration();
      const playing = isPlaying();
      const rate = getRate();
      setClock((previous) =>
        Math.abs(previous.time - time) < 0.04 &&
        previous.duration === duration &&
        previous.playing === playing &&
        previous.rate === rate
          ? previous
          : { time, duration, playing, rate },
      );
    };
    read();
    const timer = window.setInterval(read, everyMs);
    return () => window.clearInterval(timer);
  }, [ready, getTime, getDuration, isPlaying, getRate, everyMs]);
  return clock;
}

/**
 * The video, with the page's own controls drawn over its bottom edge (`controls`). A press on the picture itself
 * plays or pauses it (`onToggle`, or what the page names in its place, such as starting); the iframe underneath never
 * gets the click, so YouTube's own buttons, title links and end screens cannot take the student elsewhere. Until the
 * video first plays, its picture (`poster`) covers YouTube's start screen (its title and red button); after that a
 * pause keeps the frame the student just watched.
 */
export function YoutubeClipPlayer({
  player,
  onToggle,
  toggleLabel = "Play or pause the video",
  poster,
  controls,
}: {
  player: YoutubeClip;
  onToggle?: () => void;
  toggleLabel?: string;
  poster?: string;
  controls?: ReactNode;
}) {
  const { setHost, failed } = player;
  const { playing } = useClipClock(player);
  const [played, setPlayed] = useState(false);
  if (playing && !played) setPlayed(true);
  const covered = Boolean(poster) && !played && !failed;
  return (
    <div className="group/player relative aspect-video w-full overflow-hidden rounded-lg bg-black ring-1 ring-black/10">
      <div ref={setHost} className="size-full [&_iframe]:size-full" />
      {covered && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <img
            src={poster}
            alt=""
            className="size-full object-cover"
            draggable={false}
          />
          {onToggle && (
            <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white">
              <Play size={28} fill="currentColor" className="ml-1" />
            </span>
          )}
        </div>
      )}
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={toggleLabel}
          className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70"
        />
      ) : (
        // Nothing to do with a press now: it still never reaches YouTube.
        <div aria-hidden className="absolute inset-0" />
      )}
      {/* The controls place themselves over the bottom edge (see <VideoControls/>), like YouTube's own. */}
      {controls}
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">
          The video could not be loaded. Check your connection and open it
          again.
        </p>
      )}
    </div>
  );
}

const SEGMENT_TONE: Record<StepState, string> = {
  first: "bg-emerald-500",
  second: "bg-amber-500",
  miss: "bg-red-500",
  current: "bg-brand-600",
  todo: "bg-line",
};

const SEGMENT_LABEL: Record<StepState, string> = {
  first: "right on the first try",
  second: "right on the second try",
  miss: "missed",
  current: "current question",
  todo: "not answered yet",
};

/**
 * The bar above a listening exercise: back to the videos, the title, and where the student is. The
 * progress strip along its bottom edge has one segment per question, so progress stays in view
 * without taking any room from the video.
 */
export function ListeningHeader({
  title,
  status,
  backButton,
  steps,
  progress,
}: {
  title: string;
  status: string;
  backButton: ReactNode;
  steps?: StepState[];
  /** Instead of steps, for an exercise too long for one segment each: the share done (0 to 1). */
  progress?: number;
}) {
  return (
    <div className="shrink-0 border-b border-line bg-white">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {backButton}
          <span className="truncate text-sm font-semibold text-ink">
            {title}
          </span>
        </div>
        <span className="shrink-0 text-[13px] font-semibold text-ink">
          {status}
        </span>
      </div>
      {progress !== undefined && (
        <div
          role="progressbar"
          aria-label="Progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="h-1.5 bg-line"
        >
          <div
            className="h-full bg-brand-600 transition-[width]"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
      {steps && steps.length > 0 && (
        <ol aria-label="Progress" className="flex gap-0.5">
          {steps.map((state, i) => (
            <li
              key={i}
              className={cn(
                "h-1.5 flex-1 transition-colors",
                SEGMENT_TONE[state],
              )}
            >
              <span className="sr-only">
                Question {i + 1}: {SEGMENT_LABEL[state]}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
