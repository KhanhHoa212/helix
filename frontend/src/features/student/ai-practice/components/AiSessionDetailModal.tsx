import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  MessageSquare,
  Mic,
  Sparkles,
  TrendingUp,
  User,
} from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { aiPracticeApi } from "../api/aiPracticeApi";
import { useAiSpeech } from "../hooks/useAiSpeech";
import { FixItView } from "./FixItView";

interface AiSessionDetailModalProps {
  sessionId: number | null;
  open: boolean;
  onClose: () => void;
  onPracticeMistakes: (sessionId: number) => void;
  onReturnToTopics?: () => void;
}

export function AiSessionDetailModal({
  sessionId,
  open,
  onClose,
  onPracticeMistakes,
  onReturnToTopics,
}: AiSessionDetailModalProps) {
  const [activeTab, setActiveTab] = useState<"summary" | "transcript">(
    "summary",
  );
  const [isFixItOpen, setIsFixItOpen] = useState(false);
  const { speak } = useAiSpeech();

  const {
    data: session,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["ai-practice", "session-detail", sessionId],
    queryFn: () => aiPracticeApi.getSessionDetail(sessionId!),
    enabled: Boolean(sessionId && open),
  });

  // "Fix it" works from an old call too: its items come from the mistakes saved in the student's
  // memory, which keep their ids after the call.
  const { data: fixItItems = [] } = useQuery({
    queryKey: ["ai-practice", "fix-it", sessionId],
    queryFn: () => aiPracticeApi.getFixItItems(sessionId!),
    enabled: Boolean(sessionId && open && session?.summary),
  });

  if (!open || !sessionId) return null;

  const mistakesCount = session?.summary?.newMistakes?.length ?? 0;
  const hasMistakes = mistakesCount > 0;

  const formattedDate = session?.createdAt
    ? new Date(session.createdAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <>
      <Modal
        open={open}
        title={session?.scenarioTitle || "Speaking Session Detail"}
        description={`Conducted on ${formattedDate} • ${session?.aiRole || "AI Tutor"} (${session?.cefrLevel || "A2"})`}
        onClose={onClose}
        size="lg"
        footer={
          <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                variant="ghost"
                onClick={onClose}
                className="w-full sm:w-auto"
              >
                Back to History
              </Button>
              {onReturnToTopics && (
                <Button
                  variant="outline"
                  icon={Compass}
                  onClick={() => {
                    onClose();
                    onReturnToTopics();
                  }}
                  className="w-full sm:w-auto font-bold"
                >
                  Return to Speaking Hub
                </Button>
              )}
            </div>

            {fixItItems.length > 0 && (
              <Button
                variant="outline"
                icon={Mic}
                onClick={() => setIsFixItOpen(true)}
                className="w-full sm:w-auto font-bold"
              >
                Fix it ({fixItItems.length})
              </Button>
            )}

            {hasMistakes && (
              <Button
                variant="primary"
                icon={ArrowRight}
                onClick={() => {
                  onClose();
                  onPracticeMistakes(sessionId);
                }}
                className="w-full sm:w-auto font-bold"
              >
                Practice Mistakes ({mistakesCount})
              </Button>
            )}
          </div>
        }
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
            <Loader2 size={28} className="animate-spin text-brand-600" />
            <p className="text-xs font-semibold text-ink-muted">
              Loading session report and transcript...
            </p>
          </div>
        ) : error || !session ? (
          <div className="flex flex-col items-center justify-center py-12 text-center space-y-2">
            <AlertCircle size={28} className="text-rose-500" />
            <p className="text-sm font-bold text-ink">
              Could not load session details.
            </p>
            <p className="text-xs text-ink-muted">
              The session might have been removed or you may lack access
              permissions.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Top Tabs */}
            <div className="flex items-center gap-2 border-b border-line pb-2">
              <button
                type="button"
                onClick={() => setActiveTab("summary")}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                  activeTab === "summary"
                    ? "bg-brand-50 text-brand-900 border border-brand-200"
                    : "text-ink-muted hover:text-ink hover:bg-surface-muted",
                )}
              >
                <Sparkles
                  size={14}
                  className={activeTab === "summary" ? "text-brand-600" : ""}
                />
                <span>Coaching Summary</span>
                {session.overallScore !== null &&
                  session.overallScore !== undefined && (
                    <span className="rounded-full bg-brand-200 px-1.5 py-0.2 text-[10px] text-brand-950 font-black">
                      {session.overallScore}/100
                    </span>
                  )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("transcript")}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer",
                  activeTab === "transcript"
                    ? "bg-brand-50 text-brand-900 border border-brand-200"
                    : "text-ink-muted hover:text-ink hover:bg-surface-muted",
                )}
              >
                <MessageSquare
                  size={14}
                  className={activeTab === "transcript" ? "text-brand-600" : ""}
                />
                <span>Dialogue Transcript</span>
                <span className="rounded-full bg-surface-muted px-1.5 py-0.2 text-[10px] text-ink-muted">
                  {session.turns.length} turns
                </span>
              </button>
            </div>

            {/* Tab 1: Coaching Summary */}
            {activeTab === "summary" && (
              <div className="space-y-5">
                {session.summary ? (
                  <>
                    {/* Metric Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-line bg-surface-muted/50 p-4">
                        <div className="flex items-center justify-between text-xs font-bold text-ink-muted uppercase">
                          <span className="flex items-center gap-1.5">
                            <Award size={14} className="text-brand-600" />{" "}
                            Overall
                          </span>
                          <Badge
                            tone={
                              session.summary.overallScore >= 80
                                ? "success"
                                : "warning"
                            }
                          >
                            {session.summary.overallScore >= 80
                              ? "Proficient"
                              : "Developing"}
                          </Badge>
                        </div>
                        <div className="mt-2 text-2xl font-black text-ink">
                          {session.summary.overallScore}{" "}
                          <span className="text-xs text-ink-muted font-bold">
                            / 100
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-line bg-surface-muted/50 p-4">
                        <div className="flex items-center justify-between text-xs font-bold text-ink-muted uppercase">
                          <span className="flex items-center gap-1.5">
                            <Sparkles size={14} className="text-amber-500" />{" "}
                            Fluency
                          </span>
                          <span className="text-xs text-ink-muted font-bold">
                            Natural Flow
                          </span>
                        </div>
                        <div className="mt-2 text-2xl font-black text-ink">
                          {session.summary.fluencyScore}{" "}
                          <span className="text-xs text-ink-muted font-bold">
                            / 100
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-line bg-surface-muted/50 p-4">
                        <div className="flex items-center justify-between text-xs font-bold text-ink-muted uppercase">
                          <span className="flex items-center gap-1.5">
                            <TrendingUp
                              size={14}
                              className="text-emerald-600"
                            />{" "}
                            Accuracy
                          </span>
                          <span className="text-xs text-ink-muted font-bold">
                            Grammar
                          </span>
                        </div>
                        <div className="mt-2 text-2xl font-black text-ink">
                          {session.summary.accuracyScore}{" "}
                          <span className="text-xs text-ink-muted font-bold">
                            / 100
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* AI Coach Feedback */}
                    {session.summary.encouragingFeedback && (
                      <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4">
                        <div className="flex items-center gap-2 mb-1 text-xs font-bold text-brand-900 uppercase">
                          <Sparkles size={14} className="text-brand-600" /> AI
                          Coach Observations
                        </div>
                        <p className="text-xs leading-relaxed text-ink font-medium">
                          {session.summary.encouragingFeedback}
                        </p>
                      </div>
                    )}

                    {/* Mistakes Breakdown */}
                    <div>
                      <h4 className="text-xs font-bold text-ink uppercase tracking-wider mb-2.5">
                        Identified Weaknesses ({mistakesCount})
                      </h4>

                      {hasMistakes ? (
                        <div className="space-y-3">
                          {session.summary.newMistakes.map((m, idx) => (
                            <div
                              key={m.id || idx}
                              className="rounded-xl border border-line bg-white p-3.5 space-y-2 shadow-2xs"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="rounded-md bg-amber-50 px-2 py-0.5 font-bold text-amber-800 border border-amber-200">
                                  {m.grammarRuleTag || "Grammar Rule"}
                                </span>
                                <span className="text-ink-muted font-medium">
                                  {m.mistakeType}
                                </span>
                              </div>

                              <div className="space-y-1.5 text-xs">
                                <div className="rounded-lg bg-rose-50/80 p-2 text-rose-950">
                                  <strong className="text-rose-800 block mb-0.5">
                                    Spoken:
                                  </strong>
                                  <span>&ldquo;{m.originalExcerpt}&rdquo;</span>
                                </div>
                                <div className="rounded-lg bg-emerald-50/80 p-2 text-emerald-950">
                                  <strong className="text-emerald-800 block mb-0.5">
                                    Better expression:
                                  </strong>
                                  <span>
                                    &ldquo;{m.correctedExcerpt}&rdquo;
                                  </span>
                                </div>
                              </div>

                              {m.explanation && (
                                <p className="text-[11px] text-ink-muted leading-relaxed">
                                  <strong>Explanation: </strong> {m.explanation}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 p-5 text-center">
                          <CheckCircle2
                            size={20}
                            className="text-emerald-600 mx-auto mb-1"
                          />
                          <p className="text-xs font-bold text-emerald-900">
                            Clean speaking run!
                          </p>
                          <p className="text-[11px] text-emerald-700 mt-0.5">
                            No recurring grammar or vocabulary mistakes were
                            detected in this session.
                          </p>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-line bg-surface-muted/50 p-6 text-center space-y-1.5">
                    <Clock size={20} className="text-ink-muted mx-auto" />
                    <p className="text-xs font-bold text-ink">
                      No summary report recorded for this session.
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      This session might have been closed without completing or
                      had zero spoken responses.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Dialogue Transcript */}
            {activeTab === "transcript" && (
              <div className="max-h-[460px] overflow-y-auto space-y-3.5 pr-1">
                {session.turns.length === 0 ? (
                  <div className="py-8 text-center text-xs text-ink-muted">
                    No dialogue turns were recorded for this session.
                  </div>
                ) : (
                  session.turns.map((turn, index) => {
                    const isAssistant = turn.role === "assistant";
                    return (
                      <div
                        key={turn.id || index}
                        className={cn(
                          "flex gap-2.5",
                          isAssistant
                            ? "items-start"
                            : "items-start flex-row-reverse",
                        )}
                      >
                        {/* Avatar */}
                        <div
                          className={cn(
                            "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                            isAssistant
                              ? "bg-brand-900 text-white"
                              : "bg-emerald-600 text-white",
                          )}
                        >
                          {isAssistant ? <Bot size={14} /> : <User size={14} />}
                        </div>

                        {/* Bubble */}
                        <div
                          className={cn(
                            "max-w-[80%] rounded-2xl p-3 text-xs leading-relaxed space-y-2",
                            isAssistant
                              ? "bg-white border border-line text-ink rounded-tl-xs shadow-2xs"
                              : "bg-emerald-50/80 border border-emerald-200 text-emerald-950 rounded-tr-xs",
                          )}
                        >
                          <p className="break-words font-medium">
                            {turn.content}
                          </p>

                          {/* User Turn Audio Replay */}
                          {!isAssistant && turn.audioUrl && (
                            <div className="pt-1">
                              <audio
                                controls
                                src={turn.audioUrl}
                                className="h-7 w-full max-w-[220px]"
                              />
                            </div>
                          )}

                          {/* User Turn Feedback */}
                          {!isAssistant && turn.feedback && (
                            <div className="rounded-lg bg-white/90 border border-emerald-300/80 p-2 text-[11px] space-y-1">
                              <div className="flex items-center justify-between text-ink font-bold">
                                <span>Pronunciation & Accuracy</span>
                                <span className="text-emerald-700 font-black">
                                  {turn.feedback.score}/100
                                </span>
                              </div>

                              {turn.feedback.correctedSentence && (
                                <p className="text-emerald-900">
                                  <strong>Suggested: </strong> &ldquo;
                                  {turn.feedback.correctedSentence}&rdquo;
                                </p>
                              )}

                              {turn.feedback.grammarNote && (
                                <p className="text-ink-muted">
                                  <strong>Grammar: </strong>{" "}
                                  {turn.feedback.grammarNote}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={isFixItOpen}
        title="Fix it"
        description={session?.scenarioTitle}
        onClose={() => setIsFixItOpen(false)}
        size="lg"
      >
        <div className="relative h-[70vh] overflow-hidden rounded-xl bg-canvas">
          <FixItView
            items={fixItItems}
            onSpeak={(text) => speak(text, { cefrLevel: session?.cefrLevel })}
            onClose={() => setIsFixItOpen(false)}
          />
        </div>
      </Modal>
    </>
  );
}
