import { ArrowLeft, CheckCircle2, Info, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";

interface AiSpeakingHeaderProps {
  currentScenarioTitle?: string;
  cefrLevel?: string;
  voiceName?: string;
  hasActiveSession: boolean;
  hasUserTurns?: boolean;
  isSending?: boolean;
  isCompleting?: boolean;
  onBackToHub: () => void;
  onExitToSpeakingHub?: () => void;
  onChangeTopic?: () => void;
  onResetSession?: () => void;
  onCompleteSession?: () => void;
  onToggleContext: () => void;
  isContextOpen: boolean;
  infoButtonRef?: React.RefObject<HTMLButtonElement | null>;
  /** During a call: replaces every right-side control with this single menu. */
  callMenu?: React.ReactNode;
}

export function AiSpeakingHeader({
  currentScenarioTitle,
  cefrLevel,
  voiceName,
  hasActiveSession,
  hasUserTurns = false,
  isSending = false,
  isCompleting = false,
  onBackToHub,
  onExitToSpeakingHub,
  onChangeTopic,
  onResetSession,
  onCompleteSession,
  onToggleContext,
  isContextOpen,
  infoButtonRef,
  callMenu,
}: AiSpeakingHeaderProps) {
  if (hasActiveSession && callMenu) {
    return (
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 px-3 sm:px-5 [@media(max-height:500px)]:h-14">
        <button
          type="button"
          onClick={onExitToSpeakingHub ?? onBackToHub}
          aria-label="Leave call"
          title="Leave call"
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-line bg-white text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft size={20} />
        </button>
        <span
          className="truncate text-[15px] font-semibold text-brand-800"
          title={currentScenarioTitle}
        >
          {currentScenarioTitle}
          {cefrLevel ? ` · ${cefrLevel}` : ""}
        </span>
        <div className="shrink-0">{callMenu}</div>
      </header>
    );
  }

  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-3 sm:px-5 shadow-sm z-20">
      {/* Left column: Back button */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {hasActiveSession ? (
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onExitToSpeakingHub ?? onBackToHub}
            title="Return to Speaking Hub"
            className="font-bold text-ink hover:text-brand-900 cursor-pointer shrink-0"
          >
            <span>Speaking Hub</span>
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowLeft}
            onClick={onBackToHub}
            className="font-bold text-ink hover:text-brand-900 cursor-pointer"
          >
            <span className="max-sm:hidden">AI Practice</span>
          </Button>
        )}

        {/* Middle column: Topic title + Change topic (when in session) */}
        {hasActiveSession && currentScenarioTitle && (
          <>
            <div className="h-4 w-px bg-line" />
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="truncate text-xs sm:text-sm font-bold text-brand-950 max-w-[130px] sm:max-w-[240px] md:max-w-[320px]"
                title={currentScenarioTitle}
              >
                {currentScenarioTitle}
              </span>

              {onChangeTopic && (
                <button
                  type="button"
                  onClick={onChangeTopic}
                  disabled={isSending}
                  className="rounded-md border border-line bg-surface-muted px-2 py-0.5 text-[11px] font-bold text-brand-700 transition hover:border-brand-600 hover:bg-brand-50 hover:text-brand-900 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <span className="sm:hidden">Change</span>
                  <span className="max-sm:hidden">Change topic</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right column: Voice Persona + CEFR + AI Context Button + New Session Button */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {hasActiveSession && voiceName && (
          <span
            className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[10px] font-bold text-ink-muted border border-line max-md:hidden"
            title={`Speaking Voice: ${voiceName}`}
          >
            Voice:{" "}
            {voiceName.replace(/en-(US|GB|AU)-/, "").replace("Neural", "")} (
            {voiceName.includes("GB")
              ? "UK"
              : voiceName.includes("AU")
                ? "AU"
                : "US"}
            )
          </span>
        )}
        {cefrLevel && (
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-900 border border-brand-100">
            {cefrLevel}
          </span>
        )}

        {/* Button to toggle AI Context popover */}
        <button
          ref={infoButtonRef}
          type="button"
          onClick={onToggleContext}
          aria-expanded={isContextOpen}
          aria-label="View AI Context"
          title="View AI Context"
          className="grid size-10 place-items-center rounded-lg border border-line bg-white text-ink-muted transition hover:border-brand-600 hover:bg-surface-muted hover:text-brand-900 cursor-pointer"
        >
          <Info size={16} />
        </button>

        {/* Button to start new session */}
        {hasActiveSession && onResetSession && (
          <Button
            size="sm"
            variant="ghost"
            icon={RotateCcw}
            onClick={onResetSession}
            disabled={isSending || isCompleting}
            title="Start new session"
            className="text-ink-muted hover:text-brand-900 cursor-pointer"
          >
            <span className="max-md:hidden">New Session</span>
          </Button>
        )}

        {/* Button to End and Review conversation */}
        {hasActiveSession && onCompleteSession && (
          <Button
            size="sm"
            variant={hasUserTurns ? "primary" : "outline"}
            icon={isCompleting ? Loader2 : CheckCircle2}
            onClick={onCompleteSession}
            disabled={isSending || isCompleting}
            title={
              hasUserTurns
                ? "End conversation and review coaching feedback"
                : "End session"
            }
            className={
              hasUserTurns
                ? "bg-brand-600 hover:bg-brand-700 text-white font-bold shadow-xs cursor-pointer"
                : "border-line text-ink-muted hover:text-ink cursor-pointer"
            }
          >
            {isCompleting ? (
              <span>Analyzing...</span>
            ) : hasUserTurns ? (
              <>
                <span className="sm:hidden">End</span>
                <span className="max-sm:hidden">End &amp; Review</span>
              </>
            ) : (
              <span>End</span>
            )}
          </Button>
        )}
      </div>
    </header>
  );
}
