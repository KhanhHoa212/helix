import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type SVGProps,
} from "react";
import { cn } from "@/shared/utils/cn";

/*
 * Phin drawn the way the dolphin pond draws its dolphins: one body that bends
 * as a single wave (so the tail never comes apart), soft 3D lighting, and
 * Phin's own blue. Kept separate from the pond so public pages stay light.
 */

const FRONT =
  "M92 44.8C108 38.6 140 32.5 162 34C176 35 188 40 196 48C200 52 204 55 210 57C216 58.5 222 60 223 63C222 66 216 67.5 208 68C198 69 190 74 180 79C162 87 132 92.5 106 92.6C100 92.5 93 90.9 84 88.2C80 72 84 56 92 44.8Z";
const REAR =
  "M118 37.7C110 39.4 101 41.9 92 44.8C78 50.2 60 56.4 44 62C38 64 34 65 30 66L30 71C36 72 42 72.5 46 73.5C66 79.5 84 88.5 100 92.2C106 92.8 112 92.4 118 91.8Z";
const BELLY =
  "M209 66.5C199 68.5 190 72.5 180 78.5C162 86.5 132 91.6 110 92C102 92.1 95 91 87 88.9C73 85.2 61 79.6 49 74.8C66 78.6 88 87.6 104 87.6C120 87.6 142 80.5 160 77C178 73.5 194 69.5 209 66.5Z";
const FLUKE =
  "M40 67C30 61 20 53 7 45C11 55 16 62 24 68.5C16 75 11 82 6 93C20 86 30 78 40 72Z";
const FIN = "M141 37C135 26 123 18 108 15C114 22 116 32 116 41Z";
const FLIPPER = "M157 80C151 92 141 100 128 104C136 96 141 88 145 80Z";
const BACK_SHADE =
  "M96 44C108 39 120 37 132 36C150 34.6 168 35 182 39C166 39 150 40 134 42C120 43.6 108 45.4 96 44Z";
const REAR_SHADE = "M118 38C99 42 75 53 44 62C67 56 88 50 118 42Z";
const HIGHLIGHT =
  "M104 44C122 38 146 35 164 37C176 38 186 42 192 47C180 42 168 40 156 40C138 40 120 43 104 48Z";
const GLOSS = "M70 52C100 40 140 34 170 36C182 37 190 41 194 46";
const MOUTH = "M221 64C213 65.6 205 65.2 198.5 62.4";
const MOUTH_OPEN =
  "M221.4 63.6C214 68.6 204.6 68.6 198.4 62.6C205 65.4 214 65.6 221.4 63.6Z";

const BODY = "var(--blue-500)";
const DARK = "var(--blue-600)";
const BELLY_COLOR = "#dff1fd";

/* Every bent path moves with the same wave: still ahead of x=118, strongest at the tail. */
const PATHS = new Map<string, { cmd: string; pts: number[] }[]>();
function parse(d: string) {
  let segs = PATHS.get(d);
  if (!segs) {
    segs = (d.match(/[MCLZ][^MCLZ]*/g) ?? []).map((part) => ({
      cmd: part[0],
      pts: (part.slice(1).match(/-?\d*\.?\d+/g) ?? []).map(Number),
    }));
    PATHS.set(d, segs);
  }
  return segs;
}
const bendAt = (x: number, phase: number, amp: number) => {
  const u = Math.max(0, (118 - x) / 110);
  return amp * u * u * Math.sin(phase - 2.4 * u);
};
const bend = (d: string, phase: number, amp: number) =>
  parse(d)
    .map(({ cmd, pts }) => {
      const out: number[] = [];
      for (let i = 0; i + 1 < pts.length; i += 2)
        out.push(pts[i], +(pts[i + 1] + bendAt(pts[i], phase, amp)).toFixed(2));
      return cmd + out.join(" ");
    })
    .join("");

