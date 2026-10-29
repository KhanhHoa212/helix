import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  Bot,
  ChevronDown,
  ChevronUp,
  Headphones,
  Lightbulb,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  Stethoscope,
  Volume2,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { AiConversationTurn } from "../types";
import { PronunciationHeatmap } from "./PronunciationHeatmap";

interface AiConversationThreadProps {
  turns: AiConversationTurn[];
  isAiResponding: boolean;
  isElementary?: boolean;
  isAiSpeaking?: boolean;
  speakingText?: string | null;
  onSpeak?: (text: string) => void;
  onRecordAgain?: () => void;
  onRetryTurn?: (turn: AiConversationTurn) => void;
}

export function AiConversationThread({
  turns,
  isAiResponding,
  isElementary = false,
  isAiSpeaking = false,
  speakingText = null,
  onSpeak,
  onRecordAgain,
  onRetryTurn,
}: AiConversationThreadProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [showScrollBottomPill, setShowScrollBottomPill] = useState(false);
  const [expandedFeedbackIds, setExpandedFeedbackIds] = useState<
    Record<string, boolean>
  >({});
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Helper to read English using TTS
  const speakEnglish = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = isElementary ? 0.88 : 1.0;
    window.speechSynthesis.speak(utterance);
  };

  // Unified speech helper using designated scenario voice or fallback
  const playSpeech = (text: string) => {
    if (onSpeak) {
      onSpeak(text);
    } else {
      speakEnglish(text);
    }
  };

  // Helper to play back student recorded audio
  const playUserAudio = (audioUrl: string) => {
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

  useEffect(() => {
    return () => {
      activeAudioRef.current?.pause();
      activeAudioRef.current = null;
    };
  }, []);

  const renderUserAudioButton = (turn: AiConversationTurn) => {
    if (!turn.audioUrl) return null;

    return (
      <button
        type="button"
        onClick={() => playUserAudio(turn.audioUrl!)}
        aria-label="Listen to your audio"
        aria-pressed={playingAudioUrl === turn.audioUrl}
        title="Listen to your recording"
        className={cn(
          "grid h-7 w-7 shrink-0 place-items-center rounded-md border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20 cursor-pointer",
          playingAudioUrl === turn.audioUrl && "bg-white/30 ring-2 ring-white/50",
        )}
      >
        <Headphones size={13} />
      </button>
    );
  };

  // Auto-scroll logic: only scroll if within 120px from bottom
  const scrollToBottom = (smooth = true) => {
    bottomRef.current?.scrollIntoView({
      behavior: smooth ? "smooth" : "instant",
      block: "end",
    });
  };

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;

    if (distanceFromBottom < 120) {
      scrollToBottom();
      setShowScrollBottomPill(false);
    } else {
      setShowScrollBottomPill(true);
    }
  }, [turns.length, isAiResponding]);

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 60) {
      setShowScrollBottomPill(false);
    }
  };

  const toggleFeedbackExpand = (turnId: string) => {
    setExpandedFeedbackIds((prev) => ({
      ...prev,
      [turnId]: !prev[turnId],
    }));
  };

  return (
    <div className="relative flex h-full flex-1 min-h-0 flex-col">
      {/* Scrollable thread */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        aria-live="polite"
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-6"
      >
        <div className="mx-auto max-w-[760px] space-y-5">
          {turns.map((turn) => {
            const isAi = turn.role === "assistant";
            const isFeedbackExpanded = !!expandedFeedbackIds[turn.id];

            if (isAi) {
              return (
                <div key={turn.id} className="flex items-start gap-3">
                  {/* AI Avatar 32px */}
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-900 text-white shadow-sm">
                    <Bot size={18} />
                  </div>

                  {/* AI Bubble */}
                  <div className="group relative max-w-[85%] rounded-xl border border-line bg-white p-3.5 sm:p-4 text-ink shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[15px] leading-relaxed text-brand-950 break-words">
                        {turn.content}
                      </p>
                      {(() => {
                        const isThisSpeaking =
                          isAiSpeaking && speakingText === turn.content;
                        return (
                          <button
                            type="button"
                            onClick={() => playSpeech(turn.content)}
                            aria-label="Listen to AI pronunciation"
                            title={
                              isThisSpeaking
                                ? "Playing AI voice"
                                : "Listen to pronunciation"
                            }
                            className={cn(
                              "grid h-7 w-7 shrink-0 place-items-center rounded-md border transition-all cursor-pointer",
                              isThisSpeaking
                                ? "border-brand-500 bg-brand-100 text-brand-900 ring-2 ring-brand-500/30 animate-pulse"
                                : "border-line bg-surface-muted text-brand-800 hover:border-brand-600 hover:bg-brand-50",
                            )}
                          >
                            <Volume2 size={14} />
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            }

            // User Turn
            const isTranscriptEmpty =
              !turn.content ||
              !turn.content.trim() ||
              turn.content === "[No speech detected]";

            return (
              <div
                key={turn.id}
                className="flex flex-col items-end space-y-2 ml-auto max-w-[85%]"
              >
                {/* User Bubble */}
                <div className="w-full rounded-xl bg-brand-800 text-white p-3.5 sm:p-4 shadow-sm">
                  {isTranscriptEmpty && !turn.isPending ? (
                    <div className="flex items-center justify-between gap-3 text-xs text-white/80 italic">
                      <span>[Speech could not be recognized]</span>
                      {onRecordAgain && (
                        <button
                          type="button"
                          onClick={onRecordAgain}
                          className="inline-flex items-center gap-1 rounded bg-white/20 px-2 py-1 text-[11px] font-bold text-white hover:bg-white/30 cursor-pointer not-italic"
                        >
                          <RotateCcw size={12} />
                          <span>Record again</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      {turn.isPending && !turn.content ? (
                        <p className="inline-flex items-center gap-1.5 text-[13px] italic text-white/75">
                          <Loader2 size={12} className="animate-spin" />
                          Recognizing speech...
                        </p>
                      ) : (
                        <p className="text-[15px] leading-relaxed break-words">
                          {turn.content}
                        </p>
                      )}
                      {renderUserAudioButton(turn)}
                    </div>
                  )}
                </div>

                {/* Instant Feedback Card */}
                {turn.feedback && (
                  turn.feedback.score === 0 ? (
                    <div className="w-full rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 shadow-xs flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle size={15} className="shrink-0 text-amber-600" />
                        <span className="leading-snug">
                          {turn.feedback.pronunciationNote ||
                            "No speech was detected. Please check your mic and try speaking again."}
                        </span>
                      </div>
                      {onRecordAgain && (
                        <button
                          type="button"
                          onClick={onRecordAgain}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer shrink-0"
                        >
                          <RotateCcw size={12} />
                          <span>Try again</span>
                        </button>
                      )}
                    </div>
                  ) : turn.feedback.detectedLanguage === "vi" ||
                    turn.feedback.detectedLanguage === "mixed" ? (
                    <div className="w-full rounded-xl border border-sky-200 bg-sky-50/80 p-3 sm:p-3.5 text-xs text-sky-950 space-y-2.5 shadow-sm">
                      {/* Row 1: Header */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-bold text-sky-950">
                          <Lightbulb size={14} className="text-sky-600" />
                          Smart Language Bridge
                        </span>
                        <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-800 border border-sky-200">
                          {turn.feedback.detectedLanguage === "vi"
                            ? "Vietnamese Detected"
                            : "Code-Mixed Speech"}
                        </span>
                      </div>

                      {/* Row 2: Explanation note */}
                      {turn.feedback.grammarNote && (
                        <p className="text-[12px] leading-relaxed text-sky-950/90">
                          {turn.feedback.grammarNote}
                        </p>
                      )}

                      {/* Row 3: Target English phrasing */}
                      {turn.feedback.correctedSentence && (
                        <div className="rounded-lg border border-sky-200 bg-white p-2.5 space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle block">
                            Say this in English:
                          </span>
                          <div className="flex items-start justify-between gap-2">
                            <strong className="text-[13px] leading-snug text-brand-950 font-semibold">
                              &ldquo;{turn.feedback.correctedSentence}&rdquo;
                            </strong>
                            {(() => {
                              const isTargetSpeaking =
                                isAiSpeaking &&
                                speakingText === turn.feedback.correctedSentence;
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    playSpeech(turn.feedback!.correctedSentence!)
                                  }
                                  aria-label="Listen to model English"
                                  title={
                                    isTargetSpeaking
                                      ? "Playing AI voice"
                                      : "Listen to model English"
                                  }
                                  className={cn(
                                    "grid h-6 w-6 shrink-0 place-items-center rounded transition-all cursor-pointer",
                                    isTargetSpeaking
                                      ? "border border-sky-400 bg-sky-100 text-sky-900 ring-2 ring-sky-400/30 animate-pulse"
                                      : "text-brand-700 hover:bg-brand-50",
                                  )}
                                >
                                  <Volume2 size={14} />
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      )}

                      {/* Row 4: Practice action */}
                      {onRetryTurn && !turn.isPending && (
                        <div className="flex items-center justify-end pt-1 border-t border-sky-200/70">
                          <button
                            type="button"
                            onClick={() =>
                              onRetryTurn({
                                ...turn,
                                content:
                                  turn.feedback!.correctedSentence ||
                                  turn.content,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600 bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-sky-700 transition-colors cursor-pointer"
                            title="Practice speaking this sentence in English"
                          >
                            <Mic size={13} />
                            <span>Practice this in English</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="w-full rounded-xl border border-brand-100 bg-brand-50/70 p-3 sm:p-3.5 text-xs text-brand-950 space-y-2.5 shadow-sm">
                    {/* Row 0: Retry comparison banner if this turn was a retry */}
                    {turn.feedback.retryComparisonNote && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 text-xs text-emerald-950 shadow-xs flex items-start gap-2.5">
                        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-emerald-200 text-emerald-900 mt-0.5">
                          <Sparkles size={14} />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <span className="font-bold text-emerald-900 block text-[11px] uppercase tracking-wider">
                            Retry Progress (Comparative Feedback)
                          </span>
                          <p className="text-[12px] leading-relaxed text-emerald-950/90">
                            {turn.feedback.retryComparisonNote}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Row 1: Score */}
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-bold text-brand-900">
                        <Sparkles size={13} className="text-brand-700" />
                        Pronunciation &amp; Performance
                      </span>
                      <span className="rounded-md border border-brand-100 bg-white px-2 py-0.5 text-[11px] font-extrabold text-brand-800">
                        Turn score: {turn.feedback.score}/100
                      </span>
                    </div>

                    {/* Row 2: Pronunciation Heatmap (if word-level analysis is available) */}
                    {turn.feedback.words && turn.feedback.words.length > 0 && (
                      <PronunciationHeatmap
                        words={turn.feedback.words}
                        onSpeakWord={playSpeech}
                        speakingWord={isAiSpeaking ? speakingText : null}
                      />
                    )}

                    {/* Row 3: Vietnamese L1 Negative Transfer Phonetic Clinic */}
                    {turn.feedback.vietnameseMistakeClinic && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 shadow-xs space-y-1.5">
                        <div className="flex items-center gap-2 font-bold text-amber-900">
                          <div className="grid h-5 w-5 place-items-center rounded-md bg-amber-200 text-amber-900">
                            <Stethoscope size={13} />
                          </div>
                          <span>Vietnamese L1 Phonetic Clinic</span>
                          <span className="ml-auto rounded-full bg-amber-200/80 px-2 py-0.5 text-[9px] font-extrabold uppercase text-amber-900 tracking-wider">
                            Therapy Tip
                          </span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-line text-[12px] text-amber-950/90 pl-7">
                          {turn.feedback.vietnameseMistakeClinic}
                        </p>
                      </div>
                    )}

                    {/* Row 4: Natural corrected phrasing */}
                    {turn.feedback.correctedSentence && (
                      <div className="rounded-lg border border-brand-100 bg-white p-2.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-ink-subtle block mb-1">
                          More natural phrasing:
                        </span>
                        <div className="flex items-start justify-between gap-2">
                          <strong className="text-[13px] leading-snug text-brand-950 font-semibold">
                            &ldquo;{turn.feedback.correctedSentence}&rdquo;
                          </strong>
                          {(() => {
                            const isPhrasingSpeaking =
                              isAiSpeaking &&
                              speakingText === turn.feedback.correctedSentence;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  playSpeech(turn.feedback!.correctedSentence!)
                                }
                                aria-label="Listen to natural phrasing"
                                title={
                                  isPhrasingSpeaking
                                    ? "Playing AI voice"
                                    : "Listen to natural phrasing"
                                }
                                className={cn(
                                  "grid h-6 w-6 shrink-0 place-items-center rounded transition-all cursor-pointer",
                                  isPhrasingSpeaking
                                    ? "border border-brand-500 bg-brand-100 text-brand-900 ring-2 ring-brand-500/30 animate-pulse"
                                    : "text-brand-700 hover:bg-brand-50",
                                )}
                              >
                                <Volume2 size={14} />
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Row 5: Collapsible details + Try Again button */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-brand-100/80">
                      {turn.feedback.grammarNote || turn.feedback.pronunciationNote ? (
                        <button
                          type="button"
                          onClick={() => toggleFeedbackExpand(turn.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-900 cursor-pointer"
                        >
                          <span>Grammar &amp; Intonation details</span>
                          {isFeedbackExpanded ? (
                            <ChevronUp size={13} />
                          ) : (
                            <ChevronDown size={13} />
                          )}
                        </button>
                      ) : (
                        <span />
                      )}

                      {onRetryTurn && !turn.isPending && (
                        <button
                          type="button"
                          onClick={() => onRetryTurn(turn)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-brand-300 bg-white px-2.5 py-1 text-xs font-bold text-brand-900 shadow-xs hover:border-brand-500 hover:bg-brand-100/60 transition-colors cursor-pointer"
                          title="Practice speaking this sentence again"
                        >
                          <RotateCcw size={12} className="text-brand-700" />
                          <span>Practice this turn again</span>
                        </button>
                      )}
                    </div>

                    {isFeedbackExpanded && (
                      <div className="space-y-1.5 border-t border-brand-100 pt-2 text-[12px] leading-relaxed text-ink">
                        {turn.feedback.grammarNote && (
                          <p>
                            <strong className="text-brand-900">
                              Grammar:
                            </strong>{" "}
                            {turn.feedback.grammarNote}
                          </p>
                        )}
                        {turn.feedback.pronunciationNote && (
                          <p>
                            <strong className="text-brand-900">
                              Pronunciation &amp; Intonation:
                            </strong>{" "}
                            {turn.feedback.pronunciationNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
            );
          })}

          {/* AI Responding Indicator */}
          {isAiResponding && (
            <div className="flex items-center gap-2.5 text-xs text-ink-muted py-1">
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-brand-900 text-white">
                <Bot size={14} />
              </div>
              <div className="flex items-center gap-1.5 font-medium">
                <span>AI is replying</span>
                <span className="flex gap-0.5">
                  <span className="h-1 w-1 rounded-full bg-brand-600 animate-bounce" />
                  <span className="h-1 w-1 rounded-full bg-brand-600 animate-bounce delay-100" />
                  <span className="h-1 w-1 rounded-full bg-brand-600 animate-bounce delay-200" />
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} className="h-px" />
        </div>
      </div>

      {/* Scroll to bottom button */}
      {showScrollBottomPill && (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          className="absolute bottom-4 right-6 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-brand-900 shadow-md transition hover:bg-surface-muted cursor-pointer z-10"
        >
          <span>New message</span>
          <ArrowDown size={13} />
        </button>
      )}
    </div>
  );
}
