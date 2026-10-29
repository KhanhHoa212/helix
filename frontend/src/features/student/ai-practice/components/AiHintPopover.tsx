import { useEffect, useId, useRef, useState } from "react";
import { Lightbulb, Volume2, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { AiConversationTurn } from "../types";

interface AiHintPopoverProps {
  lastTurn?: AiConversationTurn | null;
  isDisabled?: boolean;
  isElementary?: boolean;
  onBeforeRecord?: () => void;
  onSpeak?: (text: string) => void;
}

export function AiHintPopover({
  lastTurn,
  isDisabled = false,
  isElementary = false,
  onSpeak,
}: AiHintPopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [readTurnId, setReadTurnId] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // Only retrieve suggestions when the last turn is from assistant
  const suggestions =
    lastTurn?.role === "assistant" && Array.isArray(lastTurn.suggestedReplies)
      ? lastTurn.suggestedReplies.slice(0, 2)
      : [];

  const hasSuggestions = suggestions.length > 0;
  const isPanelVisible = isOpen && !isDisabled;
  const hasUnreadHint =
    hasSuggestions && !isPanelVisible && lastTurn?.id !== readTurnId;

  // Click outside & Esc key listener
  useEffect(() => {
    if (!isPanelVisible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isPanelVisible]);

  const handleToggle = () => {
    if (isDisabled || !hasSuggestions) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next && lastTurn?.id) {
        setReadTurnId(lastTurn.id);
      }
      return next;
    });
  };

  const handleSpeak = (text: string) => {
    if (onSpeak) {
      onSpeak(text);
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = isElementary ? 0.88 : 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const isButtonDisabled = isDisabled || !hasSuggestions;

  return (
    <div className="relative">
      {/* Lightbulb trigger button */}
      <button
        ref={triggerRef}
        type="button"
        disabled={isButtonDisabled}
        onClick={handleToggle}
        aria-expanded={isPanelVisible}
        aria-controls={panelId}
        aria-label="Open suggested replies"
        title={
          !hasSuggestions
            ? "No suggestions available for this turn"
            : isPanelVisible
              ? "Close suggested replies"
              : "View suggested replies"
        }
        className={cn(
          "relative grid h-11 w-11 place-items-center rounded-xl border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent-500",
          isPanelVisible
            ? "border-accent-500 bg-accent-100 text-accent-700"
            : hasSuggestions
              ? "border-line bg-white text-ink-muted hover:border-accent-500/50 hover:bg-surface-muted hover:text-accent-700"
              : "border-line bg-surface-muted/50 text-ink-subtle opacity-50 cursor-not-allowed",
        )}
      >
        <Lightbulb size={20} />
        {/* Dot indicating unread hint */}
        {hasUnreadHint && (
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent-600 animate-pulse ring-2 ring-white" />
        )}
      </button>

      {/* Floating Hint Panel opens above dock */}
      {isPanelVisible && (
        <div
          ref={panelRef}
          id={panelId}
          role="region"
          aria-label="Suggested replies"
          className="absolute bottom-full right-0 mb-3 w-[calc(100vw-32px)] sm:w-[400px] max-w-[420px] max-h-[40vh] overflow-y-auto rounded-xl border border-line bg-white p-4 shadow-sm z-30 transition-opacity duration-150"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-2.5 border-b border-line">
            <div className="flex items-center gap-1.5">
              <Lightbulb size={16} className="text-accent-600" />
              <span className="text-xs font-bold text-brand-950 uppercase tracking-wide">
                Suggested Replies
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
              className="grid h-6 w-6 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink cursor-pointer"
              aria-label="Close suggestions"
            >
              <X size={15} />
            </button>
          </div>

          {/* Suggestions list */}
          <div className="space-y-2 pt-3">
            {suggestions.map((suggestion, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSpeak(suggestion)}
                aria-label={`Listen to suggestion: ${suggestion}`}
                className="group flex w-full items-start justify-between gap-3 rounded-lg border border-line bg-surface-muted/40 p-3 text-left transition-all hover:border-brand-600 hover:bg-brand-50 cursor-pointer"
              >
                <span className="text-xs sm:text-[13px] leading-relaxed text-brand-950 font-medium line-clamp-3">
                  &ldquo;{suggestion}&rdquo;
                </span>
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-white text-brand-700 transition-colors group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white">
                  <Volume2 size={14} />
                </span>
              </button>
            ))}
          </div>

          {/* Help footer */}
          <p className="pt-2.5 text-[11px] text-ink-muted">
            Listen to the sample, then respond in your own words.
          </p>
        </div>
      )}
    </div>
  );
}
