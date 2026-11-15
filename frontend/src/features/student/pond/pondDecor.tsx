import type { ReactNode } from "react";

/** Pond decorations and companions; each drawn standing on the bottom edge of its box. */
export interface DecorArt {
  w: number;
  h: number;
  art: ReactNode;
}

export const DECOR_ART: Record<string, DecorArt> = {
  seagrass: {
    w: 80,
    h: 92,
    art: (
      <>
        <path
          className="dc-sway"
          style={{ animationDelay: "-0.00s" }}
          d="M7.4 90C6.0 67.0 13.0 53.199999999999996 11.0 44C15.0 57.800000000000004 12.6 71.6 12.6 90Z"
          fill="#22c55e"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-0.35s" }}
          d="M17.4 90C16.0 63.5 23.0 47.599999999999994 21.0 37C25.0 52.900000000000006 22.6 68.8 22.6 90Z"
          fill="#16a34a"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-0.70s" }}
          d="M27.4 90C26.0 60.0 33.0 42.0 31.0 30C35.0 48.0 32.6 66.0 32.6 90Z"
          fill="#4ade80"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-1.05s" }}
          d="M37.4 90C36.0 56.5 43.0 36.4 41.0 23C45.0 43.1 42.6 63.2 42.6 90Z"
          fill="#22c55e"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-1.40s" }}
          d="M47.4 90C46.0 53.0 53.0 30.799999999999997 51.0 16C55.0 38.2 52.6 60.4 52.6 90Z"
          fill="#16a34a"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-1.75s" }}
          d="M57.4 90C56.0 64.5 63.0 49.199999999999996 61.0 39C65.0 54.300000000000004 62.6 69.6 62.6 90Z"
          fill="#4ade80"
        />
        <path
          className="dc-sway"
          style={{ animationDelay: "-2.10s" }}
          d="M67.4 90C66.0 61.0 73.0 43.599999999999994 71.0 32C75.0 49.400000000000006 72.6 66.8 72.6 90Z"
          fill="#22c55e"
        />
        <ellipse cx="40" cy="90" rx="34" ry="3" fill="#000" opacity=".15" />
      </>
    ),
  },
  kelp: {
    w: 70,
    h: 200,
    art: (
      <>
        <g className="dc-sway" style={{ animationDelay: "-0s" }}>
          <path
            d="M24 200C14 160 36 120 22 80C12 50 32 26 26 6"
            stroke="#65a30d"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M30 190c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#65a30d"
          />
          <path
            d="M18 164c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#65a30d"
          />
          <path
            d="M30 138c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#65a30d"
          />
          <path
            d="M18 112c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#65a30d"
          />
          <path
            d="M30 86c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#65a30d"
          />
          <path
            d="M18 60c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#65a30d"
          />
          <path
            d="M30 34c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#65a30d"
          />
        </g>
        <g className="dc-sway" style={{ animationDelay: "-0.8s" }}>
          <path
            d="M44 200C34 160 56 120 42 80C32 50 52 26 46 6"
            stroke="#4d7c0f"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M50 190c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M38 164c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M50 138c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M38 112c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M50 86c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M38 60c-14 -6 -18 -18 -12 -26c2 10 4 18 6 24z"
            fill="#4d7c0f"
          />
          <path
            d="M50 34c14 -6 18 -18 12 -26c-2 10 -4 18 -6 24z"
            fill="#4d7c0f"
          />
        </g>
        <ellipse cx="35" cy="198" rx="26" ry="3" fill="#000" opacity=".15" />
      </>
    ),
  },
  red_coral: {
    w: 90,
    h: 96,
    art: (
      <>
        <g className="dc-breathe">
          <path
            d="M45 94V60M45 70L30 50M30 50L22 34M30 50L34 30M45 62L60 42M60 42L56 24M60 42L72 30M45 78L66 66M66 66L78 54M45 76L26 68L14 56"
            stroke="#f43f5e"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M45 94V60M45 70L30 50M30 50L22 34M45 62L60 42M60 42L56 24"
            stroke="#fb7185"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
            opacity=".7"
          />
          <g fill="#fda4af">
            <circle cx="22" cy="33" r="3" />
            <circle cx="34" cy="29" r="3" />
            <circle cx="56" cy="23" r="3" />
            <circle cx="72" cy="29" r="3" />
            <circle cx="78" cy="53" r="3" />
            <circle cx="14" cy="55" r="3" />
          </g>
        </g>
        <ellipse cx="45" cy="94" rx="28" ry="3" fill="#000" opacity=".15" />
      </>
    ),
  },
  anemone: {
    w: 90,
    h: 80,
    art: (
      <>
        <ellipse cx="45" cy="76" rx="30" ry="4" fill="#000" opacity=".15" />
        <path d="M22 76C22 60 30 54 45 54C60 54 68 60 68 76Z" fill="#a855f7" />
        <path
          className="dc-tent"
          style={{ animationDelay: "-0.0s", transformOrigin: "26px 56px" }}
          d="M26 58C20 44 32 34 22 20"
          stroke="#f472b6"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-0.2s", transformOrigin: "32px 56px" }}
          d="M32 58C26 44 38 34 32 20"
          stroke="#fb7185"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-0.4s", transformOrigin: "38px 56px" }}
          d="M38 58C32 44 44 34 42 20"
          stroke="#f9a8d4"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-0.6s", transformOrigin: "45px 56px" }}
          d="M45 58C39 44 51 34 41 20"
          stroke="#f472b6"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-0.8s", transformOrigin: "52px 56px" }}
          d="M52 58C46 44 58 34 52 20"
          stroke="#fb7185"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-1.0s", transformOrigin: "58px 56px" }}
          d="M58 58C52 44 64 34 62 20"
          stroke="#f9a8d4"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          className="dc-tent"
          style={{ animationDelay: "-1.2s", transformOrigin: "64px 56px" }}
          d="M64 58C58 44 70 34 60 20"
          stroke="#f472b6"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <g fill="#fde68a">
          <circle cx="26" cy="20" r="2.2" />
          <circle cx="34" cy="22" r="2.2" />
          <circle cx="39" cy="19" r="2.2" />
          <circle cx="45" cy="21" r="2.2" />
          <circle cx="51" cy="19" r="2.2" />
          <circle cx="57" cy="22" r="2.2" />
          <circle cx="64" cy="20" r="2.2" />
        </g>
      </>
    ),
  },
  bubble_stone: {
    w: 60,
    h: 60,
    art: (
      <>
        <ellipse cx="30" cy="57" rx="22" ry="3" fill="#000" opacity=".18" />
        <path d="M8 56C6 44 16 36 30 36C44 36 54 44 52 56Z" fill="#94a3b8" />
        <path
          d="M14 46C18 41 26 39 32 40"
          stroke="#cbd5e1"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="24" cy="48" r="2" fill="#64748b" />
        <circle cx="38" cy="50" r="1.6" fill="#64748b" />
        <circle
          className="dc-rise"
          style={{ animationDelay: "-0s" }}
          cx="28"
          cy="34"
          r="3"
          fill="#e0f2fe"
          fillOpacity=".35"
          stroke="#fff"
          strokeWidth="1"
        />
        <circle
          className="dc-rise"
          style={{ animationDelay: "-0.6s" }}
          cx="32"
          cy="34"
          r="2.2"
          fill="#e0f2fe"
          fillOpacity=".35"
          stroke="#fff"
          strokeWidth="1"
        />
        <circle
          className="dc-rise"
          style={{ animationDelay: "-1.2s" }}
          cx="29"
          cy="34"
          r="1.6"
          fill="#e0f2fe"
          fillOpacity=".35"
          stroke="#fff"
          strokeWidth="1"
        />
        <circle
          className="dc-rise"
          style={{ animationDelay: "-1.8s" }}
          cx="33"
          cy="34"
          r="2.6"
          fill="#e0f2fe"
          fillOpacity=".35"
          stroke="#fff"
          strokeWidth="1"
        />
      </>
    ),
  },
  stone_arch: {
    w: 150,
    h: 100,
    art: (
      <>
        <ellipse cx="75" cy="97" rx="66" ry="4" fill="#000" opacity=".18" />
        <path
          d="M12 98C10 70 18 34 46 20C64 10 92 12 108 24C132 40 140 70 138 98H112C112 72 98 52 76 52C54 52 40 72 40 98Z"
          fill="#78716c"
        />
        <path
          d="M46 20C64 10 92 12 108 24C96 20 78 18 62 24C52 28 46 34 42 40Z"
          fill="#a8a29e"
        />
        <path
          d="M20 80C26 76 32 78 36 84M118 70C124 66 130 70 132 76M60 30C66 28 72 30 76 34"
          stroke="#57534e"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M14 98C16 92 22 88 28 90L30 98Z M120 98C122 90 130 88 136 92L136 98Z"
          fill="#22c55e"
        />
      </>
    ),
  },
  giant_clam: {
    w: 100,
    h: 70,
    art: (
      <>
        <ellipse cx="50" cy="67" rx="40" ry="3.5" fill="#000" opacity=".18" />
        <path d="M12 64C10 50 26 40 50 40C74 40 90 50 88 64Z" fill="#0891b2" />
        <path
          d="M18 62C20 52 32 46 50 46C68 46 80 52 82 62"
          stroke="#67e8f9"
          strokeWidth="2"
          fill="none"
        />
        <circle cx="50" cy="52" r="7" fill="#fff" className="dc-glow" />
        <circle cx="48" cy="50" r="2" fill="#fff" />
        <circle cx="50" cy="52" r="7" fill="url(#dc-pearl)" />
        <g className="dc-lid">
          <path
            d="M12 54C10 30 28 14 50 14C72 14 90 30 88 54C76 46 64 44 50 44C36 44 24 46 12 54Z"
            fill="#06b6d4"
          />
          <path
            d="M24 44C26 30 36 22 50 20M50 20C64 22 74 30 76 44M37 46C38 34 43 26 50 22M63 46C62 34 57 26 50 22"
            stroke="#0e7490"
            strokeWidth="1.6"
            fill="none"
          />
        </g>
        <defs>
          <radialGradient id="dc-pearl" cx=".35" cy=".35">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#e9d5ff" />
          </radialGradient>
        </defs>
      </>
    ),
  },
  treasure_chest: {
    w: 100,
    h: 84,
    art: (
      <>
        <ellipse cx="50" cy="81" rx="42" ry="3.5" fill="#000" opacity=".2" />
        <rect x="14" y="44" width="72" height="36" rx="4" fill="#92400e" />
        <rect x="14" y="44" width="72" height="8" fill="#b45309" />
        <path d="M14 62H86" stroke="#78350f" strokeWidth="2" />
        <rect x="44" y="52" width="12" height="14" rx="2" fill="#fbbf24" />
        <circle cx="50" cy="58" r="2" fill="#78350f" />
        <g className="dc-sparkle" fill="#fde047">
          <circle cx="34" cy="40" r="4" />
          <circle cx="44" cy="38" r="5" />
          <circle cx="56" cy="39" r="4.6" />
          <circle cx="66" cy="41" r="4" />
          <path
            d="M50 26l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"
            fill="#fff"
          />
        </g>
        <g className="dc-lid">
          <path
            d="M14 46C14 30 30 22 50 22C70 22 86 30 86 46Z"
            fill="#b45309"
          />
          <path
            d="M14 46C14 30 30 22 50 22C70 22 86 30 86 46"
            stroke="#fbbf24"
            strokeWidth="3"
            fill="none"
          />
          <path d="M30 26V46M70 26V46" stroke="#fbbf24" strokeWidth="3" />
        </g>
      </>
    ),
  },
  castle: {
    w: 110,
    h: 130,
    art: (
      <>
        <ellipse cx="55" cy="127" rx="48" ry="4" fill="#000" opacity=".2" />
        <rect x="18" y="60" width="74" height="68" fill="#e7e5e4" />
        <rect x="10" y="36" width="24" height="92" fill="#d6d3d1" />
        <rect x="76" y="36" width="24" height="92" fill="#d6d3d1" />
        <rect x="42" y="22" width="26" height="106" fill="#f5f5f4" />
        <path
          d="M10 36h5v-6h4v6h6v-6h4v6h5v4H10ZM76 36h5v-6h4v6h6v-6h4v6h5v4H76ZM42 22h5v-6h4v6h6v-6h4v6h5v4H42Z"
          fill="#a8a29e"
        />
        <path d="M47 128V104C47 96 63 96 63 104V128Z" fill="#44403c" />
        <rect x="18" y="56" width="10" height="14" rx="5" fill="#57534e" />
        <rect x="82" y="56" width="10" height="14" rx="5" fill="#57534e" />
        <rect x="50" y="40" width="10" height="16" rx="5" fill="#57534e" />
        <path d="M55 16V2l12 5-12 5" fill="#ef4444" className="dc-flag" />
        <path d="M55 16V2" stroke="#78716c" strokeWidth="1.6" />
        <path
          d="M18 100C24 94 30 96 32 104M86 96C90 90 96 92 98 98"
          stroke="#22c55e"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  sunken_ship: {
    w: 240,
    h: 120,
    art: (
      <>
        <ellipse cx="120" cy="116" rx="110" ry="5" fill="#000" opacity=".22" />
        <g transform="rotate(-8 120 90)">
          <path d="M14 74H216L196 112H40Z" fill="#78350f" />
          <path d="M14 74H216L212 82H18Z" fill="#92400e" />
          <path d="M40 90H200M46 100H192" stroke="#451a03" strokeWidth="2" />
          <circle cx="70" cy="86" r="4" fill="#1c1917" />
          <circle cx="110" cy="86" r="4" fill="#1c1917" />
          <circle cx="150" cy="86" r="4" fill="#1c1917" />
          <path d="M90 74V14M150 74V30" stroke="#57534e" strokeWidth="5" />
          <path
            d="M92 18C114 22 120 40 112 58L92 56Z"
            fill="#e7e5e4"
            opacity=".75"
          />
          <path
            d="M92 18C104 24 106 38 100 50"
            stroke="#a8a29e"
            strokeWidth="1.4"
            fill="none"
          />
          <path
            d="M150 34C168 38 172 50 166 62L150 60Z"
            fill="#e7e5e4"
            opacity=".6"
          />
          <path d="M196 74L224 60" stroke="#57534e" strokeWidth="4" />
        </g>
        <path
          d="M20 116C24 100 34 96 40 104M200 116C204 100 214 96 222 104"
          stroke="#16a34a"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          className="dc-sway"
        />
      </>
    ),
  },
  crab: {
    w: 70,
    h: 46,
    art: (
      <>
        <ellipse cx="35" cy="44" rx="24" ry="2.6" fill="#000" opacity=".18" />
        <g className="dc-walk">
          <path
            d="M16 34L6 42M20 36L12 44M50 34L60 42M46 36L54 44"
            stroke="#dc2626"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M14 32C14 20 24 16 35 16C46 16 56 20 56 32C56 38 46 40 35 40C24 40 14 38 14 32Z"
          fill="#ef4444"
        />
        <path
          d="M20 24C26 20 34 20 40 21"
          stroke="#fca5a5"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M18 24C10 20 6 12 10 6C14 10 18 10 20 6C22 12 22 18 18 24ZM52 24C60 20 64 12 60 6C56 10 52 10 50 6C48 12 48 18 52 24Z"
          fill="#dc2626"
          className="dc-pinch"
        />
        <path d="M30 17V10M40 17V10" stroke="#7f1d1d" strokeWidth="1.6" />
        <circle cx="30" cy="9" r="3" fill="#fff" />
        <circle cx="40" cy="9" r="3" fill="#fff" />
        <circle cx="30.6" cy="9.4" r="1.6" fill="#111" />
        <circle cx="40.6" cy="9.4" r="1.6" fill="#111" />
      </>
    ),
  },
  clownfish: {
    w: 90,
    h: 50,
    art: (
      <>
        <g className="dc-swim-fish" style={{ animationDelay: "-0s" }}>
          <g transform="translate(24 16) scale(1)">
            <path d="M-12 0C-6-7 6-7 12 0C6 7-6 7-12 0Z" fill="#f97316" />
            <path d="M-12 0L-19-6V6Z" fill="#f97316" />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#fff"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#111"
              strokeWidth=".6"
              fill="none"
            />
            <circle cx="8" cy="-1.4" r="1.4" fill="#111" />
          </g>
        </g>
        <g className="dc-swim-fish" style={{ animationDelay: "-0.5s" }}>
          <g transform="translate(56 22) scale(1.15)">
            <path d="M-12 0C-6-7 6-7 12 0C6 7-6 7-12 0Z" fill="#f97316" />
            <path d="M-12 0L-19-6V6Z" fill="#f97316" />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#fff"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#111"
              strokeWidth=".6"
              fill="none"
            />
            <circle cx="8" cy="-1.4" r="1.4" fill="#111" />
          </g>
        </g>
        <g className="dc-swim-fish" style={{ animationDelay: "-1s" }}>
          <g transform="translate(38 36) scale(0.9)">
            <path d="M-12 0C-6-7 6-7 12 0C6 7-6 7-12 0Z" fill="#f97316" />
            <path d="M-12 0L-19-6V6Z" fill="#f97316" />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#fff"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#111"
              strokeWidth=".6"
              fill="none"
            />
            <circle cx="8" cy="-1.4" r="1.4" fill="#111" />
          </g>
        </g>
        <g className="dc-swim-fish" style={{ animationDelay: "-1.4s" }}>
          <g transform="translate(70 40) scale(0.8)">
            <path d="M-12 0C-6-7 6-7 12 0C6 7-6 7-12 0Z" fill="#f97316" />
            <path d="M-12 0L-19-6V6Z" fill="#f97316" />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#fff"
              strokeWidth="2.2"
              fill="none"
            />
            <path
              d="M-4-5.4C-2-2-2 2-4 5.4M4-6C6-2 6 2 4 6"
              stroke="#111"
              strokeWidth=".6"
              fill="none"
            />
            <circle cx="8" cy="-1.4" r="1.4" fill="#111" />
          </g>
        </g>
      </>
    ),
  },
  seahorse: {
    w: 44,
    h: 80,
    art: (
      <>
        <g className="dc-bob">
          <path
            d="M22 10C30 8 34 14 32 20C30 26 26 28 26 34C26 42 32 46 30 56C28 64 20 66 18 74C24 70 28 72 26 76C20 80 12 76 14 68C16 60 22 58 22 50C22 42 16 40 16 32C16 24 20 20 18 16C14 16 10 14 8 12C12 10 16 10 22 10Z"
            fill="#facc15"
          />
          <path
            d="M18 30C22 32 22 36 20 40M20 44C24 46 24 50 22 54"
            stroke="#ca8a04"
            strokeWidth="1.6"
            fill="none"
          />
          <path
            d="M28 30C34 32 36 38 32 42Z"
            fill="#fde047"
            className="dc-fin"
          />
          <circle cx="24" cy="15" r="2" fill="#111" />
          <path d="M22 8L24 2L26 8" fill="#eab308" />
        </g>
      </>
    ),
  },
  sea_turtle: {
    w: 140,
    h: 90,
    art: (
      <>
        <g className="dc-flap-back">
          <path d="M44 58C34 70 20 78 6 78C16 70 26 60 34 52Z" fill="#15803d" />
        </g>
        <g className="dc-flap">
          <path d="M60 34C48 18 32 8 14 8C24 18 36 30 48 40Z" fill="#16a34a" />
        </g>
        <path
          d="M34 46C34 24 56 14 78 14C100 14 116 28 116 46C116 62 98 70 76 70C52 70 34 62 34 46Z"
          fill="#a16207"
        />
        <path
          d="M52 24L62 36L78 32L92 38L102 28M62 36L60 54L78 60L94 52L92 38M78 32V14M78 60V70"
          stroke="#713f12"
          strokeWidth="2.2"
          fill="none"
        />
        <path
          d="M40 54C46 62 60 68 76 68C94 68 108 62 114 52C108 64 94 72 76 72C58 72 44 66 40 54Z"
          fill="#fde68a"
        />
        <path
          d="M114 40C122 34 134 36 136 44C138 52 128 56 118 52Z"
          fill="#22c55e"
        />
        <circle cx="128" cy="42" r="2.4" fill="#111" />
        <path
          d="M130 48C132 49 134 48 135 46"
          stroke="#14532d"
          strokeWidth="1.2"
          fill="none"
        />
        <path
          d="M100 66C106 76 116 82 126 82C120 76 112 70 106 62Z"
          fill="#15803d"
        />
        <path d="M36 56C30 60 24 60 20 58C26 54 30 52 34 50Z" fill="#15803d" />
      </>
    ),
  },
  jellyfish: {
    w: 70,
    h: 110,
    art: (
      <>
        <g className="dc-drift">
          <g className="dc-bell">
            <path
              d="M8 40C8 18 22 6 35 6C48 6 62 18 62 40C54 36 46 42 35 38C24 42 16 36 8 40Z"
              fill="#c084fc"
              fillOpacity=".7"
            />
            <path
              d="M16 30C18 20 26 14 35 12"
              stroke="#fff"
              strokeWidth="2.4"
              fill="none"
              strokeLinecap="round"
              opacity=".7"
            />
          </g>
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.0s", transformOrigin: "18px 40px" }}
            d="M18 40C12 60 24 76 18 104"
            stroke="#e9d5ff"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            opacity=".85"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.3s", transformOrigin: "26px 40px" }}
            d="M26 40C20 60 32 76 26 104"
            stroke="#e9d5ff"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
            opacity=".85"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.6s", transformOrigin: "35px 40px" }}
            d="M35 40C29 60 41 76 35 104"
            stroke="#e9d5ff"
            strokeWidth="1.8"
            fill="none"
            strokeLinecap="round"
            opacity=".85"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.9s", transformOrigin: "44px 40px" }}
            d="M44 40C38 60 50 76 44 104"
            stroke="#e9d5ff"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
            opacity=".85"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-1.2s", transformOrigin: "52px 40px" }}
            d="M52 40C46 60 58 76 52 104"
            stroke="#e9d5ff"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            opacity=".85"
          />
        </g>
      </>
    ),
  },
  octopus: {
    w: 120,
    h: 100,
    art: (
      <>
        <ellipse cx="60" cy="97" rx="46" ry="3.5" fill="#000" opacity=".2" />
        <g className="dc-color">
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.00s", transformOrigin: "40px 60px" }}
            d="M40 60C32.2 76 19.2 84 14 96C10 92 8 86 12 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.25s", transformOrigin: "48px 60px" }}
            d="M48 60C43.8 76 36.8 84 34 96C30 92 28 86 32 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.50s", transformOrigin: "56px 60px" }}
            d="M56 60C54.8 76 52.8 84 52 96C48 92 46 86 50 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-0.75s", transformOrigin: "64px 60px" }}
            d="M64 60C65.2 76 67.2 84 68 96C72 92 74 86 70 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-1.00s", transformOrigin: "72px 60px" }}
            d="M72 60C76.2 76 83.2 84 86 96C90 92 92 86 88 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            className="dc-tent"
            style={{ animationDelay: "-1.25s", transformOrigin: "80px 60px" }}
            d="M80 60C87.8 76 100.8 84 106 96C110 92 112 86 108 82"
            stroke="#f472b6"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M28 52C26 26 42 10 60 10C78 10 94 26 92 52C92 64 78 70 60 70C42 70 28 64 28 52Z"
            fill="#ec4899"
          />
          <path
            d="M40 26C46 18 54 16 62 16"
            stroke="#fbcfe8"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="48" cy="48" r="6" fill="#fff" />
          <circle cx="72" cy="48" r="6" fill="#fff" />
          <circle cx="49" cy="49" r="3" fill="#111" />
          <circle cx="73" cy="49" r="3" fill="#111" />
          <path
            d="M54 60C58 63 62 63 66 60"
            stroke="#831843"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="40" cy="58" r="3" fill="#f9a8d4" />
          <circle cx="80" cy="58" r="3" fill="#f9a8d4" />
        </g>
      </>
    ),
  },
  manta_ray: {
    w: 200,
    h: 90,
    art: (
      <>
        <g className="dc-wing">
          <path
            d="M100 28C78 26 40 12 4 30C28 46 62 62 94 64Z"
            fill="#1e293b"
          />
        </g>
        <g className="dc-wing-r">
          <path
            d="M100 28C122 26 160 12 196 30C172 46 138 62 106 64Z"
            fill="#334155"
          />
        </g>
        <path
          d="M80 34C80 22 90 18 100 18C110 18 120 22 120 34C120 52 112 66 100 66C88 66 80 52 80 34Z"
          fill="#0f172a"
        />
        <path
          d="M100 66C100 76 102 84 106 90"
          stroke="#0f172a"
          strokeWidth="2.4"
          fill="none"
        />
        <path
          d="M84 20C86 12 88 8 92 6M116 20C114 12 112 8 108 6"
          stroke="#0f172a"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="88" cy="26" r="1.6" fill="#94a3b8" />
        <circle cx="112" cy="26" r="1.6" fill="#94a3b8" />
        <path
          d="M60 34C70 36 80 40 88 44M140 34C130 36 120 40 112 44"
          stroke="#64748b"
          strokeWidth="1.2"
          fill="none"
          opacity=".6"
        />
      </>
    ),
  },
};
