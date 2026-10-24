import { ArrowLeft, Info, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";

interface AiSpeakingHeaderProps {
  currentScenarioTitle?: string;
  cefrLevel?: string;
  hasActiveSession: boolean;
  isSending?: boolean;
  onBackToHub: () => void;
  onChangeTopic?: () => void;
  onResetSession?: () => void;
  onToggleContext: () => void;
  isContextOpen: boolean;
  infoButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AiSpeakingHeader({
  currentScenarioTitle,
  cefrLevel,
  hasActiveSession,
  isSending = false,
  onBackToHub,
  onChangeTopic,
  onResetSession,
  onToggleContext,
  isContextOpen,
  infoButtonRef,
}: AiSpeakingHeaderProps) {
  return (
    <header className="relative flex h-14 shrink-0 items-center justify-between border-b border-line bg-white px-3 sm:px-5 shadow-sm z-20">
      {/* Left column: Back button */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowLeft}
          onClick={onBackToHub}
          className="font-bold text-ink hover:text-brand-900 cursor-pointer"
        >
          <span className="max-sm:hidden">AI Practice</span>
        </Button>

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

      {/* Right column: CEFR + AI Context Button + New Session Button */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
          className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-white text-ink-muted transition hover:border-brand-600 hover:bg-surface-muted hover:text-brand-900 cursor-pointer"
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
            disabled={isSending}
            title="Start new session"
            className="text-ink-muted hover:text-brand-900 cursor-pointer"
          >
            <span className="max-md:hidden">New Session</span>
          </Button>
        )}
      </div>
    </header>
  );
}
