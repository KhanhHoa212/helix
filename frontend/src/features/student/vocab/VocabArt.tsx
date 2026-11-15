import type { VocabTier } from "./vocabStages";

/**
 * Hand-drawn line illustrations for the three depth zones. One ink colour
 * (currentColor), round strokes and slightly uneven curves so they read as
 * drawn, not generated. Decorative only.
 */
export function TierArt({
  tier,
  className,
}: {
  tier: VocabTier;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 240 120"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tier === "shallow" && <Shallow />}
      {tier === "reef" && <Reef />}
      {tier === "deep" && <Deep />}
    </svg>
  );
}

function Shallow() {
  return (
    <>
      {/* lighthouse on a rock */}
      <path d="M186 96 L190 44 L204 44 L208 96" />
      <path d="M188 70 L206 70 M189 58 L205 58" />
      <path d="M190 44 L193 34 L201 34 L204 44" />
      <path d="M193 34 Q197 28 201 34" />
      <path d="M176 99 Q186 92 197 94 Q210 91 220 99" />
      <path d="M214 38 L232 32 M214 42 L234 42 M214 46 L232 52" opacity=".55" />
      {/* sun and gulls */}
      <circle cx="58" cy="30" r="11" />
      <path d="M96 26 q5 -5 10 0 q5 -5 10 0" />
      <path d="M126 38 q4 -4 8 0 q4 -4 8 0" />
      {/* small boat */}
      <path d="M40 84 L82 84 L74 94 L48 94 Z" />
      <path d="M61 84 L61 58 L78 80 L61 80" />
      {/* waves */}
      <path d="M6 104 q10 -6 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0" />
      <path d="M22 114 q8 -5 16 0 t16 0 t16 0" opacity=".55" />
      <path d="M128 114 q8 -5 16 0 t16 0 t16 0 t16 0" opacity=".55" />
    </>
  );
}

function Reef() {
  return (
    <>
      {/* branching coral */}
      <path d="M40 112 C40 96 38 86 32 74 M40 98 C46 88 52 84 54 72 M36 84 C28 80 24 74 22 64 M52 80 C58 76 62 70 62 62" />
      {/* fan coral */}
      <path d="M96 112 L96 92 M96 92 C82 90 74 78 76 64 C86 58 106 58 116 64 C118 78 110 90 96 92 Z" />
      <path d="M96 92 L88 66 M96 92 L96 62 M96 92 L105 66" opacity=".6" />
      {/* anemone */}
      <path d="M150 112 C148 104 150 100 156 98 C162 100 164 104 162 112" />
      <path d="M152 98 C148 90 146 86 148 80 M156 98 C156 88 158 84 160 78 M160 99 C166 92 168 88 170 82" />
      {/* seaweed */}
      <path d="M200 112 C194 100 206 92 200 80 C194 70 204 62 200 50" />
      <path d="M212 112 C216 102 208 96 212 86" opacity=".6" />
      {/* fish */}
      <path d="M128 40 C136 32 150 32 158 40 C150 48 136 48 128 40 Z M158 40 L168 33 L168 47 Z" />
      <circle cx="137" cy="39" r="1.2" fill="currentColor" />
      <path
        d="M58 30 C63 25 71 25 76 30 C71 35 63 35 58 30 Z M76 30 L83 26 L83 34 Z"
        opacity=".7"
      />
      {/* bubbles and sand */}
      <circle cx="176" cy="22" r="3" opacity=".6" />
      <circle cx="182" cy="12" r="2" opacity=".6" />
      <path d="M8 114 Q60 108 120 114 T232 114" />
    </>
  );
}

function Deep() {
  return (
    <>
      {/* depth marks */}
      <path
        d="M14 18 L24 18 M14 46 L24 46 M14 74 L24 74 M14 102 L24 102"
        opacity=".55"
      />
      <path d="M19 10 L19 112" opacity=".35" strokeDasharray="2 5" />
      {/* whale */}
      <path d="M70 58 C78 40 112 34 140 42 C160 48 170 58 186 52 L198 40 L196 58 L206 68 L188 66 C170 74 150 80 120 78 C92 76 72 72 70 58 Z" />
      <path d="M78 62 C96 70 128 72 152 68" opacity=".55" />
      <circle cx="92" cy="54" r="1.4" fill="currentColor" />
      <path d="M118 70 L112 86 L126 76" />
      {/* anglerfish light */}
      <path
        d="M150 96 C160 90 176 92 182 100 C176 108 160 110 150 104 Z"
        opacity=".75"
      />
      <path d="M160 92 C160 84 166 80 172 82" opacity=".75" />
      <circle cx="173" cy="83" r="2.4" opacity=".75" />
      {/* drifting particles */}
      <circle cx="52" cy="30" r="1" fill="currentColor" opacity=".5" />
      <circle cx="214" cy="24" r="1" fill="currentColor" opacity=".5" />
      <circle cx="226" cy="90" r="1" fill="currentColor" opacity=".5" />
      <circle cx="60" cy="100" r="1" fill="currentColor" opacity=".5" />
    </>
  );
}

/** A small shell mark used for empty states and the notebook. */
export function ShellMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M24 40 C12 40 6 30 8 21 C13 12 35 12 40 21 C42 30 36 40 24 40 Z" />
      <path d="M24 40 L24 15 M17 38 L20 16 M31 38 L28 16 M11 32 L18 18 M37 32 L30 18" />
    </svg>
  );
}
