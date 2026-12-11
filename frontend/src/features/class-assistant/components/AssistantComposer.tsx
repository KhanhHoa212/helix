import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { ArrowUp, Square } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { findFirstPlaceholder } from "../utils/promptPlaceholders";

export const MAX_MESSAGE_LENGTH = 1000;
const SHOW_COUNTER_FROM = 700;

export interface AssistantComposerHandle {
  fill(value: string): void;
}

const AssistantComposer = forwardRef<
  AssistantComposerHandle,
  {
    /** A turn is running: input stays editable so the user can draft their next prompt while waiting. */
    busy: boolean;
    /** The conversation cannot take another message (class already created, server not configured). */
    locked: boolean;
    lockedHint?: string;
    placeholderOverride?: string;
    /** Resolves true when the message went through; only then is the text cleared. */
    onSend(text: string): Promise<boolean>;
    /** Present while the running turn can be cancelled: the action button turns into a Stop button. */
    onStop?: () => void;
  }
>(function AssistantComposer(
  { busy, locked, lockedHint, placeholderOverride, onSend, onStop },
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

  // Auto-grow textarea cleanly from 1 line up to max-h-40 (160px).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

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
  const showCounter = length >= SHOW_COUNTER_FROM || tooLong;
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
    <div className="shrink-0 border-t border-line bg-surface px-3.5 py-3">
      {locked && lockedHint ? (
        <p
          className="m-0 mb-2 text-xs font-medium text-ink-muted"
          role="status"
        >
          {lockedHint}
        </p>
      ) : null}

      <div
        className={cn(
          "flex items-end gap-2 rounded-2xl border border-line-dark bg-surface-muted/50 p-1.5 transition-all duration-150 focus-within:border-brand-500 focus-within:bg-surface focus-within:ring-2 focus-within:ring-brand-500/20",
          tooLong &&
            "border-rose-500/60 bg-rose-500/[0.06] focus-within:border-rose-500 focus-within:ring-rose-500/20",
          locked && "opacity-70",
        )}
      >
        <textarea
          ref={inputRef}
          value={text}
          rows={1}
          disabled={locked}
          aria-label={t("composer.label")}
          placeholder={placeholderOverride ?? t("composer.placeholder")}
          onChange={(event) => {
            setText(event.target.value);
            setPlaceholderLeft(false);
          }}
          onKeyDown={onKeyDown}
          className="max-h-40 min-h-[36px] flex-1 resize-none border-0 bg-transparent px-2.5 py-1.5 text-sm leading-6 text-ink outline-none placeholder:text-ink-subtle disabled:cursor-not-allowed"
        />

        {busy && onStop ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={t("composer.stop")}
            title={t("composer.stop")}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl bg-ink text-surface transition-opacity hover:opacity-85 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1"
          >
            <Square size={13} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSend}
            aria-label={t("composer.send")}
            title={t("composer.send")}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl bg-brand-600 text-white transition-all hover:bg-brand-700 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp size={16} strokeWidth={2.25} aria-hidden="true" />
          </button>
        )}
      </div>
      {placeholderLeft ? (
        <p
          role="status"
          className="m-0 mt-1.5 text-xs font-medium text-ink-muted"
        >
          {t("composer.placeholderHint")}
        </p>
      ) : null}

      {showCounter ? (
        <p
          className={cn(
            "m-0 mt-1 text-right text-[11px] tabular-nums",
            tooLong ? "font-semibold text-rose-600" : "text-ink-subtle",
          )}
        >
          {length}/{MAX_MESSAGE_LENGTH}
        </p>
      ) : null}
    </div>
  );
});

export default AssistantComposer;
