import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Hand,
  History,
  Info,
  MoreHorizontal,
  Repeat,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import type { SpeakingMode } from "./AiVoiceCallView";

interface CallMenuProps {
  personaName: string;
  showSubtitles: boolean;
  voiceEnabled: boolean;
  mode: SpeakingMode;
  hasTurns: boolean;
  disabled?: boolean;
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleSubtitles: () => void;
  onToggleVoice: () => void;
  onToggleMode: () => void;
  onOpenTranscript: () => void;
  onRestart: () => void;
  onChangeTopic: () => void;
  onOpenContext: () => void;
}

/** Every secondary call option lives here so the call screen stays to two buttons. */
export function CallMenu({
  personaName,
  showSubtitles,
  voiceEnabled,
  mode,
  hasTurns,
  disabled = false,
  anchorRef,
  onToggleSubtitles,
  onToggleVoice,
  onToggleMode,
  onOpenTranscript,
  onRestart,
  onChangeTopic,
  onOpenContext,
}: CallMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={anchorRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("studentHome:callMenu.options", "Call options")}
        title={t("studentHome:callMenu.options", "Call options")}
        className="grid size-11 cursor-pointer place-items-center rounded-xl border border-line bg-white text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal size={20} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-11 z-40 w-64 overflow-hidden rounded-2xl border border-line bg-white py-1.5 shadow-xl"
        >
          <ToggleItem
            icon={Captions}
            label={t("studentHome:callMenu.subtitles", "Subtitles")}
            checked={showSubtitles}
            onClick={run(onToggleSubtitles)}
          />
          <ToggleItem
            icon={Volume2}
            label={t("studentHome:callMenu.personaVoice", {
              name: personaName,
              defaultValue: `${personaName}'s voice`,
            })}
            checked={voiceEnabled}
            onClick={run(onToggleVoice)}
          />
          <ToggleItem
            icon={Hand}
            label={t("studentHome:callMenu.handsFree", "Hands-free talking")}
            hint={
              mode === "handsFree"
                ? t(
                    "studentHome:callMenu.handsFreeHint",
                    "Sends when you stop talking",
                  )
                : t("studentHome:callMenu.tapHint", "Tap the mic to talk")
            }
            checked={mode === "handsFree"}
            onClick={run(onToggleMode)}
          />

          <div className="my-1.5 h-px bg-line" />

          {hasTurns && (
            <ActionItem
              icon={History}
              label={t(
                "studentHome:callMenu.conversationSoFar",
                "Conversation so far",
              )}
              onClick={run(onOpenTranscript)}
            />
          )}
          <ActionItem
            icon={Repeat}
            label={t("studentHome:callMenu.changeTopic", "Change topic")}
            onClick={run(onChangeTopic)}
            disabled={disabled}
          />
          <ActionItem
            icon={RotateCcw}
            label={t("studentHome:callMenu.startOver", "Start over")}
            onClick={run(onRestart)}
            disabled={disabled}
          />
          <ActionItem
            icon={Info}
            label={t(
              "studentHome:callMenu.aiContext",
              "What the AI knows about me",
            )}
            onClick={run(onOpenContext)}
          />
        </div>
      )}
    </div>
  );
}

type IconType = React.ComponentType<{ size?: number; className?: string }>;

function ToggleItem({
  icon: Icon,
  label,
  hint,
  checked,
  onClick,
}: {
  icon: IconType;
  label: string;
  hint?: string;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-ink transition hover:bg-surface-muted cursor-pointer"
    >
      <Icon size={17} className="shrink-0 text-ink-muted" />
      <span className="flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand-600" : "bg-slate-300",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

function ActionItem({
  icon: Icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: IconType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-ink transition hover:bg-surface-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
    >
      <Icon size={17} className="shrink-0 text-ink-muted" />
      {label}
    </button>
  );
}
