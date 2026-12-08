const SFX_MUTE_STORAGE_KEY = "helix_dictation_sfx_muted";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

export function isSfxMuted(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.sessionStorage.getItem(SFX_MUTE_STORAGE_KEY) === "true"
    );
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SFX_MUTE_STORAGE_KEY, String(muted));
    }
  } catch {
    // Ignore storage unavailability cleanly.
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  durationMs: number,
  options: {
    type?: OscillatorType;
    gainPeak?: number;
    delayMs?: number;
    slideToFreq?: number;
  },
) {
  const { type = "sine", gainPeak = 0.08, delayMs = 0, slideToFreq } = options;

  const startAt = ctx.currentTime + delayMs / 1000;
  const endAt = startAt + durationMs / 1000;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startAt);
  if (slideToFreq) {
    osc.frequency.exponentialRampToValueAtTime(slideToFreq, endAt);
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(endAt + 0.02);
}

function playTone(
  frequency: number,
  durationMs: number,
  options: {
    type?: OscillatorType;
    gainPeak?: number;
    delayMs?: number;
    slideToFreq?: number;
  } = {},
) {
  if (isSfxMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => {
        if (!isSfxMuted()) {
          scheduleTone(ctx, frequency, durationMs, options);
        }
      })
      .catch(() => undefined);
    return;
  }

  scheduleTone(ctx, frequency, durationMs, options);
}

export const gameSfx = {
  warmup() {
    if (isSfxMuted()) return;
    getAudioContext();
  },

  playKeyPop() {
    playTone(540, 55, { type: "triangle", gainPeak: 0.04, slideToFreq: 680 });
  },

  playSuccessChime(combo: number) {
    const semitoneBoost = Math.min(Math.max(combo - 1, 0), 7);
    const rootFreq = 523.25 * Math.pow(2, semitoneBoost / 12);
    playTone(rootFreq, 130, { type: "triangle", gainPeak: 0.08 });
    playTone(rootFreq * 1.25, 160, {
      type: "sine",
      gainPeak: 0.075,
      delayMs: 75,
    });
    if (combo >= 3) {
      playTone(rootFreq * 1.5, 220, {
        type: "triangle",
        gainPeak: 0.085,
        delayMs: 140,
      });
    }
  },

  playErrorBuzz() {
    playTone(210, 140, { type: "sawtooth", gainPeak: 0.04, slideToFreq: 165 });
    playTone(170, 160, {
      type: "triangle",
      gainPeak: 0.045,
      delayMs: 110,
      slideToFreq: 135,
    });
  },

  playPowerupSpark() {
    playTone(660, 90, { type: "sine", gainPeak: 0.06, slideToFreq: 990 });
    playTone(990, 120, { type: "triangle", gainPeak: 0.06, delayMs: 65 });
  },

  playTargetChime() {
    playTone(880, 75, { type: "sine", gainPeak: 0.05, slideToFreq: 1175 });
    playTone(1320, 110, { type: "triangle", gainPeak: 0.045, delayMs: 40 });
  },

  playPhinCheer() {
    playTone(523.25, 120, { type: "sine", gainPeak: 0.08 });
    playTone(659.25, 140, { type: "triangle", gainPeak: 0.08, delayMs: 60 });
    playTone(783.99, 160, { type: "sine", gainPeak: 0.09, delayMs: 120 });
    playTone(1046.5, 240, {
      type: "triangle",
      gainPeak: 0.09,
      delayMs: 180,
      slideToFreq: 1174.66,
    });
  },

  playLaserShot(letterStep = 0) {
    const startFreq = Math.min(1250, 780 + letterStep * 55);
    playTone(startFreq, 70, {
      type: "triangle",
      gainPeak: 0.05,
      slideToFreq: 280,
    });
  },

  playWrongKeyTap() {
    playTone(220, 55, {
      type: "triangle",
      gainPeak: 0.032,
      slideToFreq: 140,
    });
  },

  playHintReveal() {
    playTone(620, 85, {
      type: "sine",
      gainPeak: 0.05,
      slideToFreq: 880,
    });
  },

  playTargetLock() {
    playTone(740, 45, {
      type: "sine",
      gainPeak: 0.035,
      slideToFreq: 920,
    });
  },

  playWordExplosion(combo: number) {
    const rootFreq =
      540 * Math.pow(2, Math.min(Math.max(combo - 1, 0), 7) / 12);
    // Deep bass impact
    playTone(150, 120, { type: "sawtooth", gainPeak: 0.06, slideToFreq: 60 });
    // Bright celebratory harmonic chimes
    playTone(rootFreq, 140, { type: "triangle", gainPeak: 0.08, delayMs: 30 });
    playTone(rootFreq * 1.5, 200, {
      type: "sine",
      gainPeak: 0.07,
      delayMs: 80,
    });
  },

  playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      playTone(freq, index === notes.length - 1 ? 360 : 150, {
        type: "triangle",
        gainPeak: 0.085,
        delayMs: index * 105,
      });
    });
  },

  playDefeatJingle() {
    const notes = [392.0, 349.23, 311.13, 246.94];
    notes.forEach((freq, index) => {
      const isLast = index === notes.length - 1;
      playTone(freq, isLast ? 480 : 190, {
        type: "sawtooth",
        gainPeak: isLast ? 0.095 : 0.075,
        delayMs: index * 145,
        ...(isLast ? { slideToFreq: 185 } : {}),
      });
    });
    playTone(146.83, 460, {
      type: "triangle",
      gainPeak: 0.08,
      delayMs: (notes.length - 1) * 145,
      slideToFreq: 98,
    });
  },
};
