import type { ReactNode } from "react";

/** Wearable art drawn on the pond dolphin (240×130, facing right). `behind`
  is painted before the body, `front` after it, so rings and wings wrap around. */
export interface AccessoryArt {
  behind?: ReactNode;
  front: ReactNode;
}

export const ACCESSORY_ART: Record<string, AccessoryArt> = {
  tidal_crest: {
    front: (
      <g transform="translate(171 36) rotate(15)">
        <path d="M-16 0Q-15-14-5-15L0-28L5-15Q16-14 16 0Z" fill="#126b92" />
        <path
          d="M0-24V-3M-12-8L0-3L12-8"
          fill="none"
          stroke="#9ce9f6"
          strokeWidth="2"
        />
      </g>
    ),
  },
  river_blossom: {
    front: (
      <g transform="translate(171 34) rotate(15)">
        <path
          d="M-16 2Q0-9 16 2"
          fill="none"
          stroke="#2d8262"
          strokeWidth="4"
        />
        <path
          d="M0-3Q-15-6-9-15Q-4-16 0-7Q4-20 10-15Q17-7 0-3Z"
          fill="#adf2c2"
        />
        <circle cy="-5" r="3" fill="#f4d277" />
      </g>
    ),
  },
  rose_crown: {
    front: (
      <g transform="translate(171 36) rotate(15)">
        <path
          d="M-17 0L-18-14L-7-8L0-23L7-8L18-14L17 0Z"
          fill="#bb638d"
          stroke="#ffe1f0"
          strokeWidth="1.5"
        />
        <path d="M0-17L5-10L0-4L-5-10Z" fill="#f8c6dc" />
      </g>
    ),
  },
  comet_crest: {
    front: (
      <g transform="translate(171 36) rotate(15)">
        <path
          d="M-17 0L-11-10L-17-18L1-12L10-28L10-10L20-7L15 0Z"
          fill="#314c9d"
        />
        <path d="M5-23L1-11L-10-9L1-5L3 0L7-8L14-9L7-12Z" fill="#c1f4ff" />
      </g>
    ),
  },
  silver_crest: {
    front: (
      <g transform="translate(171 35) rotate(15)">
        <path
          d="M-17 0Q-20-15-5-18L0-25L5-18Q20-15 17 0Z"
          fill="#69869b"
          stroke="#e7f5fc"
          strokeWidth="1.5"
        />
        <path
          d="M-8-15L0-8L8-15M-8-7L0 0L8-7"
          fill="none"
          stroke="#cfe7f5"
          strokeWidth="2.5"
        />
      </g>
    ),
  },
  polar_crown: {
    front: (
      <g transform="translate(171 35) rotate(15)">
        <path
          d="M-17 0L-18-16L-7-8L0-27L7-8L18-16L17 0Z"
          fill="#162b42"
          stroke="#94e5e5"
          strokeWidth="1.5"
        />
        <path d="M0-20L4-12L0-5L-4-12Z" fill="#c1ffff" />
        <path d="M-15-2H15" stroke="#e1ffff" strokeWidth="2" />
      </g>
    ),
  },
  sailor_cap: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path d="M-15 1C-15-11-8-17 0-17C8-17 15-11 15 1Z" fill="#fff" />
          <path
            d="M5-16.2C11-13.8 15-8 15 1H9C10-6 8.6-12 5-16.2Z"
            fill="#dbe3ee"
          />
          <path
            d="M-17 1.5C-17-2.5-16-4.5-15-4.5H15C16-4.5 17-2.5 17 1.5C6 3.3-6 3.3-17 1.5Z"
            fill="#1e3a8a"
          />
          <path d="M-15-3.2H15" stroke="#fff" strokeWidth=".8" opacity=".6" />
          <circle cx="-2" cy="-10" r="3.3" fill="#fbbf24" />
          <path
            d="M-2-12.2V-7.6M-3.6-9.4C-3.4-8-0.6-8-.4-9.4"
            stroke="#1e3a8a"
            strokeWidth=".9"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  beanie: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path d="M-16 0C-16-14-9-21 0-21C9-21 16-14 16 0Z" fill="#ef4444" />
          <path
            d="M-15.4-9C-8-11.5 8-11.5 15.4-9L15.8-5.6C8-8 -8-8-15.8-5.6Z"
            fill="#fff"
            opacity=".9"
          />
          <path
            d="M4-20.2C11-17.4 16-10.4 16 0H11C11-8 8.6-15 4-20.2Z"
            fill="#000"
            opacity=".12"
          />
          <path
            d="M-17.5 1.5V-4C-6-6.5 6-6.5 17.5-4V1.5C6 3.5-6 3.5-17.5 1.5Z"
            fill="#b91c1c"
          />
          <path
            d="M-13-4.6V2.3M-8.6-5.2V2.8M-4.3-5.5V3M0-5.6V3.1M4.3-5.5V3M8.6-5.2V2.8M13-4.6V2.3"
            stroke="#7f1d1d"
            strokeWidth=".8"
            opacity=".55"
          />
          <circle cx="0" cy="-23" r="5.6" fill="#fff" />
          <circle cx="1.8" cy="-21.6" r="3.2" fill="#e2e8f0" />
        </g>
      </>
    ),
  },
  straw_hat: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <ellipse cx="0" cy="-.5" rx="28" ry="5.6" fill="#d9a441" />
          <ellipse cx="0" cy="-1.6" rx="26" ry="4.2" fill="#ecc06a" />
          <path d="M-12-1C-12-13-7-17 0-17C7-17 12-13 12-1Z" fill="#f3cf7e" />
          <path
            d="M4-16.4C9-14.4 12-9.6 12-1H8C8.4-8 7.2-13 4-16.4Z"
            fill="#c98f2e"
            opacity=".5"
          />
          <path
            d="M-12.2-6.4C-4-8.4 4-8.4 12.2-6.4L12.2-2.4C4-4 -4-4-12.2-2.4Z"
            fill="#dc2626"
          />
          <path
            d="M-24-1.2C-14 1 14 1 24-1.2M-8-12.6C-3-13.6 3-13.6 8-12.6"
            stroke="#b7802a"
            strokeWidth=".7"
            fill="none"
            opacity=".6"
          />
        </g>
      </>
    ),
  },
  bunny_ears: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <g transform="rotate(-18 -6 0)">
            <path d="M-11 1C-14-12-12-29-6-32C0-29 2-12-1 1Z" fill="#e2e8f0" />
            <path
              d="M-8.4-1C-10.4-12-9.4-24-6-27C-2.6-24-2.4-12-3.6-1Z"
              fill="#f5b8cf"
            />
          </g>
          <g transform="rotate(10 5 0)">
            <path d="M0 1C-3-13-1-31 5-34C11-31 13-13 10 1Z" fill="#fff" />
            <path d="M2.6-1C1-13 2-26 5-29C8-26 8.4-13 7.4-1Z" fill="#f9a8d4" />
            <path
              d="M8-31C10.6-28 11.6-20 11-12"
              stroke="#cbd5e1"
              strokeWidth="1"
              fill="none"
            />
          </g>
          <path
            d="M-16.5 2C-10-3.4 10-3.4 16.5 2"
            stroke="#ec4899"
            strokeWidth="3.2"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  chef_hat: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <circle cx="-9" cy="-15" r="8" fill="#fff" />
          <circle cx="9" cy="-15" r="8" fill="#f1f5f9" />
          <circle cx="0" cy="-20" r="9.5" fill="#fff" />
          <path d="M-12-14H12V-5H-12Z" fill="#fff" />
          <path
            d="M4-27C9-25 11-20 10-15"
            stroke="#e2e8f0"
            strokeWidth="1.4"
            fill="none"
          />
          <path
            d="M-13 1.4V-6C-4-7.4 4-7.4 13-6V1.4C4 2.8-4 2.8-13 1.4Z"
            fill="#f8fafc"
          />
          <path
            d="M-13-6C-4-7.4 4-7.4 13-6M-6-6.8V2M0-7V2.4M6-6.8V2"
            stroke="#cbd5e1"
            strokeWidth=".9"
            fill="none"
          />
        </g>
      </>
    ),
  },
  flower_crown: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path
            d="M-17 1C-9-4 9-4 17 1"
            stroke="#15803d"
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M-12-1.4C-14-6-11-8-9-6Z M6-3.6C6-8.4 10-9 11-6.6Z M13 .2C15-3 18-2 18 0Z"
            fill="#22c55e"
          />
          <circle
            cx="-14"
            cy="-4.2"
            r="1.984"
            fill="#f472b6"
            transform="rotate(0 -14 -1)"
          />
          <circle
            cx="-14"
            cy="-4.2"
            r="1.984"
            fill="#f472b6"
            transform="rotate(72 -14 -1)"
          />
          <circle
            cx="-14"
            cy="-4.2"
            r="1.984"
            fill="#f472b6"
            transform="rotate(144 -14 -1)"
          />
          <circle
            cx="-14"
            cy="-4.2"
            r="1.984"
            fill="#f472b6"
            transform="rotate(216 -14 -1)"
          />
          <circle
            cx="-14"
            cy="-4.2"
            r="1.984"
            fill="#f472b6"
            transform="rotate(288 -14 -1)"
          />
          <circle cx="-14" cy="-1" r="1.4400000000000002" fill="#fde047" />
          <circle
            cx="-7"
            cy="-8.2"
            r="2.232"
            fill="#fff"
            transform="rotate(0 -7 -4.6)"
          />
          <circle
            cx="-7"
            cy="-8.2"
            r="2.232"
            fill="#fff"
            transform="rotate(72 -7 -4.6)"
          />
          <circle
            cx="-7"
            cy="-8.2"
            r="2.232"
            fill="#fff"
            transform="rotate(144 -7 -4.6)"
          />
          <circle
            cx="-7"
            cy="-8.2"
            r="2.232"
            fill="#fff"
            transform="rotate(216 -7 -4.6)"
          />
          <circle
            cx="-7"
            cy="-8.2"
            r="2.232"
            fill="#fff"
            transform="rotate(288 -7 -4.6)"
          />
          <circle cx="-7" cy="-4.6" r="1.62" fill="#fde047" />
          <circle
            cx="0"
            cy="-9.6"
            r="2.356"
            fill="#fb7185"
            transform="rotate(0 0 -5.8)"
          />
          <circle
            cx="0"
            cy="-9.6"
            r="2.356"
            fill="#fb7185"
            transform="rotate(72 0 -5.8)"
          />
          <circle
            cx="0"
            cy="-9.6"
            r="2.356"
            fill="#fb7185"
            transform="rotate(144 0 -5.8)"
          />
          <circle
            cx="0"
            cy="-9.6"
            r="2.356"
            fill="#fb7185"
            transform="rotate(216 0 -5.8)"
          />
          <circle
            cx="0"
            cy="-9.6"
            r="2.356"
            fill="#fb7185"
            transform="rotate(288 0 -5.8)"
          />
          <circle cx="0" cy="-5.8" r="1.71" fill="#fde047" />
          <circle
            cx="7"
            cy="-8.0"
            r="2.108"
            fill="#c084fc"
            transform="rotate(0 7 -4.6)"
          />
          <circle
            cx="7"
            cy="-8.0"
            r="2.108"
            fill="#c084fc"
            transform="rotate(72 7 -4.6)"
          />
          <circle
            cx="7"
            cy="-8.0"
            r="2.108"
            fill="#c084fc"
            transform="rotate(144 7 -4.6)"
          />
          <circle
            cx="7"
            cy="-8.0"
            r="2.108"
            fill="#c084fc"
            transform="rotate(216 7 -4.6)"
          />
          <circle
            cx="7"
            cy="-8.0"
            r="2.108"
            fill="#c084fc"
            transform="rotate(288 7 -4.6)"
          />
          <circle cx="7" cy="-4.6" r="1.53" fill="#fde047" />
          <circle
            cx="14"
            cy="-4"
            r="1.8599999999999999"
            fill="#fbbf24"
            transform="rotate(0 14 -1)"
          />
          <circle
            cx="14"
            cy="-4"
            r="1.8599999999999999"
            fill="#fbbf24"
            transform="rotate(72 14 -1)"
          />
          <circle
            cx="14"
            cy="-4"
            r="1.8599999999999999"
            fill="#fbbf24"
            transform="rotate(144 14 -1)"
          />
          <circle
            cx="14"
            cy="-4"
            r="1.8599999999999999"
            fill="#fbbf24"
            transform="rotate(216 14 -1)"
          />
          <circle
            cx="14"
            cy="-4"
            r="1.8599999999999999"
            fill="#fbbf24"
            transform="rotate(288 14 -1)"
          />
          <circle cx="14" cy="-1" r="1.35" fill="#fde047" />
        </g>
      </>
    ),
  },
  grad_cap: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path
            d="M-13 1C-13-6-8-9 0-9C8-9 13-6 13 1C5 2.6-5 2.6-13 1Z"
            fill="#1f2937"
          />
          <path d="M-23-10L1-17.5L24-10L0-3.5Z" fill="#111827" />
          <path
            d="M-23-10L1-17.5L24-10L22.6-9.6L1-16L-21.6-9.6Z"
            fill="#374151"
          />
          <circle cx="1" cy="-10.6" r="1.6" fill="#fbbf24" />
          <path
            d="M1-10.6C8-11 14-10 18-8.6V2"
            stroke="#fbbf24"
            strokeWidth="1.3"
            fill="none"
          />
          <path d="M16.4 1.5H19.6L20.4 7H15.6Z" fill="#f59e0b" />
        </g>
      </>
    ),
  },
  viking_helmet: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path
            d="M-12-8C-20-9-25-18-24-30C-20-22-15-17-9-14Z"
            fill="#fef3c7"
          />
          <path
            d="M-24-30C-22-25-20-22-17-19.6L-20-17C-23-20-24.4-25-24-30Z"
            fill="#d6c08a"
          />
          <path d="M12-8C20-9 25-18 24-30C20-22 15-17 9-14Z" fill="#fffbeb" />
          <path
            d="M24-30C22-25 20-22 17-19.6L20-17C23-20 24.4-25 24-30Z"
            fill="#e4cf98"
          />
          <path d="M-15 1C-15-12-8-18 0-18C8-18 15-12 15 1Z" fill="#94a3b8" />
          <path
            d="M4-17.4C10-15 15-9.6 15 1H10C10-7 8.4-13 4-17.4Z"
            fill="#64748b"
          />
          <path d="M-2.4-18H2.4V1H-2.4Z" fill="#b45309" />
          <path
            d="M-16.4 2V-3.4C-6-5.6 6-5.6 16.4-3.4V2C6 3.8-6 3.8-16.4 2Z"
            fill="#b45309"
          />
          <circle cx="-10" cy="-.8" r="1.1" fill="#fde68a" />
          <circle cx="-3.4" cy="-1.4" r="1.1" fill="#fde68a" />
          <circle cx="3.4" cy="-1.4" r="1.1" fill="#fde68a" />
          <circle cx="10" cy="-.8" r="1.1" fill="#fde68a" />
          <path
            d="M-9-13C-6-15.6-2-16.6 1-16.4"
            stroke="#fff"
            strokeWidth="1.4"
            fill="none"
            opacity=".6"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  wizard_hat: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <path d="M-12-2C-9-14-6-28-12-43C1-37 8-20 12-2Z" fill="#6d28d9" />
          <path
            d="M-12-43C-2-38 5-26 8-12L12-2H7C4-18-2-32-12-43Z"
            fill="#4c1d95"
            opacity=".6"
          />
          <ellipse cx="0" cy="-.6" rx="22" ry="4.6" fill="#4c1d95" />
          <path
            d="M-11.6-6.6C-4-8.4 4-8.4 11.6-6.6L12.2-2.4C4-4-4-4-12.2-2.4Z"
            fill="#fbbf24"
          />
          <path
            d="M-3-22L-1.8-19.4L1-19L-1-17.2L-.6-14.4L-3-15.8L-5.4-14.4L-5-17.2L-7-19L-4.2-19.4Z"
            fill="#fde047"
          />
          <circle cx="4" cy="-12" r="1.2" fill="#fde047" />
          <circle cx="-6" cy="-30" r="1" fill="#fde047" />
          <circle cx="-11.4" cy="-43" r="2" fill="#fde047" />
        </g>
      </>
    ),
  },
  crown: {
    front: (
      <>
        <g transform="translate(171 38.6) rotate(15) scale(1.08)">
          <defs>
            <linearGradient id="pc-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fde68a" />
              <stop offset="1" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <path
            d="M-15 1.4L-16-15L-8.6-7.6L-3-19.4L2.4-7.4L8.6-19L12.6-7.4L17-14.6L15.4 1.4C5 3-5 3-15 1.4Z"
            fill="url(#pc-gold)"
          />
          <path
            d="M-15.4-4C-5-5.6 5-5.6 15.8-4L15.4 1.4C5 3-5 3-15 1.4Z"
            fill="#d97706"
          />
          <circle cx="-16" cy="-15.6" r="1.8" fill="#fde68a" />
          <circle cx="-3" cy="-20" r="2" fill="#fde68a" />
          <circle cx="8.6" cy="-19.6" r="2" fill="#fde68a" />
          <circle cx="17" cy="-15.2" r="1.8" fill="#fde68a" />
          <circle cx="-8" cy="-1.3" r="1.8" fill="#ef4444" />
          <circle cx="0" cy="-1.6" r="2.1" fill="#2563eb" />
          <circle cx="8" cy="-1.3" r="1.8" fill="#10b981" />
          <path
            d="M-11-10L-8.6-7.6M6-10.6L8.6-12"
            stroke="#fff"
            strokeWidth="1.2"
            opacity=".7"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  round_glasses: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-8.6-1.6C-14-2.4-19-3.4-23-5.4"
            stroke="#1f2937"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M8.4 .6H12.2"
            stroke="#1f2937"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12.6-4.6C14.6-3.4 15.4-.4 14.6 3.4"
            stroke="#1f2937"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <circle
            r="8.4"
            fill="#bfdbfe"
            fillOpacity=".35"
            stroke="#1f2937"
            strokeWidth="2.2"
          />
          <path
            d="M-4.6-4.8C-3-6.2-1-6.6 1-6.2"
            stroke="#fff"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            opacity=".9"
          />
        </g>
      </>
    ),
  },
  swim_goggles: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-8.4-1C-16-2-26-1-34 2.6"
            stroke="#0891b2"
            strokeWidth="4.4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M8.4.6H12.6"
            stroke="#0e7490"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <ellipse rx="9.4" ry="7.6" fill="#0e7490" />
          <ellipse rx="7" ry="5.4" fill="#67e8f9" fillOpacity=".55" />
          <path
            d="M-3.6-2.8C-2-3.8 0-4 1.6-3.6"
            stroke="#fff"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  sunglasses: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-8.6-1.6C-14-2.4-19-3.4-23-5.4"
            stroke="#111827"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M8.4 .6H12.2"
            stroke="#111827"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12.6-4.6C14.6-3.4 15.4-.4 14.6 3.4"
            stroke="#111827"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="pc-shade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#475569" />
              <stop offset="1" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <path
            d="M-9.6-5.6H9.6C10-1 8.6 5.6 2 6.6C-4 7.4-9.4 3.6-9.6-5.6Z"
            fill="url(#pc-shade)"
            stroke="#111827"
            strokeWidth="1.6"
          />
          <path
            d="M-6-3.4L-2.4-3.4M4-3L6.6-1"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity=".7"
          />
        </g>
      </>
    ),
  },
  heart_glasses: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-8.6-1.6C-14-2.4-19-3.4-23-5.4"
            stroke="#be185d"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M8.4 .6H12.2"
            stroke="#be185d"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12.6-4.6C14.6-3.4 15.4-.4 14.6 3.4"
            stroke="#be185d"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M0 7.6C-6-2-10.6-2.4-10.2-6.6C-9.6-10.6-3.6-11 0-6.4C3.6-11 9.6-10.6 10.2-6.6C10.6-2.4 6-2 0 7.6Z"
            transform="translate(0 2)"
            fill="#fbcfe8"
            fillOpacity=".65"
            stroke="#db2777"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M-6.4-5.4C-5.4-6.6-3.6-6.8-2.6-6"
            stroke="#fff"
            strokeWidth="1.4"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  star_glasses: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-8.6-1.6C-14-2.4-19-3.4-23-5.4"
            stroke="#d97706"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M8.4 .6H12.2"
            stroke="#d97706"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12.6-4.6C14.6-3.4 15.4-.4 14.6 3.4"
            stroke="#d97706"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M0-10L2.9-3.9L9.5-3.1L4.6 1.4L5.9 8.1L0 4.8L-5.9 8.1L-4.6 1.4L-9.5-3.1L-2.9-3.9Z"
            fill="#fef3c7"
            fillOpacity=".6"
            stroke="#f59e0b"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M-2.6-4.6L-.6-6.6"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  monocle: {
    front: (
      <>
        <g transform="translate(181 53)">
          <path
            d="M-5.6 6.6C-8 14-12 20-18 24"
            stroke="#d4a017"
            strokeWidth="1.2"
            fill="none"
            strokeDasharray="1.6 1.4"
          />
          <circle
            r="8.4"
            fill="#fefce8"
            fillOpacity=".3"
            stroke="#d4a017"
            strokeWidth="2.4"
          />
          <circle r="8.4" fill="none" stroke="#fde68a" strokeWidth=".8" />
          <path
            d="M-4.6-4.8C-3-6.2-1-6.6 1-6.2"
            stroke="#fff"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  bow_tie: {
    front: (
      <>
        <g transform="translate(161 60)">
          <path
            d="M-2 -26C6 -12 6 12 -3 25"
            stroke="#991b1b"
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M0 22L-9 16.6L-8.6 29.6Z" fill="#dc2626" />
          <path d="M0 22L10 18L9.4 30.6Z" fill="#ef4444" />
          <path d="M0 22L-9 16.6L-8.8 21Z" fill="#000" opacity=".15" />
          <rect
            x="-2.6"
            y="19"
            width="5.2"
            height="6.4"
            rx="1.6"
            fill="#b91c1c"
          />
        </g>
      </>
    ),
  },
  bandana: {
    front: (
      <>
        <g transform="translate(161 60)">
          <path
            d="M-2 -26C6 -12 6 12 -3 25"
            stroke="#1d4ed8"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M-6 20L9 21L0 37Z" fill="#2563eb" />
          <path d="M-6 20L9 21L7.6 23.4L-4.6 22.6Z" fill="#1e40af" />
          <g fill="#fff">
            <circle cx="1" cy="26" r="1.1" />
            <circle cx="-1.6" cy="30.4" r="1" />
            <circle cx="3.4" cy="30" r="1" />
            <circle cx="3.6" cy="-6" r="1" />
            <circle cx="4.2" cy="6" r="1" />
            <circle cx="2.4" cy="-16" r="1" />
            <circle cx="2" cy="16" r="1" />
          </g>
        </g>
      </>
    ),
  },
  scarf: {
    front: (
      <>
        <g transform="translate(161 60)">
          <path
            d="M-2 22C-10 28-20 31-31 30L-30 36C-18 37-8 34 1 27Z"
            fill="#f59e0b"
          />
          <path
            d="M-20 31.2L-19.4 37M-25 31L-24.6 36.6"
            stroke="#fff"
            strokeWidth="1.6"
          />
          <path
            d="M-30 30.4L-33 29.6M-30 33L-33.4 33M-30.4 35.6L-33 36.8"
            stroke="#d97706"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M-2 -26C6 -12 6 12 -3 25"
            stroke="#f59e0b"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M1.6-18L5-17M4.2-6L7.8-5.4M4.6 6L8.2 5.2M2.6 17L6 15.6"
            stroke="#fff"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path d="M-4 22C2 22 6 26 5 31C1 30-2 27-4 22Z" fill="#d97706" />
        </g>
      </>
    ),
  },
  medal: {
    front: (
      <>
        <g transform="translate(161 60)">
          <path
            d="M-2 -26C6 -12 6 12 -3 25"
            stroke="#1d4ed8"
            strokeWidth="3.4"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M-3.4 23L-1 31H3.4L5.6 22.4Z" fill="#dc2626" />
          <path d="M-1 31H3.4L1 24Z" fill="#fff" opacity=".5" />
          <circle cx="1.2" cy="36" r="6.4" fill="#f59e0b" />
          <circle cx="1.2" cy="36" r="4.6" fill="#fcd34d" />
          <path
            d="M1.2 32.6L2.2 35H4.6L2.7 36.4L3.4 38.8L1.2 37.4L-1 38.8L-.3 36.4L-2.2 35H.2Z"
            fill="#d97706"
          />
        </g>
      </>
    ),
  },
  pearl_necklace: {
    front: (
      <>
        <g transform="translate(161 60)">
          <g>
            <circle
              cx="-1.6"
              cy="-24"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle cx="-2.3" cy="-24.8" r=".8" fill="#fff" opacity=".9" />
            <circle
              cx="1.6"
              cy="-19"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="0.9000000000000001"
              cy="-19.8"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="3.6"
              cy="-13.6"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="2.9000000000000004"
              cy="-14.4"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="4.6"
              cy="-8"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="3.8999999999999995"
              cy="-8.8"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="5.2"
              cy="-2.4"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle cx="4.5" cy="-3.2" r=".8" fill="#fff" opacity=".9" />
            <circle
              cx="5.2"
              cy="3.2"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="4.5"
              cy="2.4000000000000004"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="4.6"
              cy="8.8"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="3.8999999999999995"
              cy="8.0"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="3.4"
              cy="14.2"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="2.7"
              cy="13.399999999999999"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="1.4"
              cy="19.4"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="0.7"
              cy="18.599999999999998"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
            <circle
              cx="-1.4"
              cy="24"
              r="2.5"
              fill="#f8fafc"
              stroke="#cbd5e1"
              strokeWidth=".5"
            />
            <circle
              cx="-2.0999999999999996"
              cy="23.2"
              r=".8"
              fill="#fff"
              opacity=".9"
            />
          </g>
          <path d="M-.8 26.4L4 26.4L1.6 33Z" fill="#f472b6" />
          <path d="M-.8 26.4L4 26.4L1.6 28.4Z" fill="#fbcfe8" />
        </g>
      </>
    ),
  },
  float_ring: {
    behind: (
      <>
        <path
          d="M101 36A9 31 0 0 0 101 98"
          stroke="#ef4444"
          strokeWidth="7"
          fill="none"
        />
        <path
          d="M101 36A9 31 0 0 0 101 98"
          stroke="#fff"
          strokeWidth="7"
          fill="none"
          strokeDasharray="9 10"
        />
      </>
    ),
    front: (
      <>
        <path
          d="M101 36A9 31 0 0 1 101 98"
          stroke="#ef4444"
          strokeWidth="7"
          fill="none"
        />
        <path
          d="M101 36A9 31 0 0 1 101 98"
          stroke="#fff"
          strokeWidth="7"
          fill="none"
          strokeDasharray="9 10"
          strokeDashoffset="4"
        />
        <path
          d="M104.4 43A9 24 0 0 1 104.4 91"
          stroke="#fff"
          strokeWidth="1.3"
          fill="none"
          opacity=".55"
        />
      </>
    ),
  },
  backpack: {
    front: (
      <>
        <path
          d="M140 36C142.6 52 143.6 66 142 80"
          stroke="#9a3412"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M156 35.2C159 50 159.6 63 157.6 76"
          stroke="#9a3412"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
        <rect x="138.6" y="56" width="5.6" height="4" rx="1" fill="#fbbf24" />
        <rect x="155.6" y="53" width="5.6" height="4" rx="1" fill="#fbbf24" />
        <path
          d="M131 37C130 27 135 21 148 21C161 21 166 27 165 36.4C154 38.6 142 38.8 131 37Z"
          fill="#f97316"
        />
        <path
          d="M131.4 29C134 24 140 21.6 148 21.6C156 21.6 162 24 164.6 29C158 26.6 138 26.6 131.4 29Z"
          fill="#ea580c"
        />
        <rect
          x="141"
          y="29.4"
          width="14"
          height="7.2"
          rx="2.6"
          fill="#fdba74"
        />
        <path d="M141 32.2H155" stroke="#ea580c" strokeWidth=".9" />
        <circle cx="148" cy="27" r="1.5" fill="#fde68a" />
        <path
          d="M134 33C134 29 136 26 139 24.4"
          stroke="#fff"
          strokeWidth="1.4"
          fill="none"
          opacity=".5"
          strokeLinecap="round"
        />
      </>
    ),
  },
  life_vest: {
    front: (
      <>
        <path
          d="M133 36C141 34.6 150 34 158 34.2C162.6 46 163.4 62 160 80C152 83 144 85.4 135 87.4C130 72 129 52 133 36Z"
          fill="#f97316"
        />
        <path
          d="M133 36C136.4 35.4 139.6 35 143 34.8C141.6 52 142 70 143.6 85.6L135 87.4C130 72 129 52 133 36Z"
          fill="#ea580c"
        />
        <path
          d="M150.6 34.4C149.6 50 150 66 151.6 82.4"
          stroke="#fef3c7"
          strokeWidth="2.2"
          fill="none"
        />
        <path
          d="M131 57.6C141 56.6 152 56 162.6 56.2"
          stroke="#1e293b"
          strokeWidth="3.2"
          fill="none"
          strokeLinecap="round"
        />
        <rect
          x="144"
          y="53.2"
          width="6.6"
          height="5.8"
          rx="1.4"
          fill="#e2e8f0"
          stroke="#475569"
          strokeWidth=".8"
        />
        <path
          d="M136 41C135 49 135 57 136 65"
          stroke="#fff"
          strokeWidth="1.5"
          fill="none"
          opacity=".45"
          strokeLinecap="round"
        />
        <path
          d="M156.6 34.2C159 38 160 42 160.4 46"
          stroke="#fdba74"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  hero_cape: {
    front: (
      <>
        <path
          d="M164 33.2C150 30.4 128 28.6 106 28C94 27.6 80 26.6 66 25C74 28.6 80 29 86 27.4C85 32 89 35.4 95 35C94 38.4 95 40.6 97 42.6C100 48 104 53 110 54.6C115 51.4 118 57 124 54.4C130 51.6 133 58 139 55.4C145 52.6 149 57.4 155 54C158.6 52 161.4 52.6 164 50.4Z"
          fill="#dc2626"
        />
        <path
          d="M66 25C74 28.6 80 29 86 27.4C85 32 89 35.4 95 35C88 30.6 78 27.4 66 25Z"
          fill="#fecaca"
          opacity=".55"
        />
        <path
          d="M164 33.2C150 30.4 128 28.6 106 28C122 30 140 31.4 160 35Z"
          fill="#fff"
          opacity=".18"
        />
        <path
          d="M110 54.6C115 51.4 118 57 124 54.4C130 51.6 133 58 139 55.4C145 52.6 149 57.4 155 54C158.6 52 161.4 52.6 164 50.4V48C158 50.6 152 51.4 146 51C138 50.6 128 51.6 120 50.6C115 50.2 111 51.4 108.6 52.6Z"
          fill="#7f1d1d"
          opacity=".45"
        />
        <path
          d="M141 37C135 26 123 18 108 15C114 22 116 32 116 41Z"
          fill="currentColor"
        />
        <path
          d="M118 37.4C132 35.2 147 34.2 160 34.4"
          stroke="#fecaca"
          strokeWidth="1.4"
          fill="none"
          opacity=".7"
          strokeLinecap="round"
        />
        <path
          d="M159 33.6C163 36 165.6 39.6 166.4 44"
          stroke="#b91c1c"
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="162" cy="35.6" r="3.4" fill="#fbbf24" />
        <circle cx="161.3" cy="34.9" r="1.1" fill="#fff" />
      </>
    ),
  },
  angel_wings: {
    behind: (
      <>
        <g transform="translate(158 36) rotate(12) scale(1.25)">
          <path
            d="M0 0C-6-14-18-26-38-32C-36-27-37-24-40-21C-33-20-32-17-36-13C-29-12-28-9-31-5C-22-4-11-2 0 0Z"
            fill="#dbe4f3"
          />
        </g>
      </>
    ),
    front: (
      <>
        <g transform="translate(150 40) scale(1.25)">
          <path
            d="M0 0C-6-14-18-26-38-32C-36-27-37-24-40-21C-33-20-32-17-36-13C-29-12-28-9-31-5C-22-4-11-2 0 0Z"
            fill="#fff"
            stroke="#c7d2fe"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M-6-4C-14-8-22-11-30-12M-5-9C-13-14-21-18-30-20M-4-14C-10-20-17-24-26-27"
            stroke="#c7d2fe"
            strokeWidth="1.1"
            fill="none"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  },
  rocket: {
    front: (
      <>
        <path
          d="M144 31C146 50 147 70 145 86"
          stroke="#334155"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
          opacity=".8"
        />
        <path
          d="M160 30C163 48 163 66 160.6 82"
          stroke="#334155"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
          opacity=".8"
        />
        <g className="pond-flame">
          <path
            d="M137 23C128 20 120 22 112 25C120 27 128 30 137 29Z"
            fill="#fb923c"
          />
          <path
            d="M137 24.4C131 23 126 24 121 25.6C126 26.6 131 28 137 27.6Z"
            fill="#fde047"
          />
        </g>
        <path
          d="M137 21H160C166 21 171 23.4 174 26C171 28.6 166 31 160 31H137Z"
          fill="#e2e8f0"
        />
        <path
          d="M160 21C166 21 171 23.4 174 26C171 28.6 166 31 160 31Z"
          fill="#ef4444"
        />
        <path d="M137 31H160V28.6H137Z" fill="#94a3b8" />
        <circle
          cx="151"
          cy="25.4"
          r="2.6"
          fill="#38bdf8"
          stroke="#475569"
          strokeWidth="1"
        />
        <path d="M141 21L135 15V21ZM141 31L135 37V31Z" fill="#ef4444" />
      </>
    ),
  },
};
