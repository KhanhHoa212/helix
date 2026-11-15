import type { VocabStage } from "./vocabStages";

/** Simple white sea shapes drawn on stage cards. */
export function StageEmblem({
  emblem,
  className,
}: {
  emblem: VocabStage["emblem"];
  className?: string;
}) {
  const common = {
    fill: "none",
    stroke: "white",
    strokeWidth: 2.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {emblem === "shell" && (
        <g {...common}>
          <path d="M32 52C18 52 10 40 12 28c6-12 34-12 40 0 2 12-6 24-20 24z" />
          <path d="M32 52V20M22 50l4-28M42 50l-4-28M15 42l9-18M49 42l-9-18" />
        </g>
      )}
      {emblem === "wave" && (
        <g {...common}>
          <path d="M6 30c6-8 12-8 18 0s12 8 18 0 12-8 18 0" />
          <path d="M6 42c6-8 12-8 18 0s12 8 18 0 12-8 18 0" />
        </g>
      )}
      {emblem === "star" && (
        <g {...common}>
          <path d="M32 8l6 16 17 1-13 11 5 17-15-10-15 10 5-17L9 25l17-1z" />
        </g>
      )}
      {emblem === "fish" && (
        <g {...common}>
          <path d="M10 32c10-14 30-14 40 0-10 14-30 14-40 0z" />
          <path d="M50 32l8-8v16z" />
          <circle cx="22" cy="29" r="2" fill="white" />
        </g>
      )}
      {emblem === "coral" && (
        <g {...common}>
          <path d="M32 58V30M32 40l-12-12V16M32 36l12-12V12M20 28l-8-4M44 24l8-6M32 30V18" />
        </g>
      )}
      {emblem === "pearl" && (
        <g {...common}>
          <path d="M8 40c8 12 40 12 48 0" />
          <path d="M8 40c4-18 44-18 48 0" />
          <circle cx="32" cy="34" r="7" />
        </g>
      )}
      {emblem === "anchor" && (
        <g {...common}>
          <circle cx="32" cy="12" r="5" />
          <path d="M32 17v38M22 26h20M12 40c2 10 10 15 20 15s18-5 20-15" />
        </g>
      )}
      {emblem === "crown" && (
        <g {...common}>
          <path d="M10 46l4-26 12 12 6-18 6 18 12-12 4 26z" />
          <path d="M10 52h44" />
        </g>
      )}
    </svg>
  );
}