export function PhinSwimmer({
  width = 240,
  mood = "happy",
  swim = true,
  tempo = 1,
  lit = true,
  className,
  style,
  title,
}: {
  width?: number;
  mood?: "happy" | "excited";
  swim?: boolean;
  /** Tail beats per second. */
  tempo?: number;
  lit?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const speed = useRef(tempo);
  useEffect(() => {
    speed.current = tempo;
  }, [tempo]);

  useEffect(() => {
    const el = svg.current;
    if (
      !swim ||
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const nodes = Array.from(
      el.querySelectorAll<SVGPathElement>("[data-bend]"),
    ).map((node) => ({
      node,
      d: node.getAttribute("data-bend")!,
    }));
    let phase = Math.random() * 6;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      phase += dt * speed.current * Math.PI * 2;
      const amp = 7 + Math.min(speed.current, 2.5) * 2.4;
      for (const n of nodes) n.node.setAttribute("d", bend(n.d, phase, amp));
    };
    const loop = (now: number) => {
      step(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    // Embedded previews can pause animation frames; keep the tail moving anyway.
    const watchdog = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden && now - last > 120) step(now);
    }, 60);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(watchdog);
    };
  }, [swim]);

  const bent = (d: string, props: SVGProps<SVGPathElement>) => (
    <path d={d} data-bend={d} {...props} />
  );
  const excited = mood === "excited";

  return (
    <svg
      ref={svg}
      viewBox="0 -14 240 144"
      width={width}
      height={(width * 144) / 240}
      overflow="visible"
      className={cn("phin-swimmer", className)}
      style={style}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient
          id={`${uid}g`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="34"
          x2="0"
          y2="93"
        >
          <stop offset="0" stopColor={DARK} />
          <stop offset=".42" stopColor={BODY} />
          <stop offset="1" stopColor={BODY} />
        </linearGradient>
        <linearGradient id={`${uid}d`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={DARK} />
          <stop offset="1" stopColor={BODY} />
        </linearGradient>
        <linearGradient
          id={`${uid}b`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="66"
          x2="0"
          y2="86"
        >
          <stop offset="0" stopColor={BELLY_COLOR} stopOpacity=".15" />
          <stop offset=".55" stopColor={BELLY_COLOR} />
        </linearGradient>
        <linearGradient
          id={`${uid}o`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="58"
          x2="0"
          y2="93"
        >
          <stop offset="0" stopColor="#0b1a2e" stopOpacity="0" />
          <stop offset="1" stopColor="#0b1a2e" stopOpacity=".36" />
        </linearGradient>
        <radialGradient
          id={`${uid}m`}
          cx="176"
          cy="44"
          r="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#fff" stopOpacity=".35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${uid}c`}>
          {bent(REAR, {})}
          {bent(FRONT, {})}
        </clipPath>
        <filter id={`${uid}s`} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
        {lit && (
          <filter
            id={`${uid}l`}
            x="-10%"
            y="-20%"
            width="120%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceAlpha" stdDeviation="4" result="h" />
            <feSpecularLighting
              in="h"
              surfaceScale="5"
              specularConstant=".8"
              specularExponent="26"
              lightingColor="#ffffff"
              result="spec"
            >
              <feDistantLight azimuth="235" elevation="58" />
            </feSpecularLighting>
            <feComposite
              in="spec"
              in2="SourceAlpha"
              operator="in"
              result="specIn"
            />
            <feDiffuseLighting
              in="h"
              surfaceScale="4"
              diffuseConstant="1"
              lightingColor="#ffffff"
              result="diff"
            >
              <feDistantLight azimuth="235" elevation="50" />
            </feDiffuseLighting>
            <feComposite
              in="SourceGraphic"
              in2="diff"
              operator="arithmetic"
              k1="1"
              k2="0"
              k3="0"
              k4="0"
              result="shaded"
            />
            <feComposite
              in="shaded"
              in2="SourceGraphic"
              operator="arithmetic"
              k1="0"
              k2=".5"
              k3=".5"
              k4="0"
              result="mix"
            />
            <feComposite
              in="mix"
              in2="SourceAlpha"
              operator="in"
              result="mixIn"
            />
            <feComposite
              in="specIn"
              in2="mixIn"
              operator="arithmetic"
              k1="0"
              k2=".45"
              k3="1"
              k4="0"
            />
          </filter>
        )}
      </defs>
      <g filter={lit ? `url(#${uid}l)` : undefined}>
        {bent(FLUKE, { fill: `url(#${uid}d)` })}
        {bent(REAR, { fill: `url(#${uid}g)` })}
        {bent(REAR_SHADE, { fill: DARK, opacity: 0.3 })}
        <path d={FIN} fill={`url(#${uid}d)`} />
        {bent(FRONT, { fill: `url(#${uid}g)` })}
        <rect
          x="0"
          y="30"
          width="240"
          height="70"
          fill={`url(#${uid}o)`}
          clipPath={`url(#${uid}c)`}
        />
        {bent(BELLY, { fill: `url(#${uid}b)` })}
        <path d={BACK_SHADE} fill={DARK} opacity=".25" />
        <path d={FRONT} fill={`url(#${uid}m)`} />
        <path d={HIGHLIGHT} fill="#fff" opacity=".18" />
        {bent(GLOSS, {
          stroke: "#fff",
          strokeWidth: 3,
          fill: "none",
          opacity: 0.4,
          strokeLinecap: "round",
          filter: `url(#${uid}s)`,
        })}
        <path
          d="M195.6 48.6C199 53.4 202.6 56.4 207 57.8"
          stroke={DARK}
          strokeWidth="1.1"
          fill="none"
          opacity=".45"
          strokeLinecap="round"
        />
        <ellipse
          cx="167"
          cy="35.2"
          rx="2.2"
          ry=".9"
          fill={DARK}
          opacity=".55"
        />
        <path
          className="phin-swimmer__flipper"
          d={FLIPPER}
          fill={`url(#${uid}d)`}
        />
        {excited ? (
          <path d={MOUTH_OPEN} fill="#0b2545" />
        ) : (
          <path
            d={MOUTH}
            fill="none"
            stroke="#0b2545"
            strokeOpacity=".8"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
        <ellipse
          cx="190"
          cy="63"
          rx="4.4"
          ry="2.5"
          fill="#ffb199"
          opacity=".55"
        />
        <g className="phin-swimmer__eye">
          <circle cx="181" cy="53" r="6.6" fill={DARK} opacity=".35" />
          <circle cx="181" cy="53" r={excited ? 5.8 : 5.3} fill="#0b1a2e" />
          <circle cx="183" cy="51" r="1.9" fill="#fff" />
          <circle cx="179.4" cy="55" r=".8" fill="#fff" opacity=".7" />
        </g>
        {excited && (
          <g fill="#ffd166">
            <path
              className="phin-swimmer__twinkle"
              d="M200 28l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
            />
            <path
              className="phin-swimmer__twinkle"
              style={{ animationDelay: ".6s" }}
              d="M214 40l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z"
            />
          </g>
        )}
      </g>
      <style>{PHIN_SWIMMER_CSS}</style>
    </svg>
  );
}

const PHIN_SWIMMER_CSS = `
.phin-swimmer .phin-swimmer__flipper{transform-origin:150px 81px}
.phin-swimmer .phin-swimmer__eye{transform-origin:181px 53px}
.phin-swimmer .phin-swimmer__twinkle{transform-box:fill-box;transform-origin:center}
@media (prefers-reduced-motion:no-preference){
  .phin-swimmer .phin-swimmer__flipper{animation:phin-paddle 1.8s ease-in-out infinite}
  .phin-swimmer .phin-swimmer__eye{animation:phin-swimmer-blink 4.6s infinite}
  .phin-swimmer .phin-swimmer__twinkle{animation:phin-swimmer-twinkle 1.8s ease-in-out infinite}
}
@keyframes phin-paddle{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(12deg)}}
@keyframes phin-swimmer-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes phin-swimmer-twinkle{0%,100%{opacity:.25;transform:scale(.7)}50%{opacity:1;transform:scale(1.2)}}
`;
