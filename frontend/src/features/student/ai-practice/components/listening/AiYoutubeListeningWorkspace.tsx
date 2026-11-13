import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Flame,
  Gauge,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Unlock,
  Volume2,
  Youtube,
} from "lucide-react";
import { Button, Card } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { ComprehensionChallengeView } from "./ComprehensionChallengeView";
import { DictationChallengeView } from "./DictationChallengeView";
import { FactDetectiveChallengeView } from "./FactDetectiveChallengeView";
import { MissingWordsChallengeView } from "./MissingWordsChallengeView";
import { ShadowingChallengeView } from "./ShadowingChallengeView";
import type {
  ComprehensionChallenge,
  DictationChallenge,
  FactDetectiveChallenge,
  MissingWordsChallenge,
  ShadowingChallenge,
  YoutubeListeningLesson,
  YoutubeSegment,
} from "../../types/listening";
import type { StudentAiContextSummary } from "../../types";

interface AiYoutubeListeningWorkspaceProps {
  lesson: YoutubeListeningLesson;
  context: StudentAiContextSummary | null;
  onBackToLobby: () => void;
}

export function AiYoutubeListeningWorkspace({
  lesson,
  context,
  onBackToLobby,
}: AiYoutubeListeningWorkspaceProps) {
  const [activeSegmentIndex, setActiveSegmentIndex] = useState(0);
  const [completedSegmentIndices, setCompletedSegmentIndices] = useState<
    number[]
  >([]);
  const [isCheckpointActive, setIsCheckpointActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.75 | 1.0>(1.0);
  const [isLessonFinished, setIsLessonFinished] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pollIntervalRef = useRef<number | null>(null);

  const currentSegment: YoutubeSegment | undefined =
    lesson.segments[activeSegmentIndex];

  // Post message to YouTube IFrame player API
  const sendPlayerCommand = (func: string, args: unknown[] = []) => {
    if (!iframeRef.current || !iframeRef.current.contentWindow) return;
    iframeRef.current.contentWindow.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*",
    );
  };

  const playSegment = (segment: YoutubeSegment) => {
    sendPlayerCommand("seekTo", [segment.startSeconds, true]);
    sendPlayerCommand("playVideo");
    sendPlayerCommand("setPlaybackRate", [playbackRate]);
    setIsPlaying(true);
    setIsCheckpointActive(false);
  };

  const pauseVideo = () => {
    sendPlayerCommand("pauseVideo");
    setIsPlaying(false);
  };

  const replayCurrentSegment = () => {
    if (!currentSegment) return;
    playSegment(currentSegment);
  };

  const handleChangePlaybackRate = (rate: 0.75 | 1.0) => {
    setPlaybackRate(rate);
    sendPlayerCommand("setPlaybackRate", [rate]);
  };

  // Poll current time via postMessage listening or simulated checkpoint timer
  useEffect(() => {
    if (!currentSegment || isLessonFinished) return;

    // Start video at segment start when switching segments
    const timer = setTimeout(() => {
      playSegment(currentSegment);
    }, 400);

    // Watch for checkpoint: calculate segment duration and auto-pause
    const segmentDurationMs =
      Math.max(1, currentSegment.endSeconds - currentSegment.startSeconds) *
      1000 *
      (1 / playbackRate);

    const checkpointTimer = setTimeout(() => {
      pauseVideo();
      setIsCheckpointActive(true);
    }, segmentDurationMs);

    return () => {
      clearTimeout(timer);
      clearTimeout(checkpointTimer);
    };
  }, [activeSegmentIndex, lesson.id, isLessonFinished, playbackRate]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  const handleChallengeCompleted = () => {
    if (!completedSegmentIndices.includes(activeSegmentIndex)) {
      setCompletedSegmentIndices((prev) => [...prev, activeSegmentIndex]);
    }

    if (activeSegmentIndex < lesson.segments.length - 1) {
      setActiveSegmentIndex((prev) => prev + 1);
      setIsCheckpointActive(false);
    } else {
      // Completed all segments of this lesson!
      setIsLessonFinished(true);
      pauseVideo();
    }
  };

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* Workspace Sub-Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-4 sm:px-6 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onBackToLobby}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer"
          >
            All Videos
          </Button>

          <div className="h-4 w-px bg-line max-sm:hidden" />

          <div className="flex items-center gap-2 min-w-0">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-indigo-50 text-indigo-700 shrink-0">
              <Youtube size={14} />
            </span>
            <span className="truncate text-xs sm:text-sm font-extrabold text-brand-950">
              {lesson.title}
            </span>
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 shrink-0">
              {lesson.cefrLevel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink-muted">
            <Clock size={13} />
            <span>
              Checkpoint {activeSegmentIndex + 1} of {lesson.segments.length}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split-Screen Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden p-4 sm:p-6">
        <div className="mx-auto h-full max-w-7xl grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* =========================================================
              LEFT COLUMN: YOUTUBE PLAYER & SEGMENT CONTROLS (7 COLS)
          ========================================================= */}
          <div className="lg:col-span-7 flex flex-col space-y-4">
            {/* Player Frame Card */}
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-md border border-slate-800">
              <iframe
                ref={iframeRef}
                src={`https://www.youtube-nocookie.com/embed/${lesson.videoId}?enablejsapi=1&autoplay=1&rel=0&controls=1&modestbranding=1`}
                title={lesson.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />

              {/* Pause Overlay Notification when checkpoint triggers */}
              {isCheckpointActive && !isLessonFinished && (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between rounded-xl bg-slate-900/90 px-3.5 py-2 text-white backdrop-blur-md border border-white/10 animate-fade-in">
                  <div className="flex items-center gap-2">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-slate-950">
                      <Pause size={12} />
                    </span>
                    <span className="text-xs font-extrabold">
                      Checkpoint Paused: Solve the challenge to continue!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={replayCurrentSegment}
                    className="flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw size={12} /> Replay
                  </button>
                </div>
              )}
            </div>

            {/* Custom Playback & Speed Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-3.5 shadow-2xs">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={RotateCcw}
                  onClick={replayCurrentSegment}
                  className="text-xs font-bold cursor-pointer"
                >
                  Replay Segment ({formatSeconds(currentSegment?.startSeconds ?? 0)} - {formatSeconds(currentSegment?.endSeconds ?? 0)})
                </Button>

                <div className="h-4 w-px bg-line" />

                {/* Speed Switcher */}
                <div className="flex items-center gap-1">
                  <Gauge size={13} className="text-slate-400 ml-1" />
                  <button
                    type="button"
                    onClick={() => handleChangePlaybackRate(1.0)}
                    className={cn(
                      "rounded-lg px-2 py-1 text-xs font-bold transition-all cursor-pointer",
                      playbackRate === 1.0
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    1.0x (Normal)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangePlaybackRate(0.75)}
                    className={cn(
                      "rounded-lg px-2 py-1 text-xs font-bold transition-all cursor-pointer",
                      playbackRate === 0.75
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    0.75x (Slow)
                  </button>
                </div>
              </div>

              <div className="text-[11px] font-bold text-ink-muted">
                {currentSegment?.title}
              </div>
            </div>

            {/* Segment Timeline Checkpoints */}
            <div className="rounded-2xl border border-line bg-white p-4 shadow-2xs space-y-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Segment Journey ({completedSegmentIndices.length} / {lesson.segments.length} Unlocked)
              </span>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {lesson.segments.map((seg, idx) => {
                  const isDone = completedSegmentIndices.includes(idx);
                  const isCurrent = activeSegmentIndex === idx && !isLessonFinished;
                  const isLocked = !isDone && !isCurrent;

                  return (
                    <button
                      key={seg.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        if (!isLocked) {
                          setActiveSegmentIndex(idx);
                        }
                      }}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all",
                        isCurrent &&
                          "border-indigo-600 bg-indigo-50/80 font-bold text-indigo-950 shadow-2xs",
                        isDone &&
                          !isCurrent &&
                          "border-emerald-200 bg-emerald-50/50 text-slate-800",
                        isLocked &&
                          "border-line bg-surface-muted text-slate-400 opacity-60 cursor-not-allowed",
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-extrabold",
                          isCurrent && "bg-indigo-600 text-white",
                          isDone && !isCurrent && "bg-emerald-600 text-white",
                          isLocked && "bg-slate-200 text-slate-500",
                        )}
                      >
                        {isDone ? (
                          <CheckCircle2 size={14} />
                        ) : isLocked ? (
                          <Lock size={12} />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="block truncate text-xs font-bold">
                          {seg.title}
                        </span>
                        <span className="block text-[10px] text-ink-muted">
                          {formatSeconds(seg.startSeconds)} -{" "}
                          {formatSeconds(seg.endSeconds)} · {seg.challengeType}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* =========================================================
              RIGHT COLUMN: ACTIVE CHALLENGE OR LESSON SUMMARY (5 COLS)
          ========================================================= */}
          <div className="lg:col-span-5 h-full flex flex-col">
            <Card className="flex-1 rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-sm overflow-y-auto">
              {isLessonFinished ? (
                /* Completion Summary Screen */
                <div className="flex flex-col items-center justify-center text-center space-y-4 py-8">
                  <div className="grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-xl shadow-indigo-600/30">
                    <Trophy size={32} />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 flex items-center justify-center gap-1.5">
                      <Sparkles size={14} /> LISTENING QUEST CONQUERED!
                    </span>
                    <h3 className="text-xl font-extrabold text-slate-900">
                      {lesson.title}
                    </h3>
                    <p className="text-xs text-slate-600 max-w-sm mx-auto">
                      You completed all {lesson.segments.length} checkpoints and
                      practiced real native English in context!
                    </p>
                  </div>

                  {/* Badges Earned */}
                  <div className="flex gap-3 pt-2">
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-2 text-center">
                      <span className="block text-lg font-extrabold text-indigo-950">
                        {lesson.segments.length} / {lesson.segments.length}
                      </span>
                      <span className="text-[10px] font-bold text-indigo-700">
                        Checkpoints
                      </span>
                    </div>

                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-2 text-center">
                      <span className="block text-lg font-extrabold text-emerald-950">
                        {lesson.durationFormatted}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700">
                        Active Listening
                      </span>
                    </div>
                  </div>

                  <div className="pt-4 flex flex-col gap-2 w-full max-w-xs">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={onBackToLobby}
                      className="w-full justify-center"
                    >
                      Practice Another Video
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setIsLessonFinished(false);
                        setActiveSegmentIndex(0);
                        setCompletedSegmentIndices([]);
                      }}
                      className="w-full justify-center"
                    >
                      Replay from Beginning
                    </Button>
                  </div>
                </div>
              ) : currentSegment ? (
                /* Dynamic Challenge Renderer */
                <div className="space-y-4">
                  {currentSegment.challengeType === "comprehension" && (
                    <ComprehensionChallengeView
                      challenge={currentSegment.challenge as ComprehensionChallenge}
                      onCompleted={handleChallengeCompleted}
                      onReplaySegment={replayCurrentSegment}
                    />
                  )}

                  {currentSegment.challengeType === "missing-words" && (
                    <MissingWordsChallengeView
                      challenge={currentSegment.challenge as MissingWordsChallenge}
                      onCompleted={handleChallengeCompleted}
                      onReplaySegment={replayCurrentSegment}
                    />
                  )}

                  {currentSegment.challengeType === "dictation" && (
                    <DictationChallengeView
                      challenge={currentSegment.challenge as DictationChallenge}
                      onCompleted={handleChallengeCompleted}
                      onReplaySegment={replayCurrentSegment}
                    />
                  )}

                  {currentSegment.challengeType === "shadowing" && (
                    <ShadowingChallengeView
                      challenge={currentSegment.challenge as ShadowingChallenge}
                      onCompleted={handleChallengeCompleted}
                      onReplaySegment={replayCurrentSegment}
                    />
                  )}

                  {currentSegment.challengeType === "fact-detective" && (
                    <FactDetectiveChallengeView
                      challenge={currentSegment.challenge as FactDetectiveChallenge}
                      onCompleted={handleChallengeCompleted}
                      onReplaySegment={replayCurrentSegment}
                    />
                  )}
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
