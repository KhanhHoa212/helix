import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { Pause, Play, Volume1, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { formatClock } from "./listeningScript";
import {
  useClipClock,
  type StepState,
  type YoutubeClip,
} from "./YoutubeClipPlayer";

const MARKER_LABEL: Record<StepState, string> = {
  first: "right on the first try",
  second: "right on the second try",
  miss: "missed",
  current: "current question",
  todo: "not answered yet",
};

/** An arrow key moves the video by this much. */
const KEY_STEP_SECONDS = 5;

/** The speeds the speed button goes through. */
const RATES = [0.75, 1, 1.25, 1.5];

interface VideoControlsProps {
  player: YoutubeClip;
  /** How each question ended up, in video order (it is read out for screen readers). */
  steps: StepState[];
  /** Where each question's video pause is: the end of the sentence that answers it. */
  stops: number[];
  /** Used for the markers until YouTube has said how long the video is. */
  fallbackDuration: number;
  /** The furthest a click may jump (the pending question's answer). Null: anywhere. */
  seekLimit: number | null;
  /** False before the video starts: the markers show where it will pause, but nothing can be moved yet. */
  enabled: boolean;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
  /** A marker was pressed: the page replays the part that answers that question, if it has been heard. */
  onMarker: (index: number) => void;
}

/**
 * Controls drawn over the bottom edge of the video, in the manner of YouTube's own: a thin red progress line that
 * thickens when the pointer is on it, a round scrubber, a time bubble, and play, time and speed under it. While
 * the video plays and nothing is pointed at, the buttons go away and only the line stays. Each place where a
 * question pauses the video is a yellow dot on that line, like the dots that mark an ad.
 * The student can never jump past a question that is still waiting for its answer.
 */
export function VideoControls({
  player,
  steps,
  stops,
  fallbackDuration,
  seekLimit,
  enabled,
  onToggle,
  onSeek,
  onMarker,
}: VideoControlsProps) {
  const { time, duration: reported, playing, rate } = useClipClock(player);
  /** Where the pointer is on the line, as video time (for the time bubble). */
  const [hoverTime, setHoverTime] = useState<number | null>(null);

  const duration = Math.max(
    reported,
    fallbackDuration,
    stops.length > 0 ? Math.max(...stops) : 0,
  );
  const limit = seekLimit === null ? duration : Math.min(seekLimit, duration);
  const percent = (seconds: number) =>
    duration > 0 ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0;

  const timeAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || duration <= 0) return null;
    const fraction = Math.min(
      1,
      Math.max(0, (event.clientX - box.left) / box.width),
    );
    return fraction * duration;
  };

  const seekFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    const at = timeAt(event);
    if (at !== null) onSeek(Math.min(at, limit));
  };

  const seekFromKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!enabled || duration <= 0) return;
    const target =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? time + KEY_STEP_SECONDS
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? time - KEY_STEP_SECONDS
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? limit
              : null;
    if (target === null) return;
    event.preventDefault();
    onSeek(Math.min(Math.max(0, target), limit));
  };

  // Silent either way: muted, or the volume all the way down.
  const silent = player.muted || player.volume === 0;
  // Unmuting from the bottom of the slider brings back half volume, so the button always makes a sound.
  const toggleSound = () =>
    silent ? player.setVolume(player.volume || 50) : player.setMuted(true);

  const nextRate = () => {
    const i = RATES.findIndex((r) => Math.abs(r - rate) < 0.01);
    player.setRate(RATES[(i + 1) % RATES.length]);
  };

  // Playing and not pointed at: only the progress line is left. Paused (or before the start): everything shows.
  const revealed = playing
    ? "opacity-0 group-hover/player:opacity-100 group-has-[:focus-visible]/player:opacity-100"
    : "opacity-100";

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 select-none">
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 to-transparent transition-opacity duration-200",
          revealed,
        )}
      />

      <div className="relative px-3">
        {/* The progress line. */}
        <div className="group/line pointer-events-auto relative h-5">
          <div
            role="slider"
            tabIndex={enabled ? 0 : -1}
            aria-label="Video position"
            aria-disabled={!enabled}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(Math.min(time, duration))}
            aria-valuetext={`${formatClock(time)} of ${formatClock(duration)}`}
            onPointerDown={seekFromPointer}
            onPointerMove={(event) => setHoverTime(timeAt(event))}
            onPointerLeave={() => setHoverTime(null)}
            onKeyDown={seekFromKey}
            className={cn(
              "absolute inset-0 outline-none",
              enabled ? "cursor-pointer" : "cursor-default",
            )}
          >
            <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-white/30 transition-[height] duration-100 group-hover/line:h-[5px] group-has-[:focus-visible]/line:h-[5px]">
              <div
                className="h-full rounded-full bg-[#f00]"
                style={{ width: `${percent(time)}%` }}
              />
            </div>
            <div
              aria-hidden="true"
              className={cn(
                "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f00] shadow transition-transform duration-100 group-hover/line:scale-100 group-has-[:focus-visible]/line:scale-100",
                playing ? "scale-0" : "scale-100",
              )}
              style={{ left: `${percent(time)}%` }}
            />
            {hoverTime !== null && enabled && (
              <span
                aria-hidden="true"
                className="absolute -top-6 -translate-x-1/2 rounded bg-black/85 px-1.5 py-0.5 text-[12px] font-semibold tabular-nums leading-none text-white"
                style={{ left: `${percent(hoverTime)}%` }}
              >
                {formatClock(hoverTime)}
              </span>
            )}
          </div>

          {/* The yellow dots: where a question stops the video. */}
          {stops.map((stop, i) => {
            const state = steps[i] ?? "todo";
            // A question still ahead has nothing to replay: its part has not been heard yet.
            const heard =
              state === "first" ||
              state === "second" ||
              state === "miss" ||
              stop <= time + 0.5;
            return (
              <button
                key={i}
                type="button"
                disabled={!enabled || !heard}
                onClick={() => onMarker(i)}
                aria-label={`Question ${i + 1} at ${formatClock(stop)}, ${MARKER_LABEL[state]}`}
                title={`Question ${i + 1} · ${formatClock(stop)}`}
                style={{ left: `${percent(stop)}%` }}
                className="group/dot absolute top-1/2 grid h-5 w-4 -translate-x-1/2 -translate-y-1/2 place-items-center outline-none enabled:cursor-pointer"
              >
                <span className="size-2 rounded-full bg-[#fc0] shadow-[0_0_0_1px_rgba(0,0,0,0.35)] transition-transform group-enabled/dot:group-hover/dot:scale-150 group-focus-visible/dot:scale-150 group-focus-visible/dot:ring-2 group-focus-visible/dot:ring-white" />
              </button>
            );
          })}
        </div>

        {/* Play, sound, time and speed: they go away while the video plays and nothing is pointed at. */}
        <div
          className={cn(
            "pointer-events-auto flex items-center gap-1 overflow-hidden text-[13px] font-medium tabular-nums text-white transition-[max-height,opacity] duration-200",
            playing
              ? "max-h-0 opacity-0 group-hover/player:max-h-11 group-hover/player:opacity-100 group-has-[:focus-visible]/player:max-h-11 group-has-[:focus-visible]/player:opacity-100"
              : "max-h-11 opacity-100",
          )}
        >
          <button
            type="button"
            disabled={!enabled}
            onClick={onToggle}
            aria-label={playing ? "Pause" : "Play"}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-white outline-none transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
          >
            {playing ? (
              <Pause size={22} fill="currentColor" aria-hidden />
            ) : (
              <Play size={22} fill="currentColor" aria-hidden />
            )}
          </button>
          {/* Sound: the slider opens beside the button when it is pointed at or used, like YouTube's. */}
          <div className="group/volume flex shrink-0 items-center">
            <button
              type="button"
              onClick={toggleSound}
              aria-label={silent ? "Unmute" : "Mute"}
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-white outline-none transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white"
            >
              {silent ? (
                <VolumeX size={22} aria-hidden />
              ) : player.volume < 50 ? (
                <Volume1 size={22} aria-hidden />
              ) : (
                <Volume2 size={22} aria-hidden />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={silent ? 0 : player.volume}
              onChange={(e) => player.setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="h-1 w-0 cursor-pointer accent-white opacity-0 transition-[width,opacity] duration-200 focus-visible:w-20 focus-visible:opacity-100 group-hover/volume:w-20 group-hover/volume:opacity-100"
            />
          </div>
          <span className="px-1" aria-hidden="true">
            {formatClock(time)} / {formatClock(duration)}
          </span>
          <button
            type="button"
            disabled={!enabled}
            onClick={nextRate}
            aria-label={`Playback speed ${rate}×. Press to change`}
            className="ml-auto min-h-9 shrink-0 cursor-pointer rounded-md px-2 text-white outline-none transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
          >
            {rate}×
          </button>
        </div>
      </div>
    </div>
  );
}
