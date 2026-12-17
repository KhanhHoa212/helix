import { ArrowLeft, Info, Mic, Repeat, RotateCcw } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";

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
  hasUserTurns: _hasUserTurns = false,
  isSending = false,
  isCompleting = false,
  onBackToHub,
  onExitToSpeakingHub,
  onChangeTopic,
  onResetSession,
  onCompleteSession: _onCompleteSession,
  onToggleContext,
  isContextOpen,
  infoButtonRef,
  callMenu: _callMenu,
}: AiSpeakingHeaderProps) {
  const { t } = useTranslation();

  if (hasActiveSession) {
    return (
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-1 sm:gap-3 border-b border-[var(--blue-100)] bg-white/95 px-3 sm:px-6 shadow-2xs backdrop-blur-md [@media(max-height:500px)]:h-14">
        {/* Left: Leave button */}
        <button
          type="button"
          onClick={onExitToSpeakingHub ?? onBackToHub}
          aria-label={t("studentHome:roleplay.leaveCall")}
          title={t("studentHome:roleplay.leaveCall")}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink-muted shadow-2xs transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
        >
          <ArrowLeft size={16} aria-hidden />
          <span className="hidden sm:inline">{t("studentHome:roleplay.leaveCall")}</span>
        </button>

        {/* Center: Title + CEFR Level (Centered on screen) */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-2">
          <span
            className="truncate text-sm sm:text-base font-bold text-ink"
            title={currentScenarioTitle}
          >
            {currentScenarioTitle}
          </span>
          {cefrLevel && (
            <span className="hidden xs:inline rounded-full bg-brand-50 border border-brand-200 px-2.5 py-0.5 text-xs font-bold text-brand-800 shrink-0">
              {cefrLevel}
            </span>
          )}
          {onChangeTopic && (
            <button
              type="button"
              onClick={onChangeTopic}
              aria-label={t("studentHome:roleplay.changeTopic")}
              title={t("studentHome:roleplay.changeTopic")}
              disabled={isSending || isCompleting}
              className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-[11px] font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900 disabled:opacity-50 cursor-pointer shrink-0 max-sm:grid max-sm:size-10 max-sm:place-items-center"
            >
              <Repeat size={16} className="sm:hidden" aria-hidden />
              <span className="hidden sm:inline">{t("studentHome:roleplay.changeTopic")}</span>
            </button>
          )}
        </div>

        {/* Right: Sleek Header Actions (Start over & AI Memory) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onResetSession && (
            <button
              type="button"
              onClick={onResetSession}
              disabled={isSending || isCompleting}
              aria-label={t("studentHome:roleplay.startOver")}
              title={t("studentHome:roleplay.startOver")}
              className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-white text-ink-muted shadow-2xs transition hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
            >
              <RotateCcw size={16} aria-hidden />
            </button>
          )}

          <button
            ref={infoButtonRef}
            type="button"
            onClick={onToggleContext}
            aria-label={t("studentHome:roleplay.aiMemory")}
            title={t("studentHome:roleplay.aiMemory")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-2xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer",
              isContextOpen
                ? "border-brand-300 bg-brand-50 text-brand-700"
                : "border-line bg-white text-ink-muted hover:bg-surface-muted hover:text-ink",
            )}
          >
            <Info size={16} className={isContextOpen ? "text-brand-600" : "text-ink-muted"} aria-hidden />
            <span className="hidden md:inline">{t("studentHome:roleplay.aiMemory")}</span>
          </button>
        </div>
      </header>
    );
  }

  return (
    <header className="relative flex h-15 sm:h-16 shrink-0 items-center justify-between border-b border-[var(--blue-100)] bg-white/95 px-4 sm:px-8 shadow-2xs backdrop-blur-md sticky top-0 z-20">
      {/* Left column: Back button & Title badge */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        <Button
          variant="ghost"
          size="sm"
          icon={ArrowLeft}
          onClick={onBackToHub}
          className="font-bold text-ink hover:text-brand-900 cursor-pointer rounded-xl text-xs sm:text-sm"
        >
          <span>{t("studentHome:roleplay.backToHub")}</span>
        </Button>

        <div className="h-5 w-px bg-slate-200 max-sm:hidden" />

        <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-900 shadow-2xs">
          <Mic size={13} className="text-sky-600" aria-hidden />
          <span>{t("studentHome:roleplay.headerTitle")}</span>
        </div>
      </div>

      {/* Right column: Voice Persona + CEFR + AI Memory */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {voiceName && (
          <span
            className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 border border-slate-200 max-md:hidden"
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
          <span className="rounded-full bg-brand-50 px-3.5 py-1 text-xs font-bold text-brand-900 border border-brand-200 shadow-2xs">
            {cefrLevel}
          </span>
        )}

        {/* Button to toggle AI Context popover */}
        <button
          ref={infoButtonRef}
          type="button"
          onClick={onToggleContext}
          aria-expanded={isContextOpen}
          aria-label={t("studentHome:roleplay.aiMemory")}
          title={t("studentHome:roleplay.aiMemory")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-2xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer",
            isContextOpen
              ? "border-brand-300 bg-brand-50 text-brand-700"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
          )}
        >
          <Info size={15} className={isContextOpen ? "text-brand-600" : "text-slate-500"} aria-hidden />
          <span className="hidden sm:inline">{t("studentHome:roleplay.aiMemory")}</span>
        </button>
      </div>
    </header>
  );
}
