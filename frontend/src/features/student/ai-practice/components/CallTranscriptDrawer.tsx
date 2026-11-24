import { MessageSquare, Sparkles, Volume2, X } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import type { AiConversationTurn } from "../types";

interface CallTranscriptDrawerProps {
  open: boolean;
  personaName: string;
  turns: AiConversationTurn[];
  onClose: () => void;
  onSpeak: (text: string) => void;
}

export function CallTranscriptDrawer({
  open,
  personaName,
  turns,
  onClose,
  onSpeak,
}: CallTranscriptDrawerProps) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs transition-opacity"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={t("studentHome:transcript.title", "Conversation History")}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <MessageSquare size={18} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {t("studentHome:transcript.title", "Conversation History")}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {t("studentHome:transcript.turnsExchanged", {
                  count: turns.length,
                  defaultValue: `${turns.length} turns exchanged`,
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("studentHome:transcript.close", "Close")}
            className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Turns list */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {turns.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400 p-6">
              <Sparkles size={28} className="mb-2 text-slate-300" />
              <p className="text-sm font-semibold">
                {t("studentHome:transcript.noTurns", "No turns yet")}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {t(
                  "studentHome:transcript.startSpeakingPrompt",
                  "Start speaking and your conversation will appear here.",
                )}
              </p>
            </div>
          ) : (
            turns.map((turn, idx) => {
              const isAi = turn.role === "assistant";
              return (
                <div
                  key={turn.id || idx}
                  className={cn("flex flex-col", isAi ? "items-start" : "items-end")}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-2xl p-4 text-sm leading-relaxed shadow-2xs transition",
                      isAi
                        ? "rounded-tl-xs border border-slate-200/80 bg-slate-50/90 text-slate-800"
                        : "rounded-tr-xs bg-gradient-to-tr from-sky-600 to-indigo-600 text-white shadow-xs",
                    )}
                  >
                    <div
                      className={cn(
                        "mb-1.5 flex items-center justify-between gap-3 text-xs font-bold",
                        isAi ? "text-slate-500" : "text-sky-100",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            isAi ? "bg-sky-500" : "bg-emerald-300",
                          )}
                        />
                        <span>{isAi ? personaName : "You"}</span>
                      </span>

                      {isAi && (
                        <button
                          type="button"
                          onClick={() => onSpeak(turn.content)}
                          aria-label="Listen to sentence"
                          title="Listen to sentence"
                          className="text-brand-600 hover:text-brand-800 transition cursor-pointer p-0.5 rounded hover:bg-slate-200/60"
                        >
                          <Volume2 size={14} />
                        </button>
                      )}
                    </div>

                    <p className="font-normal">{turn.content}</p>

                    {turn.contentVi && (
                      <p
                        lang="vi"
                        className={cn(
                          "mt-2 pt-1.5 text-xs border-t leading-normal",
                          isAi
                            ? "border-slate-200/70 text-slate-500"
                            : "border-white/20 text-sky-100/90",
                        )}
                      >
                        {turn.contentVi}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
