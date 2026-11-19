import { Volume2, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import type { AiConversationTurn } from "../types";

interface CallTranscriptDrawerProps {
  open: boolean;
  personaName: string;
  turns: AiConversationTurn[];
  onClose: () => void;
  onSpeak: (text: string) => void;
}

export function CallTranscriptDrawer({ open, personaName, turns, onClose, onSpeak }: CallTranscriptDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-brand-950/30 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Conversation so far"
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="text-base font-bold text-ink">Conversation so far</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {turns.map((turn, idx) => {
            const isAi = turn.role === "assistant";
            return (
              <div key={turn.id || idx} className={cn("flex", isAi ? "justify-start" : "justify-end")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                    isAi ? "rounded-bl-md bg-surface-muted text-ink" : "rounded-br-md bg-brand-600 text-white",
                  )}
                >
                  <div className={cn("mb-0.5 flex items-center gap-2 text-xs font-semibold", isAi ? "text-ink-muted" : "text-white/80")}>
                    <span>{isAi ? personaName : "You"}</span>
                    {isAi && (
                      <button
                        type="button"
                        onClick={() => onSpeak(turn.content)}
                        aria-label="Listen again"
                        className="text-brand-700 hover:text-brand-900 cursor-pointer"
                      >
                        <Volume2 size={13} />
                      </button>
                    )}
                  </div>
                  <p>{turn.content}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
