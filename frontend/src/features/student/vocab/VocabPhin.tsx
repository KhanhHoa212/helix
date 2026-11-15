import type { ReactNode } from "react";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { PhinBubble } from "@/pages/shared/welcome/PhinBubble";
import { cn } from "@/shared/utils/cn";

/**
 * Phin guiding the learner. With `bubble` it speaks in the shared speech
 * bubble; without it the line sits beside Phin as plain text for calmer spots.
 */
export function VocabPhin({
  text,
  mood = "happy",
  size = 80,
  layout = "row",
  bubble = true,
  className,
  children,
}: {
  text: string;
  mood?: PhinMood;
  size?: number;
  layout?: "row" | "stack";
  bubble?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex gap-3",
        layout === "row" ? "items-center" : "flex-col items-center text-center",
        className,
      )}
    >
      <div className="vocab-phin shrink-0" aria-hidden="true">
        <DolphinMascot size={size} mood={mood} />
      </div>
      {bubble ? (
        <PhinBubble
          key={text}
          text={text}
          tail={layout === "row" ? "left" : "bottom"}
          className={cn(
            "min-w-0 border border-line shadow-none",
            layout === "stack" && "order-first",
          )}
        >
          {children}
        </PhinBubble>
      ) : (
        <p className="min-w-0 text-[15px] leading-relaxed text-ink">
          {text}
          {children}
        </p>
      )}
    </div>
  );
}

/** Three small stars, filled up to the earned count. */
export function VocabStars({
  stars,
  size = 14,
  className,
}: {
  stars: number;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-0.5", className)}
      aria-label={`${stars}/3`}
    >
      {[1, 2, 3].map((n) => (
        <svg
          key={n}
          width={size}
          height={size}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            d="M12 3.2l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.6l6-.9z"
            fill={n <= stars ? "#f59e0b" : "#e2e8f0"}
          />
        </svg>
      ))}
    </span>
  );
}

/** Highlights the studied word inside an example sentence. */
export function Highlighted({ text, word }: { text: string; word: string }) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(\\b${escaped}\\w*)`, "i"));
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong
            key={i}
            className="font-semibold text-brand-800 underline decoration-brand-200 decoration-2 underline-offset-2"
          >
            {part}
          </strong>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export const VOCAB_CSS = `
@keyframes vocab-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes vocab-pop{0%{transform:scale(.96);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes vocab-rise{0%{transform:translateY(6px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes vocab-shake{0%,100%{transform:translateX(0)}25%,75%{transform:translateX(-4px)}50%{transform:translateX(4px)}}
.vocab-phin{animation:vocab-float 4s ease-in-out infinite}
.vocab-pop{animation:vocab-pop .25s ease-out both}
.vocab-rise{animation:vocab-rise .25s ease-out both}
.vocab-shake{animation:vocab-shake .3s ease-in-out}
.vocab-card{perspective:1400px}
.vocab-card-inner{position:relative;transform-style:preserve-3d;transition:transform .5s cubic-bezier(.2,.8,.2,1)}
.vocab-card-inner[data-flipped="true"]{transform:rotateY(180deg)}
.vocab-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.vocab-face-back{transform:rotateY(180deg)}
.vocab-card-inner[data-flipped="true"] .vocab-face-front,.vocab-card-inner:not([data-flipped="true"]) .vocab-face-back{pointer-events:none}
@media (prefers-reduced-motion: reduce){
  .vocab-phin,.vocab-pop,.vocab-rise,.vocab-shake{animation:none!important}
  .vocab-card-inner{transition:none}
}
`;
