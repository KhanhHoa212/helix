import { useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  User,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import type {
  AiConversationTurn,
  AiScenarioPreset,
  StudentAiContextSummary,
} from "../types";

interface AiRoleplayWorkspaceProps {
  context: StudentAiContextSummary;
  scenario: AiScenarioPreset;
  turns: AiConversationTurn[];
  isSending: boolean;
  onSendTurn: (payload: { text?: string; audioBlob?: Blob }) => void;
  onResetSession: () => void;
}

export function AiRoleplayWorkspace({
  context,
  scenario,
  turns,
  isSending,
  onSendTurn,
  onResetSession,
}: AiRoleplayWorkspaceProps) {
  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showHints, setShowHints] = useState(true);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const lastTurn = turns[turns.length - 1];
  const activeSuggestions =
    lastTurn?.role === "assistant" && lastTurn.suggestedReplies?.length
      ? lastTurn.suggestedReplies
      : scenario.suggestedStarters;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isSending]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const speakText = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    // Điều chỉnh tốc độ đọc chậm hơn nếu học sinh ở mức A1/A2
    utterance.rate =
      context.effectiveCefrLevel === "A1" || context.effectiveCefrLevel === "A2"
        ? 0.88
        : 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        if (audioBlob.size > 0) {
          onSendTurn({ audioBlob });
        }
      };
      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      recorder.start();
      setIsRecording(true);
    } catch {
      // Nếu thiết bị không có micro, học sinh vẫn dùng ô nhập văn bản bình thường
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isSending) return;
    onSendTurn({ text: inputText.trim() });
    setInputText("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      {/* Top Scenario Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-5 py-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-extrabold text-emerald-800">
            <i className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            AI COACH ONLINE
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-ink">{scenario.title}</h3>
            <p className="text-[11px] text-ink-muted">
              Speaking with <strong>{scenario.aiRole}</strong> • Adapted to{" "}
              <strong>{context.effectiveCefrLevel}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={HelpCircle}
            onClick={() => setShowHints((v) => !v)}
          >
            {showHints ? "Hide hints" : "Show hints"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={RotateCcw}
            onClick={onResetSession}
            disabled={isSending}
          >
            New conversation
          </Button>
        </div>
      </div>

      {/* Conversation Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-5">
        {turns.map((turn) => {
          const isAi = turn.role === "assistant";
          return (
            <div
              key={turn.id}
              className={cn(
                "flex items-start gap-3 max-w-3xl",
                !isAi && "ml-auto flex-row-reverse",
              )}
            >
              {/* Avatar */}
              <div
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-xs font-extrabold shadow-2xs",
                  isAi
                    ? "border-brand-200 bg-brand-900 text-white"
                    : "border-accent-500/30 bg-accent-100 text-accent-700",
                )}
              >
                {isAi ? <Bot size={18} /> : <User size={18} />}
              </div>

              {/* Message & Coaching Card */}
              <div className="space-y-2 min-w-0 flex-1">
                <div
                  className={cn(
                    "rounded-2xl border p-4 shadow-2xs",
                    isAi
                      ? "border-line bg-white text-ink"
                      : "border-brand-700 bg-brand-800 text-white",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm leading-relaxed break-words">
                      {turn.content}
                    </p>
                    <button
                      type="button"
                      onClick={() => speakText(turn.content)}
                      title="Listen to pronunciation"
                      className={cn(
                        "grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-colors cursor-pointer",
                        isAi
                          ? "border-line bg-surface-muted text-brand-700 hover:bg-brand-50"
                          : "border-white/20 bg-white/10 text-white hover:bg-white/20",
                      )}
                    >
                      <Volume2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Instant AI Turn Feedback (For Student's Turn) */}
                {!isAi && turn.feedback && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
                        <Sparkles size={13} className="text-emerald-600" />
                        Instant Coaching Feedback
                      </span>
                      <span className="rounded-full bg-white border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                        Clarity: {turn.feedback.score}%
                      </span>
                    </div>

                    {turn.feedback.correctedSentence && (
                      <div className="rounded-lg bg-white/90 border border-emerald-200/70 p-2 text-ink">
                        <span className="text-[10px] font-bold uppercase text-ink-subtle block">
                          Natural way to say it:
                        </span>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <strong className="text-emerald-900">
                            &ldquo;{turn.feedback.correctedSentence}&rdquo;
                          </strong>
                          <button
                            type="button"
                            onClick={() =>
                              speakText(turn.feedback!.correctedSentence!)
                            }
                            className="text-brand-700 hover:text-brand-900 cursor-pointer"
                            title="Listen to corrected sentence"
                          >
                            <Volume2 size={14} />
                          </button>
                        </div>
                      </div>
                    )}

                    {turn.feedback.grammarNote && (
                      <p className="text-emerald-950 leading-relaxed">
                        <strong>Grammar tip:</strong> {turn.feedback.grammarNote}
                      </p>
                    )}
                    {turn.feedback.pronunciationNote && (
                      <p className="text-emerald-950 leading-relaxed">
                        <strong>Pronunciation:</strong>{" "}
                        {turn.feedback.pronunciationNote}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-center gap-3 text-xs font-semibold text-ink-muted">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-brand-900 text-white">
              <Loader2 size={15} className="animate-spin" />
            </div>
            <span>AI Companion is listening and preparing feedback...</span>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Suggested Replies ("Phao cứu sinh" cho học sinh A1-B1) */}
      {showHints && activeSuggestions.length > 0 && (
        <div className="border-t border-line bg-brand-50/60 px-5 py-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand-800 flex items-center gap-1">
              <CheckCircle2 size={12} /> Try saying or clicking a response:
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeSuggestions.map((suggestion, idx) => (
              <div
                key={idx}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-white px-3 py-1.5 text-xs text-ink shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => speakText(suggestion)}
                  className="text-brand-600 hover:text-brand-800 cursor-pointer"
                  title="Listen sample"
                >
                  <Volume2 size={13} />
                </button>
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => onSendTurn({ text: suggestion })}
                  className="text-left font-medium hover:text-brand-800 cursor-pointer"
                >
                  &ldquo;{suggestion}&rdquo;
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Voice & Text Composer Bar */}
      <form
        onSubmit={handleSubmitText}
        className="flex items-center gap-3 border-t border-line bg-white px-4 py-3 sm:px-6"
      >
        {isRecording ? (
          <div className="flex flex-1 items-center justify-between rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-600 animate-ping" />
              Recording your voice... ({recordingSeconds}s)
            </span>
            <Button
              type="button"
              size="sm"
              variant="danger"
              icon={Square}
              onClick={stopRecording}
            >
              Stop & Send
            </Button>
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={isSending}
              onClick={startRecording}
              title="Speak out loud"
              className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-accent-600 px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-accent-700 disabled:opacity-50 cursor-pointer"
            >
              <Mic size={16} />
              <span className="max-sm:hidden">Speak</span>
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isSending}
              placeholder="Or type your English response here..."
              className="h-11 flex-1 rounded-xl border border-line bg-surface-muted px-4 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:bg-white focus:outline-none"
            />

            <Button
              type="submit"
              variant="primary"
              icon={Send}
              disabled={!inputText.trim() || isSending}
            >
              Send
            </Button>
          </>
        )}
      </form>
    </div>
  );
}