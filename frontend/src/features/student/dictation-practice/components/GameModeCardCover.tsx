import { useState } from "react";

export type GameCoverMode =
  | "word"
  | "sound"
  | "meaning"
  | "meteor"
  | "match"
  | "bridge";

const MODE_IMAGE_PATHS: Partial<Record<GameCoverMode, string>> = {
  // word-shooter.png is the same picture as meteor-quiz.png, so Word Shooter keeps its own drawn cover below.
  sound: "/assets/games/spelling-bee.webp",
  meaning: "/assets/games/meaning-rain.webp",
  meteor: "/assets/games/meteor-quiz.webp",
};

interface GameModeCardCoverProps {
  mode: GameCoverMode;
  imageSrc?: string;
  className?: string;
}

export function GameModeCardCover({
  mode,
  imageSrc,
  className = "",
}: GameModeCardCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = imageSrc ?? MODE_IMAGE_PATHS[mode];

  if (resolvedSrc && !imgFailed) {
    return (
      <div
        className={`relative h-44 w-full overflow-hidden select-none bg-slate-900 ${className}`}
      >
        <img
          src={resolvedSrc}
          alt=""
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative h-44 w-full overflow-hidden select-none ${className}`}
    >
      {mode === "word" ? (
        /* Card 1: Word Shooter (Cosmic Starfighter) */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="wordCosmicBg"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#0b0f19" />
              <stop offset="50%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <radialGradient id="nebulaGlow" cx="60%" cy="40%" r="50%">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </radialGradient>
            <linearGradient
              id="laserBeamGrad"
              x1="0%"
              y1="100%"
              x2="100%"
              y2="0%"
            >
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#e0f2fe" />
            </linearGradient>
          </defs>

          {/* Background */}
          <rect width="400" height="220" fill="url(#wordCosmicBg)" />
          <circle cx="260" cy="90" r="130" fill="url(#nebulaGlow)" />

          {/* Stars */}
          <circle cx="50" cy="30" r="1.5" fill="#ffffff" opacity="0.8" />
          <circle cx="120" cy="60" r="1" fill="#ffffff" opacity="0.6" />
          <circle cx="200" cy="25" r="2" fill="#38bdf8" opacity="0.9" />
          <circle cx="340" cy="45" r="1.5" fill="#ffffff" opacity="0.7" />
          <circle cx="90" cy="140" r="1" fill="#ffffff" opacity="0.5" />
          <circle cx="360" cy="170" r="2" fill="#a855f7" opacity="0.8" />
          <circle cx="280" cy="190" r="1.5" fill="#ffffff" opacity="0.6" />

          {/* Distant Planet */}
          <circle
            cx="320"
            cy="65"
            r="24"
            fill="#312e81"
            stroke="#6366f1"
            strokeWidth="1.5"
          />
          <ellipse
            cx="320"
            cy="65"
            rx="36"
            ry="6"
            stroke="#818cf8"
            strokeWidth="1.5"
            opacity="0.75"
          />

          {/* Laser Beams */}
          <line
            x1="140"
            y1="130"
            x2="280"
            y2="45"
            stroke="url(#laserBeamGrad)"
            strokeWidth="3"
            opacity="0.9"
          />
          <line
            x1="160"
            y1="145"
            x2="240"
            y2="90"
            stroke="url(#laserBeamGrad)"
            strokeWidth="2.5"
            opacity="0.8"
          />
          <line
            x1="170"
            y1="150"
            x2="310"
            y2="105"
            stroke="url(#laserBeamGrad)"
            strokeWidth="2.5"
            opacity="0.85"
          />

          {/* Target Word Floating Crystals */}
          <g transform="translate(275, 35)">
            <rect
              x="0"
              y="0"
              width="34"
              height="26"
              rx="8"
              fill="#4338ca"
              stroke="#818cf8"
              strokeWidth="1.5"
            />
            <text
              x="17"
              y="18"
              fill="#e0e7ff"
              fontSize="13"
              fontWeight="900"
              textAnchor="middle"
            >
              W
            </text>
          </g>
          <g transform="translate(230, 80)">
            <rect
              x="0"
              y="0"
              width="34"
              height="26"
              rx="8"
              fill="#0369a1"
              stroke="#38bdf8"
              strokeWidth="1.5"
            />
            <text
              x="17"
              y="18"
              fill="#e0f2fe"
              fontSize="13"
              fontWeight="900"
              textAnchor="middle"
            >
              O
            </text>
          </g>
          <g transform="translate(300, 95)">
            <rect
              x="0"
              y="0"
              width="34"
              height="26"
              rx="8"
              fill="#6d28d9"
              stroke="#c084fc"
              strokeWidth="1.5"
            />
            <text
              x="17"
              y="18"
              fill="#f5d0fe"
              fontSize="13"
              fontWeight="900"
              textAnchor="middle"
            >
              R
            </text>
          </g>

          {/* Player Starfighter Spaceship */}
          <g transform="translate(80, 110)">
            {/* Thruster Flames */}
            <polygon points="5,48 -15,45 -8,52" fill="#38bdf8" opacity="0.85" />
            <polygon points="5,60 -18,62 -8,68" fill="#38bdf8" opacity="0.85" />
            <polygon points="2,54 -22,55 -5,57" fill="#fde047" opacity="0.95" />

            {/* Wings */}
            <path
              d="M 10 55 L 45 15 L 60 30 L 35 60 Z"
              fill="#1e293b"
              stroke="#38bdf8"
              strokeWidth="2"
            />
            <path
              d="M 10 55 L 45 95 L 60 80 L 35 50 Z"
              fill="#1e293b"
              stroke="#38bdf8"
              strokeWidth="2"
            />

            {/* Fuselage */}
            <polygon
              points="0,55 75,55 50,45 20,48"
              fill="#0f172a"
              stroke="#0ea5e9"
              strokeWidth="2"
            />
            <polygon
              points="0,55 75,55 50,65 20,62"
              fill="#0f172a"
              stroke="#0ea5e9"
              strokeWidth="2"
            />

            {/* Cockpit Canopy */}
            <ellipse
              cx="40"
              cy="55"
              rx="14"
              ry="7"
              fill="#38bdf8"
              stroke="#bae6fd"
              strokeWidth="1.5"
              opacity="0.95"
            />
            <circle cx="44" cy="53" r="3" fill="#ffffff" opacity="0.9" />

            {/* Turret Laser Guns */}
            <rect x="42" y="30" width="18" height="4" rx="2" fill="#fde047" />
            <rect x="42" y="76" width="18" height="4" rx="2" fill="#fde047" />
          </g>
        </svg>
      ) : mode === "sound" ? (
        /* Card 2: Spelling Bee (Sound Shooter) */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="honeyBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#451a03" />
              <stop offset="50%" stopColor="#78350f" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
            <radialGradient id="sunGlow" cx="50%" cy="40%" r="50%">
              <stop offset="0%" stopColor="#fef08a" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#78350f" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Background */}
          <rect width="400" height="220" fill="url(#honeyBg)" />
          <circle cx="200" cy="90" r="140" fill="url(#sunGlow)" />

          {/* Honeycomb grid pattern */}
          <g stroke="#b45309" strokeWidth="1" opacity="0.35">
            <polygon points="50,20 70,30 70,55 50,65 30,55 30,30" />
            <polygon points="90,40 110,50 110,75 90,85 70,75 70,50" />
            <polygon points="130,20 150,30 150,55 130,65 110,55 110,30" />
            <polygon points="290,20 310,30 310,55 290,65 270,55 270,30" />
            <polygon points="330,40 350,50 350,75 330,85 310,75 310,50" />
            <polygon points="370,20 390,30 390,55 370,65 350,55 350,30" />
          </g>

          {/* Sound Speaker with radiating waves */}
          <g transform="translate(165, 55)">
            <path
              d="M 15 25 L 30 25 L 48 10 L 48 60 L 30 45 L 15 45 Z"
              fill="#fbbf24"
              stroke="#fef08a"
              strokeWidth="2"
            />
            {/* Soundwaves */}
            <path
              d="M 58 22 A 18 18 0 0 1 58 48"
              stroke="#fef08a"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M 68 14 A 28 28 0 0 1 68 56"
              stroke="#fef08a"
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path
              d="M 78 6 A 40 40 0 0 1 78 64"
              stroke="#fef08a"
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.6"
            />
          </g>

          {/* Music Notes */}
          <text
            x="120"
            y="55"
            fill="#fef08a"
            fontSize="20"
            fontWeight="900"
            opacity="0.85"
          >
            ♪
          </text>
          <text
            x="270"
            y="45"
            fill="#fef08a"
            fontSize="24"
            fontWeight="900"
            opacity="0.85"
          >
            ♫
          </text>
          <text
            x="100"
            y="95"
            fill="#fde047"
            fontSize="18"
            fontWeight="900"
            opacity="0.75"
          >
            ♩
          </text>

          {/* Friendly Bee Mascot */}
          <g transform="translate(270, 75)">
            {/* Wings */}
            <ellipse
              cx="20"
              cy="-6"
              rx="16"
              ry="10"
              fill="#e0f2fe"
              stroke="#38bdf8"
              strokeWidth="1.5"
              opacity="0.85"
              transform="rotate(-25 20 -6)"
            />
            <ellipse
              cx="38"
              cy="-8"
              rx="14"
              ry="9"
              fill="#e0f2fe"
              stroke="#38bdf8"
              strokeWidth="1.5"
              opacity="0.85"
              transform="rotate(20 38 -8)"
            />

            {/* Bee Body (striped) */}
            <ellipse
              cx="30"
              cy="22"
              rx="26"
              ry="20"
              fill="#facc15"
              stroke="#713f12"
              strokeWidth="2"
            />
            {/* Stripes */}
            <path d="M 22 3 L 22 41" stroke="#713f12" strokeWidth="5" />
            <path d="M 34 3 L 34 41" stroke="#713f12" strokeWidth="5" />

            {/* Eye & Rosy Cheek */}
            <circle cx="44" cy="18" r="4.5" fill="#1e293b" />
            <circle cx="45.5" cy="16.5" r="1.5" fill="#ffffff" />
            <ellipse
              cx="44"
              cy="28"
              rx="4"
              ry="2.5"
              fill="#f87171"
              opacity="0.75"
            />

            {/* Stinger */}
            <polygon points="4,22 -4,22 4,26" fill="#713f12" />

            {/* Cute Headphones */}
            <path
              d="M 22 8 A 16 16 0 0 1 48 8"
              stroke="#0284c7"
              strokeWidth="3.5"
              fill="none"
              strokeLinecap="round"
            />
            <rect x="18" y="6" width="6" height="12" rx="3" fill="#0284c7" />
            <rect x="46" y="6" width="6" height="12" rx="3" fill="#0284c7" />
          </g>

          {/* Letter blank tiles at bottom */}
          <g transform="translate(130, 160)">
            <rect
              x="0"
              y="0"
              width="30"
              height="28"
              rx="6"
              fill="#fef3c7"
              stroke="#d97706"
              strokeWidth="2"
            />
            <text
              x="15"
              y="19"
              fill="#78350f"
              fontSize="14"
              fontWeight="900"
              textAnchor="middle"
            >
              _
            </text>

            <rect
              x="38"
              y="0"
              width="30"
              height="28"
              rx="6"
              fill="#fef3c7"
              stroke="#d97706"
              strokeWidth="2"
            />
            <text
              x="53"
              y="19"
              fill="#78350f"
              fontSize="14"
              fontWeight="900"
              textAnchor="middle"
            >
              _
            </text>

            <rect
              x="76"
              y="0"
              width="30"
              height="28"
              rx="6"
              fill="#fef3c7"
              stroke="#d97706"
              strokeWidth="2"
            />
            <text
              x="91"
              y="19"
              fill="#78350f"
              fontSize="14"
              fontWeight="900"
              textAnchor="middle"
            >
              _
            </text>

            <rect
              x="114"
              y="0"
              width="30"
              height="28"
              rx="6"
              fill="#fef3c7"
              stroke="#d97706"
              strokeWidth="2"
            />
            <text
              x="129"
              y="19"
              fill="#78350f"
              fontSize="14"
              fontWeight="900"
              textAnchor="middle"
            >
              _
            </text>
          </g>
        </svg>
      ) : mode === "meaning" ? (
        /* Card 3: Meaning Rain (Capsule Fall) */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="rainBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#022c22" />
              <stop offset="60%" stopColor="#064e3b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <radialGradient id="pondGlow" cx="50%" cy="80%" r="60%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Background */}
          <rect width="400" height="220" fill="url(#rainBg)" />
          <circle cx="200" cy="180" r="160" fill="url(#pondGlow)" />

          {/* Rain streaks */}
          <g
            stroke="#6ee7b7"
            strokeWidth="1.5"
            opacity="0.4"
            strokeLinecap="round"
          >
            <line x1="40" y1="20" x2="30" y2="55" />
            <line x1="120" y1="10" x2="110" y2="45" />
            <line x1="220" y1="15" x2="210" y2="50" />
            <line x1="330" y1="25" x2="320" y2="60" />
            <line x1="80" y1="70" x2="70" y2="105" />
            <line x1="360" y1="80" x2="350" y2="115" />
          </g>

          {/* Floating Raindrop Meaning Bubbles */}
          <g transform="translate(60, 45)">
            <path
              d="M 22 2 C 34 16 44 28 44 38 A 22 22 0 1 1 0 38 C 0 28 10 16 22 2 Z"
              fill="#065f46"
              stroke="#34d399"
              strokeWidth="2"
            />
            <text
              x="22"
              y="42"
              fill="#d1fae5"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              ca-fe
            </text>
          </g>

          <g transform="translate(175, 25)">
            <path
              d="M 26 2 C 40 18 52 32 52 44 A 26 26 0 1 1 0 44 C 0 32 12 18 26 2 Z"
              fill="#047857"
              stroke="#6ee7b7"
              strokeWidth="2.5"
            />
            <text
              x="26"
              y="48"
              fill="#ffffff"
              fontSize="16"
              fontWeight="900"
              textAnchor="middle"
            >
              ?
            </text>
          </g>

          <g transform="translate(290, 50)">
            <path
              d="M 22 2 C 34 16 44 28 44 38 A 22 22 0 1 1 0 38 C 0 28 10 16 22 2 Z"
              fill="#065f46"
              stroke="#34d399"
              strokeWidth="2"
            />
            <text
              x="22"
              y="42"
              fill="#d1fae5"
              fontSize="11"
              fontWeight="900"
              textAnchor="middle"
            >
              sua
            </text>
          </g>

          {/* Paper Origami Boat on Pond */}
          <g transform="translate(150, 125)">
            {/* Water Ripple Rings */}
            <ellipse
              cx="50"
              cy="55"
              rx="75"
              ry="12"
              stroke="#34d399"
              strokeWidth="1.5"
              opacity="0.6"
            />
            <ellipse
              cx="50"
              cy="55"
              rx="50"
              ry="8"
              stroke="#6ee7b7"
              strokeWidth="1.5"
              opacity="0.8"
            />

            {/* Boat Hull */}
            <polygon
              points="10,40 90,40 75,55 25,55"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth="1.5"
            />
            {/* Boat Sail */}
            <polygon
              points="50,40 50,12 25,35"
              fill="#f1f5f9"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            <polygon
              points="50,40 50,8 75,35"
              fill="#e2e8f0"
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            {/* Red Flag on Mast */}
            <polygon points="50,8 50,2 62,5" fill="#ef4444" />
          </g>
        </svg>
      ) : mode === "meteor" ? (
        /* Card 4: Cyber Plasma Meteor Quiz */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="meteorSunsetBg"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="45%" stopColor="#431407" />
              <stop offset="75%" stopColor="#7c2d12" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
            <linearGradient
              id="meteorFireTail"
              x1="100%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="35%" stopColor="#f59e0b" />
              <stop offset="70%" stopColor="#ea580c" />
              <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Background */}
          <rect width="400" height="220" fill="url(#meteorSunsetBg)" />

          {/* Sunset Horizon Glow */}
          <ellipse
            cx="200"
            cy="220"
            rx="220"
            ry="50"
            fill="#f97316"
            opacity="0.6"
          />

          {/* Silhouette Cityline / Mountain Ridge at Bottom */}
          <polygon
            points="0,220 0,195 40,195 40,185 70,185 85,200 130,200 150,175 180,175 190,205 240,205 260,180 290,180 320,200 370,190 400,205 400,220"
            fill="#0f172a"
          />

          {/* Burning Meteor Plasma Trail */}
          <polygon
            points="340,15 365,5 210,120 180,100"
            fill="url(#meteorFireTail)"
            opacity="0.9"
          />
          <polygon
            points="320,30 340,20 200,125 175,115"
            fill="url(#meteorFireTail)"
            opacity="0.8"
          />

          {/* Massive 3D Cratered Asteroid Rock */}
          <g transform="translate(175, 95)">
            {/* Fiery Core Aura */}
            <circle cx="28" cy="28" r="36" fill="#f97316" opacity="0.4" />
            <circle
              cx="28"
              cy="28"
              r="28"
              fill="#78716c"
              stroke="#ea580c"
              strokeWidth="3"
            />

            {/* Craters */}
            <circle
              cx="18"
              cy="20"
              r="6"
              fill="#44403c"
              stroke="#292524"
              strokeWidth="1.5"
            />
            <circle
              cx="36"
              cy="22"
              r="8"
              fill="#44403c"
              stroke="#292524"
              strokeWidth="1.5"
            />
            <circle
              cx="26"
              cy="38"
              r="5"
              fill="#44403c"
              stroke="#292524"
              strokeWidth="1.5"
            />

            {/* Molten Magma Cracks */}
            <path
              d="M 14 14 Q 22 24 32 18"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M 28 30 Q 36 36 42 28"
              stroke="#f97316"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>

          {/* Ground Laser Cannon Aiming Upwards */}
          <g transform="translate(90, 175)">
            <rect
              x="0"
              y="15"
              width="30"
              height="15"
              rx="3"
              fill="#1e293b"
              stroke="#64748b"
              strokeWidth="1.5"
            />
            <line
              x1="15"
              y1="15"
              x2="35"
              y2="-10"
              stroke="#38bdf8"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx="35" cy="-10" r="5" fill="#fde047" />
            {/* Laser Line towards Meteor */}
            <line
              x1="35"
              y1="-10"
              x2="185"
              y2="105"
              stroke="#38bdf8"
              strokeWidth="2"
              strokeDasharray="6 4"
              opacity="0.85"
            />
          </g>

          {/* Answer Choice Pads at Bottom Right */}
          <g transform="translate(260, 175)">
            <rect
              x="0"
              y="0"
              width="26"
              height="22"
              rx="6"
              fill="#f97316"
              stroke="#fdba74"
              strokeWidth="1.5"
            />
            <text
              x="13"
              y="16"
              fill="#ffffff"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              1
            </text>

            <rect
              x="32"
              y="0"
              width="26"
              height="22"
              rx="6"
              fill="#1e293b"
              stroke="#475569"
              strokeWidth="1.5"
            />
            <text
              x="45"
              y="16"
              fill="#94a3b8"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              2
            </text>

            <rect
              x="64"
              y="0"
              width="26"
              height="22"
              rx="6"
              fill="#1e293b"
              stroke="#475569"
              strokeWidth="1.5"
            />
            <text
              x="77"
              y="16"
              fill="#94a3b8"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              3
            </text>

            <rect
              x="96"
              y="0"
              width="26"
              height="22"
              rx="6"
              fill="#1e293b"
              stroke="#475569"
              strokeWidth="1.5"
            />
            <text
              x="109"
              y="16"
              fill="#94a3b8"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              4
            </text>
          </g>
        </svg>
      ) : mode === "match" ? (
        /* Card 5: Cyber Match Blitz */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="matchBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#042f2e" />
              <stop offset="50%" stopColor="#115e59" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#matchBg)" />

          {/* Linking Neon Beam */}
          <line
            x1="120"
            y1="110"
            x2="280"
            y2="110"
            stroke="#2dd4bf"
            strokeWidth="3"
            strokeDasharray="6 4"
            opacity="0.85"
          />
          <circle
            cx="200"
            cy="110"
            r="16"
            fill="#14b8a6"
            stroke="#99f6e4"
            strokeWidth="2"
            opacity="0.9"
          />
          <text
            x="200"
            y="115"
            fill="#ffffff"
            fontSize="14"
            fontWeight="900"
            textAnchor="middle"
          >
            ⚡
          </text>

          {/* Left Card: English Word */}
          <g transform="translate(60, 70)">
            <rect
              x="0"
              y="0"
              width="90"
              height="75"
              rx="14"
              fill="#0f172a"
              stroke="#2dd4bf"
              strokeWidth="2.5"
            />
            <text
              x="45"
              y="36"
              fill="#2dd4bf"
              fontSize="22"
              fontWeight="900"
              textAnchor="middle"
            >
              ☕
            </text>
            <text
              x="45"
              y="58"
              fill="#ffffff"
              fontSize="13"
              fontWeight="900"
              textAnchor="middle"
            >
              {"Coffee"}
            </text>
          </g>

          {/* Right Card: Vietnamese Meaning */}
          <g transform="translate(250, 70)">
            <rect
              x="0"
              y="0"
              width="90"
              height="75"
              rx="14"
              fill="#0f172a"
              stroke="#2dd4bf"
              strokeWidth="2.5"
            />
            <text
              x="45"
              y="36"
              fill="#2dd4bf"
              fontSize="22"
              fontWeight="900"
              textAnchor="middle"
            >
              🍵
            </text>
            <text
              x="45"
              y="58"
              fill="#ffffff"
              fontSize="13"
              fontWeight="900"
              textAnchor="middle"
            >
              Cafe
            </text>
          </g>
        </svg>
      ) : (
        /* Card 6: Neon Light Bridge Builder */
        <svg
          viewBox="0 0 400 220"
          className="h-full w-full object-cover"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="bridgeBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="60%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="400" height="220" fill="url(#bridgeBg)" />

          {/* Left Cliff */}
          <polygon
            points="0,220 0,110 110,110 90,220"
            fill="#1e293b"
            stroke="#475569"
            strokeWidth="2"
          />
          {/* Right Cliff */}
          <polygon
            points="290,110 400,110 400,220 310,220"
            fill="#1e293b"
            stroke="#475569"
            strokeWidth="2"
          />

          {/* Suspension Rope Cables */}
          <path
            d="M 105 110 Q 200 150 295 110"
            stroke="#f59e0b"
            strokeWidth="3"
            fill="none"
          />
          <path
            d="M 105 90 Q 200 130 295 90"
            stroke="#f59e0b"
            strokeWidth="2"
            fill="none"
            opacity="0.6"
          />

          {/* Bridge Wooden Planks with Word Slots */}
          <g transform="translate(125, 122)">
            <rect
              x="0"
              y="0"
              width="40"
              height="18"
              rx="4"
              fill="#d97706"
              stroke="#fef3c7"
              strokeWidth="1.5"
            />
            <text
              x="20"
              y="13"
              fill="#ffffff"
              fontSize="10"
              fontWeight="900"
              textAnchor="middle"
            >
              I
            </text>
          </g>
          <g transform="translate(175, 130)">
            <rect
              x="0"
              y="0"
              width="50"
              height="18"
              rx="4"
              fill="#d97706"
              stroke="#fef3c7"
              strokeWidth="1.5"
            />
            <text
              x="25"
              y="13"
              fill="#ffffff"
              fontSize="10"
              fontWeight="900"
              textAnchor="middle"
            >
              would
            </text>
          </g>
          <g transform="translate(235, 122)">
            <rect
              x="0"
              y="0"
              width="45"
              height="18"
              rx="4"
              fill="#d97706"
              stroke="#fef3c7"
              strokeWidth="1.5"
            />
            <text
              x="22"
              y="13"
              fill="#ffffff"
              fontSize="10"
              fontWeight="900"
              textAnchor="middle"
            >
              like
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}
