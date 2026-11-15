import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Gauge, Trophy } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../../api/aiPracticeApi";
import { isCustomLesson } from "../../data/listeningLessons";
import type { ShadowingAttemptResult } from "../../types";
import type { ShadowingLesson } from "../../types/listening";
import { ShadowingSentenceView } from "./ShadowingSentenceView";

interface AiYoutubeListeningWorkspaceProps {
  lesson: ShadowingLesson;
  onBackToLobby: () => void;
}

type Best = { score: number; passed: boolean };

export function AiYoutubeListeningWorkspace({
  lesson,
  onBackToLobby,
}: AiYoutubeListeningWorkspaceProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<0.75 | 1>(1);
  // Results of this visit; saved results come from the server.
  const [scored, setScored] = useState<Record<string, Best>>({});

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const clipTimerRef = useRef<number | null>(null);

  const saved = !isCustomLesson(lesson);
  const { data: progress } = useQuery({
    queryKey: ["ai-practice", "shadowing-progress"],
    queryFn: aiPracticeApi.getShadowingProgress,
    enabled: saved,
  });

  const bestOf = (sentenceId: string): Best | undefined => {
    const server = progress?.find(
      (p) => p.lessonId === lesson.id && p.segmentId === sentenceId,
    );
    const local = scored[sentenceId];
    if (!server) return local;
    if (!local) return { score: server.bestScore, passed: server.passed };
    return {
      score: Math.max(local.score, server.bestScore),
      passed: local.passed || server.passed,
    };
  };

  const sentence = lesson.sentences[activeIndex];
  const passedCount = lesson.sentences.filter((s) => bestOf(s.id)?.passed).length;

  const sendPlayerCommand = (func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*",
    );
  };

  const clearClipTimer = () => {
    if (clipTimerRef.current) window.clearTimeout(clipTimerRef.current);
    clipTimerRef.current = null;
  };

  const pauseVideo = () => {
    clearClipTimer();
    sendPlayerCommand("pauseVideo");
  };

  const playSentence = () => {
    if (!sentence) return;
    clearClipTimer();
    sendPlayerCommand("seekTo", [sentence.startSeconds, true]);
    sendPlayerCommand("setPlaybackRate", [playbackRate]);
    sendPlayerCommand("playVideo");
    // A little extra at the end so the last word is not cut off.
    clipTimerRef.current = window.setTimeout(
      pauseVideo,
      ((sentence.endSeconds - sentence.startSeconds) / playbackRate + 0.4) * 1000,
    );
  };

  useEffect(() => clearClipTimer, []);

  const handleScored = (result: ShadowingAttemptResult) => {
    if (!sentence) return;
    setScored((prev) => {
      const old = prev[sentence.id];
      const score = result.scores.overallScore;
      return {
        ...prev,
        [sentence.id]: {
          score: Math.max(score, old?.score ?? 0),
          passed: result.passed || !!old?.passed,
        },
      };
    });
  };

  const goTo = (index: number) => {
    pauseVideo();
    setActiveIndex(index);
    setFinished(false);
  };

  const handleNext = () => {
    if (activeIndex < lesson.sentences.length - 1) goTo(activeIndex + 1);
    else {
      pauseVideo();
      setFinished(true);
    }
  };

  const handleRate = (rate: 0.75 | 1) => {
    setPlaybackRate(rate);
    sendPlayerCommand("setPlaybackRate", [rate]);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onBackToLobby}
            className="shrink-0 cursor-pointer font-semibold text-ink"
          >
            All videos
          </Button>
          <span className="truncate text-sm font-semibold text-ink">
            {lesson.title}
          </span>
        </div>
        <span className="shrink-0 text-[13px] font-semibold text-ink-muted">
          {passedCount} of {lesson.sentences.length} done
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="space-y-4">
            <div className="aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black">
              <iframe
                ref={iframeRef}
                src={`https://www.youtube-nocookie.com/embed/${lesson.videoId}?enablejsapi=1&rel=0&modestbranding=1&start=${lesson.sentences[0]?.startSeconds ?? 0}`}
                title={lesson.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="size-full border-0"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3">
              <Gauge size={16} className="ml-1 text-ink-muted" aria-hidden />
              <span className="mr-1 text-[13px] font-semibold text-ink-muted">
                Speed
              </span>
              {([1, 0.75] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={playbackRate === rate}
                  onClick={() => handleRate(rate)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                    playbackRate === rate
                      ? "bg-brand-600 text-white"
                      : "bg-surface-muted text-ink hover:bg-brand-50",
                  )}
                >
                  {rate === 1 ? "Normal" : "Slow (0.75x)"}
                </button>
              ))}
            </div>

            {lesson.sentences.length > 1 && (
              <ol className="space-y-2" aria-label="Sentences">
                {lesson.sentences.map((s, index) => {
                  const best = bestOf(s.id);
                  const active = index === activeIndex && !finished;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => goTo(index)}
                        aria-current={active ? "step" : undefined}
                        className={cn(
                          "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left transition-colors",
                          active
                            ? "border-brand-600 bg-brand-50"
                            : "border-line hover:border-brand-300",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold",
                            best?.passed
                              ? "bg-brand-600 text-white"
                              : "bg-surface-muted text-ink-muted",
                          )}
                        >
                          {best?.passed ? (
                            <Check size={14} aria-label="Done" />
                          ) : (
                            index + 1
                          )}
                        </span>
                        <span className="min-w-0 flex-1 text-[15px] text-ink">
                          {s.text}
                        </span>
                        {best && (
                          <span className="shrink-0 text-[13px] font-semibold text-ink-muted">
                            Best {best.score}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <div>
            {finished ? (
              <div className="space-y-4 rounded-2xl border border-line bg-white p-6 text-center">
                <div className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-700">
                  <Trophy size={26} aria-hidden />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold text-ink">
                    {passedCount === lesson.sentences.length
                      ? "All sentences done"
                      : "Good practice"}
                  </h3>
                  <p className="text-sm text-ink-muted">
                    {passedCount} of {lesson.sentences.length} sentences were
                    clear. You can go back to any sentence and try again.
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <Button onClick={() => goTo(0)} className="justify-center">
                    Practise again
                  </Button>
                  <Button
                    variant="outline"
                    onClick={onBackToLobby}
                    className="justify-center"
                  >
                    Choose another video
                  </Button>
                </div>
              </div>
            ) : (
              sentence && (
                <ShadowingSentenceView
                  key={sentence.id}
                  sentence={sentence}
                  lessonId={saved ? lesson.id : undefined}
                  isLast={activeIndex === lesson.sentences.length - 1}
                  onNext={handleNext}
                  onScored={handleScored}
                  onPlaySentence={playSentence}
                  onPauseVideo={pauseVideo}
                />
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
