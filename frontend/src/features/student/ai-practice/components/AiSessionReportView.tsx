import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Headphones,
  Mic,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Volume2,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { getScenarioPersona } from "../data/scenarios";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiScenarioPreset,
  AiSessionSummary,
  WorkoutMode,
} from "../types";

interface AiSessionReportViewProps {
  summary: AiSessionSummary;
  turns: AiConversationTurn[];
  scenario?: Partial<AiScenarioPreset> | null;
  session?: AiPracticeSession | null;
  speakingText?: string | null;
  isAiSpeaking?: boolean;
  onPracticeMistakes?: (sessionId: number, mode: WorkoutMode) => void;
  onRestartSession: () => void;
  onChangeTopic: () => void;
  onBackToSpeakingHub: () => void;
  onSpeak: (text: string) => void;
  /** Sentences / sounds ready for the spoken "Fix it" drill. */
  fixItCount?: number;
  onStartFixIt?: () => void;
}

export function AiSessionReportView({
  summary,
  turns,
  scenario,
  session,
  speakingText,
  isAiSpeaking = false,
  onPracticeMistakes,
  onRestartSession,
  onChangeTopic,
  onBackToSpeakingHub,
  onSpeak,
  fixItCount = 0,
  onStartFixIt,
}: AiSessionReportViewProps) {
  const persona = getScenarioPersona(scenario);
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Play student recorded audio
  const handlePlayUserAudio = (audioUrl: string) => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }

    if (playingAudioUrl === audioUrl) {
      setPlayingAudioUrl(null);
      return;
    }

    const audio = new Audio(audioUrl);
    activeAudioRef.current = audio;
    setPlayingAudioUrl(audioUrl);

    audio.onended = () => {
      setPlayingAudioUrl(null);
      activeAudioRef.current = null;
    };
    audio.onerror = () => {
      setPlayingAudioUrl(null);
      activeAudioRef.current = null;
    };
    audio.play().catch(() => {
      setPlayingAudioUrl(null);
      activeAudioRef.current = null;
    });
  };

  const handleSpeakWord = (word: string) => onSpeak(word);

  const mistakesCount = summary.newMistakes?.length ?? 0;
  const hasMistakes = mistakesCount > 0;
  const canFixIt = fixItCount > 0 && !!onStartFixIt;
  const visibleMistakes = (summary.newMistakes ?? []).slice(0, 3);
  const spokenTurns = turns.filter((t) => t.role === "assistant" || (t.content && t.content !== "[No speech detected]"));

  const getScoreBadge = (score: number) => {
    if (score >= 80) return { tone: "success" as const, label: "Proficient" };
    if (score >= 60) return { tone: "info" as const, label: "Good Progress" };
    return { tone: "warning" as const, label: "Developing" };
  };

  const scoreBadge = getScoreBadge(summary.overallScore);

  const userTurnsCount = turns.filter((t) => t.role === "user").length;

  if (summary.isAbandoned) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center p-6 text-center bg-canvas">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 shadow-sm space-y-4">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-ink-muted mx-auto">
            <AlertCircle size={28} />
          </div>
          <h2 className="text-lg font-black text-ink">Session Ended Early</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            No spoken turns were recorded during this conversation call. Feel free to restart whenever you are ready!
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={onChangeTopic}
              className="w-full sm:w-auto font-bold"
            >
              Choose Topic
            </Button>
            <Button
              variant="primary"
              onClick={onRestartSession}
              className="w-full sm:w-auto font-bold"
            >
              Start Speaking
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-1 flex-col overflow-y-auto bg-canvas">
      {/* Top sticky navigation header */}
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-line bg-white/95 px-4 sm:px-6 shadow-xs backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBackToSpeakingHub}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer"
          >
            ← Speaking Hub
          </Button>
          <div className="h-4 w-px bg-line max-sm:hidden" />
          <div className="flex items-center gap-2 max-sm:hidden">
            <img
              src={persona.avatarUrl}
              alt={persona.name}
              className="h-6 w-6 rounded-full object-cover border border-brand-200"
            />
            <span className="text-xs font-bold text-ink truncate max-w-[200px]">
              Review with {persona.name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canFixIt ? (
            <Button
              variant="primary"
              size="sm"
              icon={Mic}
              onClick={onStartFixIt}
              className="font-bold shadow-xs cursor-pointer"
            >
              Fix it ({fixItCount})
            </Button>
          ) : (
            hasMistakes &&
            onPracticeMistakes && (
              <Button
                variant="primary"
                size="sm"
                icon={ArrowRight}
                onClick={() => onPracticeMistakes(summary.sessionId, "adaptive_mix")}
                className="font-bold shadow-xs cursor-pointer"
              >
                Practice Mistakes ({mistakesCount})
              </Button>
            )
          )}

          <Button
            variant="secondary"
            size="sm"
            icon={RotateCcw}
            onClick={onRestartSession}
            className="font-bold cursor-pointer"
            title="Call Emma again"
          >
            <span className="max-sm:hidden">Call Again</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={onChangeTopic}
            className="font-bold cursor-pointer"
          >
            <span className="max-sm:hidden">Change Topic</span>
            <span className="sm:hidden">Topics</span>
          </Button>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero Character & Scenario Completion Card */}
        <div className="relative overflow-hidden rounded-2xl border border-brand-200/80 bg-linear-to-r from-brand-900 via-brand-800 to-slate-900 p-6 text-white shadow-md">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-white/30 shadow-lg">
              <img
                src={persona.avatarUrl}
                alt={persona.name}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-emerald-500 text-white shadow-xs">
                <CheckCircle2 size={13} />
              </span>
            </div>

            <div className="space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                  Conversation Completed
                </span>
                <span className="rounded-full bg-brand-500/30 px-2.5 py-0.5 text-[10px] font-bold text-white border border-white/20">
                  {scenario?.cefrLevel || session?.cefrLevel || "A2"}
                </span>
                <span className="text-[11px] text-white/80">
                  {userTurnsCount} turns spoken
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {scenario?.title || session?.scenarioTitle || "Conversation Review"}
              </h1>

              <p className="text-xs text-white/80 font-medium">
                Call with <strong className="text-white">{persona.name}</strong> ({persona.role})
              </p>
            </div>
          </div>
        </div>

        {/* Metric Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Overall Score */}
          <div className="rounded-2xl border border-line bg-white p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <Award size={15} className="text-brand-600" />
                Overall
              </span>
              <Badge tone={scoreBadge.tone}>{scoreBadge.label}</Badge>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-ink">
                {summary.overallScore}
              </span>
              <span className="text-xs text-ink-muted font-bold">/ 100</span>
            </div>
            <div className="mt-3 h-2 w-full rounded-full bg-line/80 overflow-hidden">
              <div
                className="h-full bg-brand-600 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, Math.max(5, summary.overallScore))}%` }}
              />
            </div>
          </div>

          {/* Fluency Score */}
          <div className="rounded-2xl border border-line bg-white p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles size={15} className="text-amber-500" />
                Fluency
              </span>
              <span className="text-xs font-bold text-ink-muted">Natural Flow</span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-ink">
                {summary.fluencyScore}
              </span>
              <span className="text-xs text-ink-muted font-bold">/ 100</span>
            </div>
            <div className="mt-3 h-2 w-full rounded-full bg-line/80 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, Math.max(5, summary.fluencyScore))}%` }}
              />
            </div>
          </div>

          {/* Accuracy Score */}
          <div className="rounded-2xl border border-line bg-white p-5 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp size={15} className="text-emerald-600" />
                Accuracy
              </span>
              <span className="text-xs font-bold text-ink-muted">Grammar &amp; Vocab</span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-ink">
                {summary.accuracyScore}
              </span>
              <span className="text-xs text-ink-muted font-bold">/ 100</span>
            </div>
            <div className="mt-3 h-2 w-full rounded-full bg-line/80 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, Math.max(5, summary.accuracyScore))}%` }}
              />
            </div>
          </div>
        </div>

        {/* AI Coach Observations Card */}
        {summary.encouragingFeedback && (
          <div className="rounded-2xl border border-brand-200 bg-brand-50/70 p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-2 text-xs font-bold text-brand-900 uppercase tracking-wider">
              <Sparkles size={16} className="text-brand-600" />
              AI Coach Observations
            </div>
            <p className="text-sm leading-relaxed text-ink font-medium">
              {summary.encouragingFeedback}
            </p>
          </div>
        )}

        {/* Mission goals of the call */}
        {summary.objectives && summary.objectives.length > 0 && (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-ink flex items-center gap-2">
                <Compass size={16} className="text-brand-600" />
                Call goals
              </h3>
              <span className="text-xs font-semibold text-ink-muted">
                {summary.objectives.filter((goal) => goal.completed).length}/{summary.objectives.length} reached
              </span>
            </div>
            <ul className="space-y-2">
              {summary.objectives.map((goal) => (
                <li key={goal.text} className="flex items-start gap-2 text-sm">
                  {goal.completed ? (
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
                  ) : (
                    <span aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-line" />
                  )}
                  <span className={goal.completed ? "text-ink" : "text-ink-muted"}>
                    {goal.text}
                    {!goal.completed && <span className="sr-only"> (not reached yet)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Measured pronunciation (pronunciation-service GOP) */}
        {summary.pronunciation && (
          <section className="rounded-2xl border border-line bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-ink flex items-center gap-2">
                <Volume2 size={16} className="text-brand-600" />
                Pronunciation
              </h3>
              <span className="text-xs text-ink-muted">
                Measured from your voice · {summary.pronunciation.scoredTurns}{" "}
                {summary.pronunciation.scoredTurns === 1 ? "turn" : "turns"}
              </span>
            </div>

            <div className="flex flex-wrap gap-6">
              {[
                { label: "Clarity", value: summary.pronunciation.averageScore },
                { label: "Smoothness", value: summary.pronunciation.averageFluency },
              ].map(({ label, value }) => (
                <div key={label}>
                  <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">{label}</div>
                  <div className="flex items-baseline gap-1">
                    <span
                      className={cn(
                        "text-2xl font-black",
                        value >= 85 ? "text-emerald-700" : value >= 60 ? "text-amber-700" : "text-rose-700",
                      )}
                    >
                      {value}
                    </span>
                    <span className="text-xs font-bold text-ink-muted">/ 100</span>
                  </div>
                </div>
              ))}
            </div>

            {summary.pronunciation.weakSounds.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-ink-muted">Sounds to practice next:</p>
                <ul className="space-y-2">
                  {summary.pronunciation.weakSounds.map((sound) => (
                    <li
                      key={sound.phone}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-100 bg-rose-50/60 px-3 py-2"
                    >
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono text-sm font-bold text-rose-800 border border-rose-200">
                        /{sound.phone}/
                      </span>
                      <span className="text-xs text-ink-muted">avg {sound.averageScore}/100</span>
                      <span className="flex flex-wrap gap-1.5">
                        {sound.exampleWords.map((word) => (
                          <button
                            key={word}
                            type="button"
                            onClick={() => handleSpeakWord(word)}
                            title={`Hear "${word}"`}
                            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-brand-800 border border-brand-200 hover:bg-brand-50 cursor-pointer"
                          >
                            <Volume2 size={11} />
                            {word}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-emerald-800">
                No sound was weak more than once. Nice and clear!
              </p>
            )}
          </section>
        )}

        {/* Identified Improvement Areas (Grammar / Vocabulary Mistakes) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-ink flex items-center gap-2">
              <span>Identified Improvement Areas</span>
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-bold text-ink-muted">
                {mistakesCount}
              </span>
            </h3>
            {mistakesCount > visibleMistakes.length && (
              <span className="text-xs text-ink-muted">
                +{mistakesCount - visibleMistakes.length} more in your practice quiz
              </span>
            )}
          </div>

          {hasMistakes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {visibleMistakes.map((mistake, idx) => (
                <div
                  key={mistake.id || idx}
                  className="rounded-2xl border border-line bg-white p-4 shadow-2xs hover:border-brand-200 transition space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
                      {mistake.grammarRuleTag || mistake.mistakeType || "Grammar"}
                    </span>
                    <span className="text-[11px] font-semibold text-ink-muted">
                      {mistake.mistakeType || "Grammar"}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="rounded-xl bg-rose-50/80 border border-rose-100 p-2.5 text-xs">
                      <span className="font-bold text-rose-800 block mb-0.5">
                        You said:
                      </span>
                      <span className="text-rose-950 font-medium italic">
                        &ldquo;{mistake.originalExcerpt}&rdquo;
                      </span>
                    </div>

                    <div className="rounded-xl bg-emerald-50/80 border border-emerald-100 p-2.5 text-xs">
                      <span className="font-bold text-emerald-800 block mb-0.5">
                        Better expression:
                      </span>
                      <span className="text-emerald-950 font-medium">
                        &ldquo;{mistake.correctedExcerpt}&rdquo;
                      </span>
                    </div>
                  </div>

                  {mistake.explanation && (
                    <p className="text-xs text-ink-muted leading-relaxed">
                      <strong className="text-ink">Why: </strong>
                      {mistake.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 text-emerald-700 mx-auto mb-2">
                <CheckCircle2 size={20} />
              </div>
              <h4 className="text-sm font-bold text-emerald-900">
                Excellent accuracy!
              </h4>
              <p className="text-xs text-emerald-700 mt-1 max-w-md mx-auto">
                No repeated grammar or vocabulary mistakes were identified in this conversation.
              </p>
            </div>
          )}
        </section>

        {/* Fix it: precise, word-by-word pronunciation happens here (scored against the right sentence) */}
        {canFixIt && (
          <section className="flex flex-col items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-5 text-center sm:flex-row sm:text-left">
            <div className="flex-1">
              <h3 className="text-sm font-black text-ink">Fix it in 2 minutes</h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Say {fixItCount === 1 ? "one sentence" : `${fixItCount} sentences`} the better way and see each sound you
                got right.
              </p>
            </div>
            <Button variant="primary" icon={Mic} onClick={onStartFixIt} className="font-bold shadow-xs cursor-pointer">
              Start Fix it
            </Button>
          </section>
        )}

        {/* Conversation transcript (collapsed: the report stays short) */}
        <details className="group rounded-2xl border border-line bg-white shadow-xs">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 text-sm font-black text-ink">
            <span>Conversation</span>
            <span className="text-xs font-semibold text-ink-muted group-open:hidden">
              Show {spokenTurns.length} lines
            </span>
            <span className="hidden text-xs font-semibold text-ink-muted group-open:inline">Hide</span>
          </summary>
          <ol className="space-y-3 border-t border-line p-4">
            {spokenTurns.map((turn, turnIndex) => {
              const isAi = turn.role === "assistant";
              const isPlayingAudio = !!turn.audioUrl && playingAudioUrl === turn.audioUrl;
              const isSpeakingThis = isAi && isAiSpeaking && speakingText === turn.content;
              return (
                <li key={turn.id || turnIndex} className="flex items-start gap-2 text-sm">
                  <span className={cn("w-14 shrink-0 font-bold", isAi ? "text-brand-800" : "text-ink")}>
                    {isAi ? persona.name : "You"}
                  </span>
                  <span className={cn("flex-1 leading-relaxed", isAi ? "text-ink-muted" : "text-ink")}>{turn.content}</span>
                  {isAi ? (
                    <button
                      type="button"
                      onClick={() => onSpeak(turn.content)}
                      aria-label={`Listen to ${persona.name}`}
                      className={cn(
                        "shrink-0 rounded-md p-1 text-brand-700 transition hover:bg-brand-50 cursor-pointer",
                        isSpeakingThis && "bg-brand-100",
                      )}
                    >
                      <Volume2 size={14} />
                    </button>
                  ) : (
                    turn.audioUrl && (
                      <button
                        type="button"
                        onClick={() => handlePlayUserAudio(turn.audioUrl!)}
                        aria-label="Listen to your voice"
                        className={cn(
                          "shrink-0 rounded-md p-1 text-brand-700 transition hover:bg-brand-50 cursor-pointer",
                          isPlayingAudio && "bg-brand-100 animate-pulse",
                        )}
                      >
                        <Headphones size={14} />
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </details>

        {/* Bottom Call to Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line pt-6 pb-8">
          <Button
            variant="outline"
            icon={Compass}
            onClick={onBackToSpeakingHub}
            className="w-full sm:w-auto font-bold"
          >
            Return to Speaking Hub
          </Button>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <Button
              variant="secondary"
              icon={RotateCcw}
              onClick={onRestartSession}
              className="w-full sm:w-auto font-bold"
            >
              Call Again
            </Button>

            {hasMistakes && onPracticeMistakes && (
              <Button
                variant={canFixIt ? "outline" : "primary"}
                icon={ArrowRight}
                onClick={() => onPracticeMistakes(summary.sessionId, "adaptive_mix")}
                className="w-full sm:w-auto font-bold cursor-pointer"
              >
                {canFixIt ? "Practice quiz" : `Practice Mistakes (${mistakesCount})`}
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
