import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

/** Types a line out letter by letter, the way Phin talks; instant for reduced motion. */
export function useTyped(text: string, active = true, speed = 22) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const done = window.setTimeout(() => setCount(text.length), 0);
      return () => window.clearTimeout(done);
    }
    let i = 0;
    const reset = window.setTimeout(() => setCount(0), 0);
    const timer = window.setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= text.length) window.clearInterval(timer);
    }, speed);
    return () => {
      window.clearTimeout(reset);
      window.clearInterval(timer);
    };
  }, [text, active, speed]);
  return active ? text.slice(0, count) : text;
}

/**
 * Phin's speech bubble. The full line is announced once for screen readers;
 * the typed copy is only visual.
 */
export function PhinBubble({
  text,
  typed = true,
  tail = "left",
  className,
  children,
}: {
  text: string;
  typed?: boolean;
  tail?: "left" | "bottom";
  className?: string;
  children?: ReactNode;
}) {
  const shown = useTyped(text, typed);
  return (
    <div
      className={cn(
        "relative rounded-[22px] border-2 border-brand-100 bg-white px-5 py-4 text-left text-[15px] font-semibold leading-snug text-brand-950 shadow-[0_10px_30px_rgba(7,59,102,0.12)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute h-4 w-4 rotate-45 border-brand-100 bg-white",
          tail === "left"
            ? "-left-[9px] top-8 border-b-2 border-l-2"
            : "-bottom-[9px] left-10 border-b-2 border-r-2",
        )}
      />
      <p className="sr-only" aria-live="polite">
        {text}
      </p>
      <p aria-hidden="true" className="relative m-0 min-h-[1.4em]">
        {/* Reserve the full line so typing never pushes the form under the pointer. */}
        <span className="invisible">{text}</span>
        <span className="absolute inset-0">
          {shown}
          {shown.length < text.length && (
            <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-brand-500" />
          )}
        </span>
      </p>
      {children}
    </div>
  );
}
