import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Send, Square } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { findFirstPlaceholder } from "../utils/promptPlaceholders";

export const MAX_MESSAGE_LENGTH = 1000;

export interface AssistantComposerHandle {
  fill(value: string): void;
}

const AssistantComposer = forwardRef<
  AssistantComposerHandle,
  {
    /** A turn is running: the box is read-only until it ends. */
    busy: boolean;
    /** The conversation cannot take another message (class already created, server not configured). */
    locked: boolean;
    lockedHint?: string;
    /** Resolves true when the message went through; only then is the text cleared. */
    onSend(text: string): Promise<boolean>;
    /** Present while the running turn can be cancelled: the send button is then a stop button. */
    onStop?: () => void;
  }
>(function AssistantComposer(
  { busy, locked, lockedHint, onSend, onStop },
  ref,
) {
  const { t } = useTranslation("classAssistant");
  const [text, setText] = useState("");
  const [placeholderLeft, setPlaceholderLeft] = useState(false);
  // The range to select once the text has rendered; the counter re-runs the effect when the same text is filled twice.
  const [selectionTick, setSelectionTick] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);

  useLayoutEffect(() => {
    const range = pendingSelection.current;
    const input = inputRef.current;
    if (!range || !input) return;
    pendingSelection.current = null;
    input.focus();
    input.setSelectionRange(range.start, range.end);
  }, [selectionTick]);

  const selectRange = (range: { start: number; end: number }) => {
    pendingSelection.current = range;
    setSelectionTick((tick) => tick + 1);
  };

  useImperativeHandle(ref, () => ({
    fill(value: string) {
      setText(value);
      setPlaceholderLeft(false);
      selectRange(
        findFirstPlaceholder(value) ?? {
          start: value.length,
          end: value.length,
        },
      );
    },
  }));

  const length = text.length;
  const tooLong = length > MAX_MESSAGE_LENGTH;
  const canSend = !busy && !locked && !tooLong && text.trim().length > 0;

  const submit = async () => {
    if (!canSend) return;
    const placeholder = findFirstPlaceholder(text);
    if (placeholder) {
      setPlaceholderLeft(true);
      selectRange(placeholder);
      return;
    }
    const draftText = text;
    setText("");
    const sent = await onSend(draftText);
    // A failed send restores what was typed if nothing new was written, so nothing is lost.
    if (!sent) setText((current) => (current.length > 0 ? current : draftText));
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return;
    event.preventDefault();
    void submit();
  };

  return (
    <div className="border-t border-brand-100/90 bg-white px-3.5 pb-3 pt-2.5">
      {locked && lockedHint ? (
        <p className="mb-2 text-xs font-medium text-ink-muted" role="status">
          {lockedHint}
        </p>
      ) : null}
      <div
        className={cn(
          "flex items-end gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-2 transition-all duration-150 focus-within:border-brand-400 focus-within:bg-white focus-within:shadow-[0_2px_10px_rgb(13_121_199_/_0.08)] focus-within:ring-2 focus-within:ring-brand-500/20",
          tooLong &&
            "border-red-300 bg-[#fff7f6] focus-within:border-red-400 focus-within:ring-red-500/20",
          locked && "bg-slate-100/80 opacity-85",
        )}
      >
        <textarea
          ref={inputRef}
          value={text}
          rows={2}
          readOnly={busy}
          disabled={locked}
          aria-label={t("composer.label")}
          placeholder={t("composer.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
            setPlaceholderLeft(false);
          }}
          onKeyDown={onKeyDown}
          className="max-h-32 min-h-[44px] flex-1 resize-none border-0 bg-transparent px-1.5 py-1 text-sm text-ink outline-none placeholder:text-ink-subtle disabled:cursor-not-allowed"
        />
        {busy && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={t("composer.stop")}
            title={t("composer.stop")}
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-slate-300 bg-white text-ink shadow-2xs transition-all duration-150 hover:border-red-300 hover:bg-[#fff7f6] hover:text-[var(--red-700)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          >
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSend}
            aria-label={t("composer.send")}
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl hero-blue text-white shadow-[0_4px_12px_rgb(13_121_199_/_0.26)] transition-all duration-150 hover:brightness-105 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <Send size={17} aria-hidden="true" />
          </button>
        )}
      </div>
      {placeholderLeft ? (
        <p role="status" className="mt-1.5 text-xs font-medium text-ink-muted">
          {t("composer.placeholderHint")}
        </p>
      ) : null}
      <p
        className={cn(
          "mt-1.5 text-right text-[11px] tabular-nums",
          tooLong ? "font-semibold text-[var(--red-700)]" : "text-ink-subtle",
        )}
      >
        {length}/{MAX_MESSAGE_LENGTH}
      </p>
    </div>
  );
});

export default AssistantComposer;
