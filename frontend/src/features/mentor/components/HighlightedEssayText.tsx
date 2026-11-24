import React from "react";
import type { EssayError } from "@/features/submissions/types";
import { mentorText } from "@/features/mentor/i18n";

interface HighlightedEssayTextProps {
  text: string;
  errors?: EssayError[] | null;
  numberOffset?: number;
}

interface MatchSegment {
  start: number;
  end: number;
  errorIndex: number;
  error: EssayError;
}

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /^[A-Za-z0-9_]$/.test(ch);
}

function findNonOverlappingSpan(
  text: string,
  target: string,
  existing: MatchSegment[],
  requireWordBoundaries: boolean,
): { start: number; end: number } | null {
  const checkStart = requireWordBoundaries && isWordChar(target[0]);
  const checkEnd = requireWordBoundaries && isWordChar(target[target.length - 1]);

  let pos = text.indexOf(target, 0);
  while (pos !== -1) {
    const end = pos + target.length;
    const startOk = !checkStart || pos === 0 || !isWordChar(text[pos - 1]);
    const endOk = !checkEnd || end === text.length || !isWordChar(text[end]);
    const overlaps = existing.some(
      (m) => Math.max(m.start, pos) < Math.min(m.end, end),
    );
    if (startOk && endOk && !overlaps) {
      return { start: pos, end };
    }
    pos = text.indexOf(target, pos + 1);
  }
  return null;
}

export const HighlightedEssayText: React.FC<HighlightedEssayTextProps> = ({
  text,
  errors,
  numberOffset = 0,
}) => {
  if (!text) return null;
  if (!errors || errors.length === 0) {
    return (
      <div className="whitespace-pre-wrap break-words leading-7 text-sm text-ink [overflow-wrap:anywhere]">
        {text}
      </div>
    );
  }

  const matches: MatchSegment[] = [];

  errors.forEach((err, errIdx) => {
    const target = err.original?.trim() ?? "";
    if (!target) return;

    if (
      err.startIndex != null &&
      err.endIndex != null &&
      err.startIndex >= 0 &&
      err.endIndex <= text.length &&
      err.endIndex > err.startIndex
    ) {
      const start = err.startIndex;
      const end = err.endIndex;
      const overlaps = matches.some(
        (m) => Math.max(m.start, start) < Math.min(m.end, end),
      );
      if (
        !overlaps &&
        text.slice(start, end).toLowerCase() === target.toLowerCase()
      ) {
        matches.push({ start, end, errorIndex: errIdx, error: err });
        return;
      }
    }

    const found =
      findNonOverlappingSpan(text, target, matches, true) ??
      findNonOverlappingSpan(text, target, matches, false);

    if (found) {
      matches.push({
        start: found.start,
        end: found.end,
        errorIndex: errIdx,
        error: err,
      });
    }
  });

  matches.sort((a, b) => a.start - b.start);

  if (matches.length === 0) {
    return (
      <div className="whitespace-pre-wrap break-words leading-7 text-sm text-ink [overflow-wrap:anywhere]">
        {text}
      </div>
    );
  }

  const elements: React.ReactNode[] = [];
  let lastIndex = 0;

  matches.forEach((m, idx) => {
    if (m.start > lastIndex) {
      elements.push(
        <span key={`text-${idx}`}>{text.slice(lastIndex, m.start)}</span>,
      );
    }
    const displayNumber = numberOffset + m.errorIndex + 1;
    const tooltip = mentorText("errorTooltipFormat", {
      original: m.error.original,
      correction: m.error.correction,
      explanation: m.error.explanation,
    });
    elements.push(
      <mark
        key={`err-${idx}`}
        title={tooltip}
        className="inline rounded-sm bg-[var(--red-100,#fae8e7)] px-0.5 text-ink shadow-[inset_0_-2px_0_var(--red-700,#b93632)]"
      >
        <span>{text.slice(m.start, m.end)}</span>
        <sup className="ml-0.5 select-none text-[10px] font-bold text-[var(--red-700,#b93632)]">
          {displayNumber}
        </sup>
      </mark>,
    );
    lastIndex = m.end;
  });

  if (lastIndex < text.length) {
    elements.push(<span key="text-end">{text.slice(lastIndex)}</span>);
  }

  return (
    <div className="whitespace-pre-wrap break-words leading-7 text-sm text-ink [overflow-wrap:anywhere]">
      {elements}
    </div>
  );
};
