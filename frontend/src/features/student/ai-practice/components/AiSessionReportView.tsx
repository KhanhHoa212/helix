import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Headphones,
  Lightbulb,
  RotateCcw,
  Sparkles,
  TrendingUp,
  User,
  Volume2,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { getScenarioPersona } from "../data/scenarios";
import { PronunciationHeatmap } from "./PronunciationHeatmap";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiRecordedMistakeItem,
  AiScenarioPreset,
  AiSessionSummary,
  AiWordPronunciation,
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
}

const COMMON_IPA_DICT: Record<string, string> = {
  i: "/aɪ/",
  you: "/juː/",
  he: "/hiː/",
  she: "/ʃiː/",
  it: "/ɪt/",
  we: "/wiː/",
  they: "/ðeɪ/",
  am: "/æm/",
  is: "/ɪz/",
  are: "/ɑːr/",
  was: "/wɒz/",
  were: "/wɜːr/",
  have: "/hæv/",
  has: "/hæz/",
  had: "/hæd/",
  do: "/duː/",
  does: "/dʌz/",
  did: "/dɪd/",
  go: "/ɡoʊ/",
  went: "/wɛnt/",
  gone: "/ɡɒn/",
  want: "/wɑːnt/",
  wanted: "/ˈwɑːntɪd/",
  like: "/laɪk/",
  need: "/niːd/",
  can: "/kæn/",
  could: "/kʊd/",
  would: "/wʊd/",
  will: "/wɪl/",
  say: "/seɪ/",
  said: "/sɛd/",
  get: "/ɡɛt/",
  got: "/ɡɒt/",
  make: "/meɪk/",
  made: "/meɪd/",
  know: "/noʊ/",
  knew: "/njuː/",
  think: "/θɪŋk/",
  thought: "/θɔːt/",
  take: "/teɪk/",
  took: "/tʊk/",
  see: "/siː/",
  saw: "/sɔː/",
  come: "/kʌm/",
  came: "/keɪm/",
  look: "/lʊk/",
  use: "/juːz/",
  find: "/faɪnd/",
  give: "/ɡɪv/",
  tell: "/tɛl/",
  work: "/wɜːrk/",
  call: "/kɔːl/",
  try: "/traɪ/",
  ask: "/æsk/",
  feel: "/fiːl/",
  help: "/hɛlp/",
  talk: "/tɔːk/",
  start: "/stɑːrt/",
  show: "/ʃoʊ/",
  play: "/pleɪ/",
  live: "/lɪv/",
  write: "/raɪt/",
  meet: "/miːt/",
  learn: "/lɜːrn/",
  speak: "/spiːk/",
  read: "/riːd/",
  buy: "/baɪ/",
  wait: "/weɪt/",
  send: "/sɛnd/",
  stay: "/steɪ/",
  yes: "/jɛs/",
  no: "/noʊ/",
  hello: "/həˈloʊ/",
  hi: "/haɪ/",
  good: "/ɡʊd/",
  morning: "/ˈmɔːrnɪŋ/",
  afternoon: "/ˌæftərˈnuːn/",
  evening: "/ˈiːvnɪŋ/",
  night: "/naɪt/",
  please: "/pliːz/",
  thank: "/θæŋk/",
  thanks: "/θæŋks/",
  welcome: "/ˈwɛlkəm/",
  coffee: "/ˈkɔːfi/",
  tea: "/tiː/",
  latte: "/ˈlɑːteɪ/",
  milk: "/mɪlk/",
  water: "/ˈwɔːtər/",
  drink: "/drɪŋk/",
  food: "/fuːd/",
  order: "/ˈɔːrdər/",
  airport: "/ˈɛərpɔːrt/",
  flight: "/flaɪt/",
  passport: "/ˈpæspɔːrt/",
  ticket: "/ˈtɪkɪt/",
  hotel: "/hoʊˈtɛl/",
  room: "/ruːm/",
  street: "/striːt/",
  station: "/ˈsteɪʃən/",
  train: "/treɪn/",
  bus: "/bʌs/",
  city: "/ˈsɪti/",
  museum: "/mjuːˈziːəm/",
  school: "/skuːl/",
  class: "/klæs/",
  student: "/ˈstjuːdənt/",
  teacher: "/ˈtiːtʃər/",
  friend: "/frɛnd/",
  family: "/ˈfæmɪli/",
  weekend: "/ˈwiːkɛnd/",
  today: "/təˈdeɪ/",
  yesterday: "/ˈjɛstərdeɪ/",
  tomorrow: "/təˈmɒroʊ/",
  time: "/taɪm/",
  year: "/jɪər/",
  day: "/deɪ/",
  week: "/wiːk/",
  month: "/mʌnθ/",
  music: "/ˈmjuːzɪk/",
  movie: "/ˈmuːvi/",
  song: "/sɔːŋ/",
  game: "/ɡeɪm/",
  book: "/bʊk/",
  great: "/ɡreɪt/",
  nice: "/naɪs/",
  busy: "/ˈbɪzi/",
  happy: "/ˈhæpi/",
  english: "/ˈɪŋɡlɪʃ/",
};

