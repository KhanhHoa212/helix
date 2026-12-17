import { useEffect, useLayoutEffect, useRef } from "react";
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
  /** Who the call is waiting on: the learner's speech being processed, or the AI's reply. */
  pending?: "user" | "ai" | null;
}

export function CallTranscriptDrawer({
  open,
  personaName,
  turns,
  onClose,
  onSpeak,
  pending = null,
}: CallTranscriptDrawerProps) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;

  // Opening the panel jumps straight to the latest message.
  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [open]);

  // While it stays open, follow new messages as the call goes on.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [open, turnCount, pending]);

  if (!open) return null;

  return (
    <aside
      aria-label={t("studentHome:transcript.title", "Conversation History")}
      className="flex h-[clamp(8rem,100%-23rem,45%)] w-full shrink-0 flex-col border-t border-slate-200 bg-white md:h-full md:w-[380px] md:border-l md:border-t-0 lg:w-[420px] animate-in fade-in duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-4">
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
      <div
        ref={listRef}
        className="flex-1 min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5"
      >
        {turns.length === 0 && !pending ? (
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
          <>
            {turns.map((turn, idx) => {
              const isAi = turn.role === "assistant";
              // A spoken line is added before the server has transcribed it.
              if (!isAi && turn.isPending && !turn.content.trim()) {
                return (
                  <PendingBubble
                    key={turn.id || idx}
                    side="user"
                    label={t(
                      "studentHome:call.finishing",
                      "Processing your response…",
                    )}
                  />
                );
              }
              return (
                <div
                  key={turn.id || idx}
                  className={cn(
                    "flex flex-col",
                    isAi ? "items-start" : "items-end",
                  )}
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
            })}
            {pending && (
              <PendingBubble
                side={pending}
                label={
                  pending === "ai"
                    ? t("studentHome:call.thinking", {
                        name: personaName,
                        defaultValue: `${personaName} is thinking…`,
                      })
                    : t(
                        "studentHome:call.finishing",
                        "Processing your response…",
                      )
                }
              />
            )}
          </>
        )}
      </div>
    </aside>
  );
}

function PendingBubble({
  side,
  label,
}: {
  side: "user" | "ai";
  label: string;
}) {
  const isAi = side === "ai";
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("flex flex-col", isAi ? "items-start" : "items-end")}
    >
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xs",
          isAi
            ? "rounded-tl-xs border border-slate-200/80 bg-slate-50/90 text-slate-500"
            : "rounded-tr-xs bg-gradient-to-tr from-sky-600/80 to-indigo-600/80 text-sky-50",
        )}
      >
        <span className="flex items-center gap-1" aria-hidden>
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className={cn(
                "size-1.5 rounded-full animate-bounce",
                isAi ? "bg-sky-500" : "bg-white",
              )}
              style={{ animationDelay: `${delay}ms` }}
            />
          ))}
        </span>
        <span>{label}</span>
      </div>
    </div>
  );
}
