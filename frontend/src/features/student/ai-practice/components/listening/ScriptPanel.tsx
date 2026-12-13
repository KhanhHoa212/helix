import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import {
  activeRowKey,
  buildScriptRows,
  formatClock,
  type ScriptMode,
  type ScriptQuestion,
  type ScriptRow,
  type ScriptSentence,
} from "./listeningScript";
import { useClipClock, type YoutubeClip } from "./YoutubeClipPlayer";

/** After the student scrolls the script by hand, it stops following the video for this long. */
const MANUAL_SCROLL_PAUSE_MS = 3500;

const MODES: {
  mode: ScriptMode;
  /** On screen: the heading beside it already says "Script". */
  label: string;
  /** Said to screen readers, where the button is read on its own. */
  name: string;
  hint: string;
  icon: typeof Eye;
}[] = [
  {
    mode: "follow",
    label: "Show",
    name: "Show script",
    hint: "The script runs along with the video. The part that answers a question stays hidden until you answer it.",
    icon: Eye,
  },
  {
    mode: "hide",
    label: "Hide",
    name: "Hide script",
    hint: "No script while you listen. What the speaker says appears after you answer.",
    icon: EyeOff,
  },
];

function ModeToggle({
  mode,
  onChange,
}: {
  mode: ScriptMode;
  onChange: (mode: ScriptMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Script mode"
      className="flex rounded-full border border-line bg-white p-0.5"
    >
      {MODES.map((m) => {
        const Icon = m.icon;
        const on = mode === m.mode;
        return (
          <button
            key={m.mode}
            type="button"
            aria-pressed={on}
            aria-label={m.name}
            title={m.hint}
            onClick={() => onChange(m.mode)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] md:min-h-8 font-semibold transition-colors",
              on
                ? "bg-brand-50 text-brand-800"
                : "text-ink-muted hover:text-ink",
            )}
          >
            <Icon size={14} aria-hidden />
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

function ScriptRowView({
  row,
  active,
  onLine,
}: {
  row: ScriptRow;
  active: boolean;
  onLine: (sentence: ScriptSentence) => void;
}) {
  if (row.kind === "hidden") {
    // A line like the others, with its time and question mark. Its words are not in the page at all, only the mask.
    return (
      <li data-row-key={row.key}>
        <div
          title={`Answer question ${row.questionIndex + 1} to read this line`}
          className={cn(
            "flex w-full items-start gap-3 rounded-lg px-3 py-1.5 text-[15px] leading-snug xl:text-base",
            active ? "bg-brand-50" : "bg-surface-muted",
          )}
        >
          <span className="w-9 shrink-0 pt-0.5 text-[12px] font-medium tabular-nums text-ink-muted">
            {formatClock(row.startSeconds)}
          </span>
          <span className="min-w-0 flex-1 break-words font-medium text-ink-muted/70">
            <span className="sr-only">
              Hidden until you answer question {row.questionIndex + 1}
            </span>
            <span aria-hidden="true">{row.mask}</span>
          </span>
          <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[12px] font-semibold text-brand-800">
            Q{row.questionIndex + 1}
          </span>
        </div>
      </li>
    );
  }

  const asked = row.questionIndex !== undefined;
  return (
    <li data-row-key={row.key}>
      <button
        type="button"
        onClick={() => onLine(row.sentence)}
        title="Play this line"
        className={cn(
          "flex w-full cursor-pointer items-start gap-3 rounded-lg px-3 py-1.5 text-left text-[15px] leading-snug transition-colors hover:bg-brand-50 xl:text-base",
          active
            ? "bg-brand-50 font-semibold text-ink"
            : asked
              ? "bg-surface-muted text-ink"
              : "text-ink/70",
        )}
      >
        <span className="w-9 shrink-0 pt-0.5 text-[12px] font-medium tabular-nums text-ink-muted">
          {formatClock(row.sentence.startSeconds)}
        </span>
        <span className="min-w-0 flex-1">{row.sentence.text}</span>
        {asked && (
          <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[12px] font-semibold text-brand-800">
            Q{row.questionIndex! + 1}
          </span>
        )}
      </button>
    </li>
  );
}

interface ScriptPanelProps {
  mode: ScriptMode;
  onModeChange: (mode: ScriptMode) => void;
  player: YoutubeClip;
  /** The sentences of the part of the video that is quizzed, in order. */
  sentences: ScriptSentence[] | undefined;
  loading: boolean;
  failed: boolean;
  questions: ScriptQuestion[];
  /** True while the question's answer must stay out of sight (it has not been answered yet). */
  isHidden: (questionIndex: number) => boolean;
  /** How far the video had got before this panel opened (a continued quiz), so earlier lines are there too. */
  initialReached: number;
  /** False before the video starts. */
  started: boolean;
  /** A line was pressed: the page plays it again. */
  onLine: (sentence: ScriptSentence) => void;
  /** What "Hide" shows under the video on a wide screen (the locked sentence place). */
  hiddenModeBody: ReactNode;
  className?: string;
}

/**
 * Under the video. "Show" (follow mode) runs the script along with the video, line by line, and keeps the part that answers
 * a question hidden until the student has answered it, so reading never replaces listening. "Hide" is the
 * stricter way: nothing is shown while listening and the sentence opens after the answer.
 */
export function ScriptPanel({
  mode,
  onModeChange,
  player,
  sentences,
  loading,
  failed,
  questions,
  isHidden,
  initialReached,
  started,
  onLine,
  hiddenModeBody,
  className,
}: ScriptPanelProps) {
  const { time } = useClipClock(player);
  // The furthest the video has got, so a jump back keeps showing what was already heard.
  const [reached, setReached] = useState(initialReached);
  if (time > reached) setReached(time);

  const rows = useMemo(
    () =>
      started && sentences
        ? buildScriptRows(sentences, questions, isHidden, reached)
        : [],
    [started, sentences, questions, isHidden, reached],
  );
  const activeKey = activeRowKey(rows, time);

  const listRef = useRef<HTMLDivElement>(null);
  const lastManualScroll = useRef(0);
  useEffect(() => {
    const list = listRef.current;
    if (!list || !activeKey) return;
    if (Date.now() - lastManualScroll.current < MANUAL_SCROLL_PAUSE_MS) return;
    const row = list.querySelector<HTMLElement>(
      `[data-row-key="${CSS.escape(activeKey)}"]`,
    );
    if (!row) return;
    // Scroll the list itself, never the page: scrollIntoView would move a phone's whole page.
    list.scrollTo({
      top: row.offsetTop - (list.clientHeight - row.clientHeight) / 2,
      behavior: "smooth",
    });
  }, [activeKey, rows.length]);

  const message = !started
    ? "The script runs here while the video plays."
    : loading
      ? "Loading the script…"
      : failed
        ? "The script could not be loaded. You can still answer the questions."
        : rows.length === 0
          ? "The script appears here as the speaker talks."
          : null;

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 className="text-base font-semibold text-ink">Script</h3>
        <ModeToggle mode={mode} onChange={onModeChange} />
      </div>

      {mode === "follow" ? (
        <div
          ref={listRef}
          aria-label="Script"
          onWheel={() => (lastManualScroll.current = Date.now())}
          onTouchMove={() => (lastManualScroll.current = Date.now())}
          className="relative h-28 shrink-0 overflow-y-auto rounded-lg border border-line bg-white p-1.5 md:h-40"
        >
          {message ? (
            <p className="grid h-full place-items-center px-4 text-center text-[15px] text-ink-muted">
              {message}
            </p>
          ) : (
            <ol className="space-y-0.5">
              {rows.map((row) => (
                <ScriptRowView
                  key={row.key}
                  row={row}
                  active={row.key === activeKey}
                  onLine={onLine}
                />
              ))}
            </ol>
          )}
        </div>
      ) : (
        <div className="hidden lg:block lg:h-40 lg:shrink-0">
          {hiddenModeBody}
        </div>
      )}
    </div>
  );
}
