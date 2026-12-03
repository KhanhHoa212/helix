import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpenText, Highlighter } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { PRACTICE_CARD } from "./PracticeStage";

type TextScale = 0 | 1 | 2;

const TEXT_SCALE_CLASSES: Record<TextScale, string> = {
  0: "text-sm leading-7",
  1: "text-[15px] leading-7 sm:text-base sm:leading-8",
  2: "text-base leading-8 sm:text-[17px] sm:leading-8",
};

interface PassageMatch {
  paragraphIndex: number;
  start: number;
  end: number;
}

/** Strips wrapping quotes and normalizes spaces so bank quotes still match minor formatting differences. */
function cleanQuote(raw: string): string {
  return raw
    .trim()
    .replace(/^[“”"'‘’]+|[“”"'‘’]+$/g, "")
    .trim();
}

function findEvidenceInParagraphs(
  paragraphs: string[],
  evidenceQuote?: string | null,
): PassageMatch | null {
  if (!evidenceQuote) return null;
  const cleaned = cleanQuote(evidenceQuote);
  if (cleaned.length < 4) return null;

  const lowerNeedle = cleaned.toLowerCase();
  for (let i = 0; i < paragraphs.length; i++) {
    const idx = paragraphs[i].toLowerCase().indexOf(lowerNeedle);
    if (idx >= 0) {
      return { paragraphIndex: i, start: idx, end: idx + cleaned.length };
    }
  }

  // Fallback when whitespace or smart quotes differ between passage and quote.
  const escaped = cleaned
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+")
    .replace(/["'“”‘’]/g, `["'“”‘’]`);
  const pattern = new RegExp(escaped, "i");
  for (let i = 0; i < paragraphs.length; i++) {
    const found = pattern.exec(paragraphs[i]);
    if (found && found.index !== undefined) {
      return {
        paragraphIndex: i,
        start: found.index,
        end: found.index + found[0].length,
      };
    }
  }
  return null;
}

interface ReadingPassagePaneProps {
  title: string;
  text: string;
  evidenceQuote?: string | null;
  questionNumber: number;
  /** Fills the matched-height split workspace pane on desktop instead of floating sticky. */
  splitWorkspace?: boolean;
  className?: string;
}

/** Dedicated reading passage surface: fixed header with font-size toggle, paragraph spacing, and automatic evidence highlight. */
export function ReadingPassagePane({
  title,
  text,
  evidenceQuote,
  questionNumber,
  splitWorkspace = false,
  className,
}: ReadingPassagePaneProps) {
  const { t } = useTranslation();
  const [scale, setScale] = useState<TextScale>(1);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLElement | null>(null);

  const paragraphs = useMemo(
    () =>
      text
        .split(/\n+/)
        .map((part) => part.trim())
        .filter(Boolean),
    [text],
  );

  const match = useMemo(
    () => findEvidenceInParagraphs(paragraphs, evidenceQuote),
    [paragraphs, evidenceQuote],
  );

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const syncFade = () => {
      setHasMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    };
    syncFade();
    el.addEventListener("scroll", syncFade, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncFade)
        : null;
    observer?.observe(el);
    return () => {
      el.removeEventListener("scroll", syncFade);
      observer?.disconnect();
    };
  }, [paragraphs, scale]);

  useEffect(() => {
    if (!match || !markRef.current) return;
    markRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [match]);

  return (
    <section
      aria-label={t("selfStudy:player.passage")}
      className={cn(
        PRACTICE_CARD,
        "flex max-h-[46vh] flex-col overflow-hidden",
        splitWorkspace
          ? "lg:h-full lg:max-h-none"
          : "lg:sticky lg:top-4 lg:max-h-[calc(100dvh-204px)]",
        className,
      )}
    >
      <header className="shrink-0 space-y-2 border-b border-slate-100 bg-slate-50/55 px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-900">
              <BookOpenText size={12} className="text-brand-600" aria-hidden />
              {t("selfStudy:player.passage")}
            </span>
            {match && (
              <span
                data-evidence-highlighted="true"
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800"
              >
                <Highlighter size={11} aria-hidden />
                {t("selfStudy:player.evidenceHighlight", {
                  number: questionNumber,
                })}
              </span>
            )}
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5">
            <button
              type="button"
              disabled={scale === 0}
              aria-label={t("selfStudy:player.decreaseTextSize")}
              onClick={() =>
                setScale((current) => Math.max(0, current - 1) as TextScale)
              }
              className="cursor-pointer rounded-md px-2 py-0.5 text-xs font-bold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              A-
            </button>
            <button
              type="button"
              disabled={scale === 2}
              aria-label={t("selfStudy:player.increaseTextSize")}
              onClick={() =>
                setScale((current) => Math.min(2, current + 1) as TextScale)
              }
              className="cursor-pointer rounded-md px-2 py-0.5 text-xs font-bold text-ink-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              A+
            </button>
          </div>
        </div>

        <h2 className="text-base font-extrabold leading-snug tracking-tight text-[var(--blue-950)] sm:text-lg">
          {title}
        </h2>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={bodyRef}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4 pb-8 sm:px-6 sm:py-5 sm:pb-8"
        >
          <div
            className={cn(
              "space-y-3.5 text-slate-800",
              TEXT_SCALE_CLASSES[scale],
            )}
          >
            {paragraphs.map((paragraph, idx) => {
              if (!match || match.paragraphIndex !== idx) {
                return <p key={idx}>{paragraph}</p>;
              }
              const before = paragraph.slice(0, match.start);
              const hit = paragraph.slice(match.start, match.end);
              const after = paragraph.slice(match.end);
              return (
                <p key={idx}>
                  {before}
                  <mark
                    ref={markRef}
                    className="rounded bg-amber-200/80 px-1 py-0.5 font-medium text-slate-950 ring-1 ring-amber-300/80"
                  >
                    {hit}
                  </mark>
                  {after}
                </p>
              );
            })}
          </div>
        </div>

        {hasMoreBelow && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white via-white/85 to-transparent"
          />
        )}
      </div>
    </section>
  );
}