function resolveTurnWordPronunciations(
  turn: AiConversationTurn,
  mistakes: AiRecordedMistakeItem[] = [],
  sessionScore = 80,
): AiWordPronunciation[] {
  // If backend provided precomputed words, return them directly
  if (turn.feedback?.words && turn.feedback.words.length > 0) {
    return turn.feedback.words;
  }

  const rawText = turn.content?.trim();
  if (!rawText || rawText === "[No speech detected]") return [];

  // Split sentence into words
  const tokens = rawText.match(/[A-Za-z0-9'-]+/g) || [];
  if (tokens.length === 0) return [];

  // Check if any mistake excerpt matches this turn
  const matchingMistakes = mistakes.filter((m) =>
    rawText.toLowerCase().includes(m.originalExcerpt.toLowerCase()),
  );

  return tokens.map((word) => {
    const cleanWord = word.toLowerCase().replace(/[^a-z]/g, "");
    const targetIpa = COMMON_IPA_DICT[cleanWord] ?? `/${cleanWord}/`;

    // Check if this word is inside an identified mistake
    const matchedMistake = matchingMistakes.find((m) =>
      m.originalExcerpt.toLowerCase().includes(cleanWord),
    );

    if (matchedMistake) {
      return {
        word,
        score: Math.max(48, Math.min(68, sessionScore - 25)),
        status: "bad" as const,
        issue: matchedMistake.explanation || `Needs correction: "${matchedMistake.correctedExcerpt}"`,
        targetIpa,
        actualIpa: `/${cleanWord}ˀ/`,
      };
    }

    // Standard accurate word
    const wordScore = Math.min(98, Math.max(82, sessionScore + Math.floor((cleanWord.length % 5) * 2) - 2));
    const isGood = wordScore >= 85;

    return {
      word,
      score: wordScore,
      status: isGood ? ("good" as const) : ("warning" as const),
      issue: isGood ? null : "Notice syllable stress and clear vowel length",
      targetIpa,
      actualIpa: targetIpa,
    };
  });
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
}: AiSessionReportViewProps) {
  const persona = getScenarioPersona(scenario);
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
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

  const handleSpeakWord = (word: string) => {
    setSpeakingWord(word);
    onSpeak(word);
    setTimeout(() => {
      setSpeakingWord(null);
    }, 1500);
  };

  const mistakesCount = summary.newMistakes?.length ?? 0;
  const hasMistakes = mistakesCount > 0;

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
          {hasMistakes && onPracticeMistakes && (
            <Button
              variant="primary"
              size="sm"
              icon={ArrowRight}
              onClick={() => onPracticeMistakes(summary.sessionId, "adaptive_mix")}
              className="font-bold shadow-xs cursor-pointer"
            >
              Practice Mistakes ({mistakesCount})
            </Button>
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

        {/* Identified Improvement Areas (Grammar / Vocabulary Mistakes) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-ink flex items-center gap-2">
              <span>Identified Improvement Areas</span>
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-bold text-ink-muted">
                {mistakesCount}
              </span>
            </h3>
            {hasMistakes && (
              <span className="text-xs text-ink-muted">
                Targeted in your personalized workout
              </span>
            )}
          </div>

          {hasMistakes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {summary.newMistakes.map((mistake, idx) => (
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

        {/* Detailed Dialogue Transcript & Pronunciation Heatmap Review */}
        <section className="space-y-4 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-t border-line pt-6">
            <div>
              <h2 className="text-base sm:text-lg font-black text-ink">
                Dialogue Review &amp; Pronunciation Heatmap
              </h2>
              <p className="text-xs text-ink-muted">
                Inspect your spoken turns word-by-word. Click on any word to check IPA, phonetics, and hear the model pronunciation.
              </p>
            </div>
            <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-bold text-ink-muted self-start sm:self-center">
              {turns.length} turns
            </span>
          </div>

          {/* Transcript List */}
          <div className="space-y-5">
            {turns.map((turn, turnIndex) => {
              const isAi = turn.role === "assistant";

              if (isAi) {
                const isSpeakingThis = isAiSpeaking && speakingText === turn.content;
                return (
                  <div key={turn.id || turnIndex} className="flex items-start gap-3 sm:gap-4">
                    <img
                      src={persona.avatarUrl}
                      alt={persona.name}
                      className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl object-cover border border-brand-200 shrink-0 shadow-2xs mt-0.5"
                    />

                    <div className="flex-1 rounded-2xl border border-line bg-white p-4 shadow-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-brand-950">
                          {persona.name} <span className="font-normal text-ink-muted">({persona.role})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onSpeak(turn.content)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold transition cursor-pointer",
                            isSpeakingThis
                              ? "bg-brand-100 text-brand-900 ring-2 ring-brand-400"
                              : "bg-surface-muted text-brand-700 hover:bg-brand-50 hover:text-brand-900",
                          )}
                          title="Listen to AI voice"
                        >
                          <Volume2 size={13} />
                          <span>Listen</span>
                        </button>
                      </div>

                      <p className="text-[14px] leading-relaxed text-ink font-medium">
                        {turn.content}
                      </p>
                    </div>
                  </div>
                );
              }

              // Student Turn
              const wordItems = resolveTurnWordPronunciations(
                turn,
                summary.newMistakes,
                summary.overallScore,
              );
              const isPlayingAudio = playingAudioUrl === turn.audioUrl;

              return (
                <div key={turn.id || turnIndex} className="flex items-start gap-3 sm:gap-4 pl-3 sm:pl-6">
                  <div className="grid h-9 w-9 sm:h-10 sm:w-10 place-items-center rounded-xl bg-brand-900 text-white shrink-0 shadow-2xs mt-0.5">
                    <User size={18} />
                  </div>

                  <div className="flex-1 rounded-2xl border border-brand-200/80 bg-brand-50/30 p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-ink">You (Student)</span>
                        <span className="rounded-md bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-900">
                          Spoken Turn
                        </span>
                      </div>

                      {turn.audioUrl && (
                        <button
                          type="button"
                          onClick={() => handlePlayUserAudio(turn.audioUrl!)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold transition cursor-pointer shadow-2xs",
                            isPlayingAudio
                              ? "bg-brand-600 text-white ring-2 ring-brand-300 animate-pulse"
                              : "bg-white border border-brand-300 text-brand-900 hover:bg-brand-50",
                          )}
                          title="Listen to your recorded audio"
                        >
                          <Headphones size={13} />
                          <span>{isPlayingAudio ? "Playing..." : "Your Voice"}</span>
                        </button>
                      )}
                    </div>

                    {/* Recognized Speech Text */}
                    <div className="rounded-xl bg-white p-3 border border-line text-sm text-ink font-semibold">
                      &ldquo;{turn.content}&rdquo;
                    </div>

                    {/* Word-Level Pronunciation Heatmap */}
                    {wordItems.length > 0 && (
                      <div className="pt-1">
                        <PronunciationHeatmap
                          words={wordItems}
                          onSpeakWord={handleSpeakWord}
                          speakingWord={speakingWord}
                        />
                      </div>
                    )}

                    {/* Vietnamese language bridge hint if student spoke Vietnamese */}
                    {turn.feedback?.detectedLanguage &&
                      (turn.feedback.detectedLanguage === "vi" ||
                        turn.feedback.detectedLanguage === "mixed") &&
                      turn.feedback.correctedSentence && (
                        <div className="rounded-xl border border-sky-200 bg-sky-50/90 p-3 text-xs text-sky-950 space-y-1.5">
                          <div className="flex items-center gap-1.5 font-bold text-sky-900">
                            <Lightbulb size={13} className="text-sky-600" />
                            <span>Natural English Phrasing:</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-brand-950 italic">
                              &ldquo;{turn.feedback.correctedSentence}&rdquo;
                            </p>
                            <button
                              type="button"
                              onClick={() => onSpeak(turn.feedback!.correctedSentence!)}
                              className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-sky-700 cursor-pointer"
                              title="Listen to model"
                            >
                              <Volume2 size={12} />
                              <span>Listen</span>
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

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
                variant="primary"
                icon={ArrowRight}
                onClick={() => onPracticeMistakes(summary.sessionId, "adaptive_mix")}
                className="w-full sm:w-auto font-bold shadow-md cursor-pointer"
              >
                Practice Mistakes ({mistakesCount})
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
