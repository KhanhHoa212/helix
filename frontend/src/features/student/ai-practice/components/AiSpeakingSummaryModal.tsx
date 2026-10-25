import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import type { AiSessionSummary, WorkoutMode } from "../types";

interface AiSpeakingSummaryModalProps {
  open: boolean;
  summary: AiSessionSummary | null;
  onClose: () => void;
  onPracticeMistakes: (sessionId: number, mode: WorkoutMode) => void;
  onReturnToSpeakingHub?: () => void;
  onBackToHub: () => void;
}

export function AiSpeakingSummaryModal({
  open,
  summary,
  onClose,
  onPracticeMistakes,
  onReturnToSpeakingHub,
  onBackToHub,
}: AiSpeakingSummaryModalProps) {
  if (!summary) return null;

  const handleReturnToHub = onReturnToSpeakingHub ?? onBackToHub;

  if (summary.isAbandoned) {
    return (
      <Modal
        open={open}
        title="Session Ended"
        description="This session was closed without spoken turns."
        onClose={onClose}
        size="sm"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="primary" onClick={handleReturnToHub} className="w-full sm:w-auto font-bold">
              Return to Speaking Hub
            </Button>
          </div>
        }
      >
        <div className="flex flex-col items-center justify-center py-6 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-ink-muted mb-3">
            <AlertCircle size={24} />
          </div>
          <p className="text-sm text-ink-muted max-w-xs">
            No speaking turns were recorded for this session. Feel free to start
            a new topic whenever you are ready!
          </p>
        </div>
      </Modal>
    );
  }

  const mistakesCount = summary.newMistakes?.length ?? 0;
  const hasMistakes = mistakesCount > 0;

  const getScoreBadge = (score: number) => {
    if (score >= 80) {
      return { tone: "success" as const, label: "Proficient" };
    }
    if (score >= 60) {
      return { tone: "info" as const, label: "Good Progress" };
    }
    return { tone: "warning" as const, label: "Developing" };
  };

  const scoreBadge = getScoreBadge(summary.overallScore);

  return (
    <Modal
      open={open}
      title="Conversation Coaching Summary"
      description="Review your speaking fluency, accuracy, and personalized grammar recommendations."
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3 w-full">
          <Button
            variant="outline"
            icon={Compass}
            onClick={handleReturnToHub}
            className="w-full sm:w-auto font-bold"
          >
            Return to Speaking Hub
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {hasMistakes ? (
              <Button
                variant="primary"
                icon={ArrowRight}
                onClick={() => onPracticeMistakes(summary.sessionId, "adaptive_mix")}
                className="w-full sm:w-auto font-bold"
              >
                Practice Mistakes ({mistakesCount})
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={handleReturnToHub}
                className="w-full sm:w-auto font-bold"
              >
                Choose Next Topic
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-6 py-2">
        {/* Metric Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Overall Score */}
          <div className="rounded-xl border border-line bg-surface-muted/50 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <Award size={14} className="text-brand-600" />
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
            <div className="mt-2 h-1.5 w-full rounded-full bg-line overflow-hidden">
              <div
                className="h-full bg-brand-600 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(5, summary.overallScore))}%` }}
              />
            </div>
          </div>

          {/* Fluency Score */}
          <div className="rounded-xl border border-line bg-surface-muted/50 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles size={14} className="text-amber-500" />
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
            <div className="mt-2 h-1.5 w-full rounded-full bg-line overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(5, summary.fluencyScore))}%` }}
              />
            </div>
          </div>

          {/* Accuracy Score */}
          <div className="rounded-xl border border-line bg-surface-muted/50 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp size={14} className="text-emerald-600" />
                Accuracy
              </span>
              <span className="text-xs font-bold text-ink-muted">Grammar</span>
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-ink">
                {summary.accuracyScore}
              </span>
              <span className="text-xs text-ink-muted font-bold">/ 100</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-line overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(5, summary.accuracyScore))}%` }}
              />
            </div>
          </div>
        </div>

        {/* AI Coach Feedback Box */}
        {summary.encouragingFeedback && (
          <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4">
            <div className="flex items-center gap-2 mb-1.5 text-xs font-bold text-brand-900 uppercase tracking-wider">
              <Sparkles size={15} className="text-brand-600" />
              AI Coach Observations
            </div>
            <p className="text-sm leading-relaxed text-ink font-medium">
              {summary.encouragingFeedback}
            </p>
          </div>
        )}

        {/* Mistakes Breakdown */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <span>Identified Improvement Areas</span>
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-bold text-ink-muted">
                {mistakesCount}
              </span>
            </h3>
            {hasMistakes && (
              <span className="text-xs text-ink-muted">
                Saved to your Weakness Workout
              </span>
            )}
          </div>

          {hasMistakes ? (
            <div className="space-y-3">
              {summary.newMistakes.map((mistake, idx) => (
                <div
                  key={mistake.id || idx}
                  className="rounded-xl border border-line bg-white p-4 shadow-2xs hover:border-brand-200 transition"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
                      {mistake.grammarRuleTag || mistake.mistakeType || "Grammar"}
                    </span>
                    <span className="text-[11px] font-semibold text-ink-muted">
                      {mistake.mistakeType || "Grammar"}
                    </span>
                  </div>

                  {/* Before / After comparison */}
                  <div className="space-y-2 mt-2.5">
                    <div className="rounded-lg bg-rose-50/80 border border-rose-100 p-2.5 text-xs">
                      <span className="font-bold text-rose-800 block mb-0.5">
                        You said:
                      </span>
                      <span className="text-rose-950 font-medium italic">
                        "{mistake.originalExcerpt}"
                      </span>
                    </div>

                    <div className="rounded-lg bg-emerald-50/80 border border-emerald-100 p-2.5 text-xs">
                      <span className="font-bold text-emerald-800 block mb-0.5">
                        Better expression:
                      </span>
                      <span className="text-emerald-950 font-medium">
                        "{mistake.correctedExcerpt}"
                      </span>
                    </div>
                  </div>

                  {mistake.explanation && (
                    <p className="mt-2.5 text-xs text-ink-muted leading-relaxed">
                      <strong className="text-ink">Explanation: </strong>
                      {mistake.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 text-emerald-700 mx-auto mb-2">
                <CheckCircle2 size={20} />
              </div>
              <h4 className="text-sm font-bold text-emerald-900">
                Great accuracy!
              </h4>
              <p className="text-xs text-emerald-700 mt-1 max-w-md mx-auto">
                No repeated grammar or vocabulary mistakes were identified in this conversation.
                Keep up the consistent practice!
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
