import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { DEFAULT_SCENARIOS, recommendScenario } from "../data/scenarios";
import type { AiScenarioPreset, StudentAiContextSummary } from "../types";

interface AiTopicLobbyProps {
  scenarios?: AiScenarioPreset[];
  context?: StudentAiContextSummary | null;
  currentScenarioId?: string;
  hasUserTurns?: boolean;
  isLoadingSession?: boolean;
  errorMessage?: string | null;
  onStartSession: (scenario: AiScenarioPreset) => void;
  onCancelChange?: () => void;
}

export function AiTopicLobby({
  scenarios = DEFAULT_SCENARIOS,
  context,
  currentScenarioId,
  hasUserTurns = false,
  isLoadingSession = false,
  errorMessage,
  onStartSession,
  onCancelChange,
}: AiTopicLobbyProps) {
  const titleId = useId();
  const optionRefs = useRef<(HTMLDivElement | null)[]>([]);

  // 1. Calculate recommendations based on context
  const recommendation = recommendScenario(context, scenarios);

  // 2. Default selection: use currentScenarioId if present, otherwise use recommended scenario
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (currentScenarioId && scenarios.some((s) => s.id === currentScenarioId)) {
      return currentScenarioId;
    }
    return recommendation.recommendedScenario.id;
  });

  // Track if user manually changed topic
  const hasUserInteractedRef = useRef(false);

  // Update when recommendation arrives (if user has not manually selected)
  useEffect(() => {
    if (!currentScenarioId && !hasUserInteractedRef.current) {
      setSelectedId(recommendation.recommendedScenario.id);
    }
  }, [recommendation.recommendedScenario.id, currentScenarioId]);

  // Confirmation state when changing topic while turns exist
  const [showConfirm, setShowConfirm] = useState(false);

  const selectedScenario =
    scenarios.find((s) => s.id === selectedId) || scenarios[0];

  const handleSelect = (scenario: AiScenarioPreset) => {
    if (isLoadingSession) return;
    hasUserInteractedRef.current = true;
    setSelectedId(scenario.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (isLoadingSession) return;
    let nextIndex = index;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      nextIndex = (index + 1) % scenarios.length;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      nextIndex = (index - 1 + scenarios.length) % scenarios.length;
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      handleSelect(scenarios[index]);
      return;
    } else {
      return;
    }

    handleSelect(scenarios[nextIndex]);
    optionRefs.current[nextIndex]?.focus();
  };

  const handleCtaClick = () => {
    if (isLoadingSession) return;

    // If changing topic from an ongoing session
    if (currentScenarioId) {
      if (selectedId === currentScenarioId) {
        // Same topic -> close lobby
        onCancelChange?.();
        return;
      }

      if (hasUserTurns) {
        // Has turns -> show confirmation
        setShowConfirm(true);
        return;
      }
    }

    onStartSession(selectedScenario);
  };

  const handleConfirmStart = () => {
    setShowConfirm(false);
    onStartSession(selectedScenario);
  };

  return (
    <div className="flex h-full w-full items-center justify-center p-4 sm:p-6">
      <div
        className="relative w-full max-w-[560px] rounded-xl border border-line bg-white p-5 shadow-sm sm:p-6"
        role="region"
        aria-labelledby={titleId}
      >
        {/* Close button when opened from active session */}
        {onCancelChange && (
          <button
            type="button"
            onClick={onCancelChange}
            disabled={isLoadingSession}
            className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        )}

        {showConfirm ? (
          /* Confirmation step when changing topic mid-session */
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-brand-950">
                Start a new session?
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed">
                Switching to <strong>&ldquo;{selectedScenario.title}&rdquo;</strong> will
                end the current conversation. All suggestions and turns from the previous session will be reset.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-line">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowConfirm(false)}
                disabled={isLoadingSession}
              >
                Stay
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={handleConfirmStart}
                disabled={isLoadingSession}
              >
                Start New Session
              </Button>
            </div>
          </div>
        ) : (
          /* Topic Selection UI */
          <div className="space-y-5">
            <div>
              <h2
                id={titleId}
                className="text-lg sm:text-xl font-bold text-brand-950"
              >
                What would you like to talk about today?
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Choose a topic to practice your speaking reflex with the AI tutor.
              </p>
            </div>

            {/* Error Banner if session creation failed */}
            {errorMessage && (
              <div
                className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
            )}

            {/* Topic list (Radiogroup) */}
            <div
              role="radiogroup"
              aria-labelledby={titleId}
              className="space-y-2.5"
            >
              {scenarios.map((scenario, index) => {
                const isSelected = scenario.id === selectedId;
                const isRecommended =
                  scenario.id === recommendation.recommendedScenario.id;

                return (
                  <div
                    key={scenario.id}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    role="radio"
                    aria-checked={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => handleSelect(scenario)}
                    onKeyDown={(e) => handleKeyDown(e, index)}
                    className={cn(
                      "flex min-h-[64px] sm:min-h-[72px] items-center gap-3.5 rounded-xl border p-3.5 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-1",
                      isSelected
                        ? "border-brand-600 bg-brand-50"
                        : "border-line bg-white hover:border-brand-100 hover:bg-surface-muted/50",
                    )}
                  >
                    {/* Radio circle */}
                    <div
                      className={cn(
                        "grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors",
                        isSelected
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-line-dark bg-white",
                      )}
                    >
                      {isSelected && (
                        <div className="h-2 w-2 rounded-full bg-white" />
                      )}
                    </div>

                    {/* Scenario Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm sm:text-base font-semibold text-brand-950">
                          {scenario.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {scenario.aiRole} • {scenario.targetSkill}
                      </p>
                    </div>

                    {/* Recommended Badge */}
                    {isRecommended && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-brand-100 bg-white px-2 py-0.5 text-[10px] font-bold text-brand-800 shadow-sm">
                        <Sparkles size={11} className="text-brand-700" />
                        Recommended
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Recommendation Reason */}
            <p className="text-xs text-ink-muted min-h-[18px]">
              {recommendation.reason || "Choose a topic you want to practice today."}
            </p>

            {/* CTA Start speaking */}
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleCtaClick}
              disabled={isLoadingSession}
              className="w-full justify-center h-11 text-sm font-bold rounded-lg cursor-pointer"
            >
              {isLoadingSession ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Starting room…</span>
                </>
              ) : (
                "Start Speaking"
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
