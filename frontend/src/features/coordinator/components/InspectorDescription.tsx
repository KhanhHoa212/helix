import { useTranslation } from "@/shared/i18n";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";

/** Measure rendered overflow: character counts cannot account for newlines or mobile widths. */
export default function InspectorDescription({ text }: { text: string }) {
  const { t } = useTranslation();
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || expanded) return;
    const measure = () =>
      setOverflow(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <div className="text-xs leading-relaxed text-slate-600">
      <p
        id={id}
        ref={ref}
        className={cn(
          "whitespace-pre-line break-words",
          !expanded && "line-clamp-2",
        )}
      >
        {text}
      </p>
      {(overflow || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
          className="mt-1 min-h-8 text-xs font-semibold text-brand-700 hover:underline"
        >
          {expanded
            ? t("academic:actions.showLess")
            : t("academic:actions.showMore")}
        </button>
      )}
    </div>
  );
}
