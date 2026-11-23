import type { ReactNode } from "react";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { PhinBubble } from "@/pages/shared/welcome/PhinBubble";
import { cn } from "@/shared/utils/cn";

/** Phin guiding the learner: the mascot with a typed speech bubble beside or above it. */
export function VocabPhin({
  text,
  mood = "happy",
  size = 96,
  layout = "row",
  className,
  children,
}: {
  text: string;
  mood?: PhinMood;
  size?: number;
  layout?: "row" | "stack";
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
      <div className="vocab-phin-bob shrink-0" aria-hidden="true">
        <DolphinMascot size={size} mood={mood} />
      </div>
      <PhinBubble
        key={text}
        text={text}
        tail={layout === "row" ? "left" : "bottom"}
        className={cn("min-w-0", layout === "stack" && "order-first")}
      >
        {children}
      </PhinBubble>
    </div>
  );
}

/** Three stars, filled up to the earned count. */
export function VocabStars({
  stars,
  size = 16,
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
            d="M12 2.8l2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17.1 6.4 20l1.1-6.2L2.9 9.4l6.3-.9z"
            fill={n <= stars ? "#fbbf24" : "rgba(148,163,184,.35)"}
            stroke={n <= stars ? "#d97706" : "transparent"}
            strokeWidth="1.2"
            strokeLinejoin="round"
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
          <mark
            key={i}
            className="rounded bg-amber-200/70 px-0.5 font-bold text-brand-950"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export const VOCAB_CSS = `
@keyframes vocab-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes vocab-pop{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}
@keyframes vocab-rise{0%{transform:translateY(12px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes vocab-shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-6px)}40%,80%{transform:translateX(6px)}}
@keyframes vocab-bubble{0%{transform:translateY(0) scale(1);opacity:.7}100%{transform:translateY(-120px) scale(1.4);opacity:0}}
.vocab-phin-bob{animation:vocab-bob 3.2s ease-in-out infinite}
.vocab-pop{animation:vocab-pop .45s cubic-bezier(.2,.9,.3,1.2) both}
.vocab-rise{animation:vocab-rise .35s ease-out both}
.vocab-shake{animation:vocab-shake .4s ease-in-out}
.vocab-card{perspective:1400px}
.vocab-card-inner{position:relative;transform-style:preserve-3d;transition:transform .55s cubic-bezier(.2,.8,.2,1)}
.vocab-card-inner[data-flipped="true"]{transform:rotateY(180deg)}
.vocab-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.vocab-face-back{transform:rotateY(180deg)}
.vocab-card-inner[data-flipped="true"] .vocab-face-front,.vocab-card-inner:not([data-flipped="true"]) .vocab-face-back{pointer-events:none}
.vocab-bubbles span{position:absolute;bottom:-10px;border-radius:9999px;background:rgba(255,255,255,.35);animation:vocab-bubble linear infinite}
@media (prefers-reduced-motion: reduce){
  .vocab-phin-bob,.vocab-pop,.vocab-rise,.vocab-shake,.vocab-bubbles span{animation:none!important}
  .vocab-card-inner{transition:none}
}
`;

/** Rising bubbles behind ocean headers. */
export function OceanBubbles() {
  const bubbles = [
    [8, 10, 7],
    [22, 6, 9],
    [37, 14, 6],
    [55, 8, 8],
    [68, 12, 10],
    [83, 7, 7],
    [93, 10, 11],
  ];
  return (
    <div
      className="vocab-bubbles pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {bubbles.map(([left, size, duration], i) => (
        <span
          key={i}
          style={{
            left: `${left}%`,
            width: size,
            height: size,
            animationDuration: `${duration}s`,
            animationDelay: `${i * 0.9}s`,
          }}
        />
      ))}
    </div>
  );
}
