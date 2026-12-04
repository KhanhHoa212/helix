/**
 * Turn-taking for hands-free speaking, driven by how likely each frame is a voice (see speechFeatures
 * and speechModel) instead of by the raw level.
 *
 *   calibrating ──► waiting ──(voice ≥ minSpeechMs)──► speaking
 *                     │                                  │ not voice
 *                     │ noSpeechTimeoutMs                ▼
 *                     ▼                              finishing ──(quiet ≥ silenceMs)──► "end"
 *                 "timeout"                              │ voice again
 *                                                        └──────────► speaking
 *
 * Two checks keep other sounds from ending up as a turn:
 *  - a frame only counts as the learner's voice when it is not much quieter than the learner's usual
 *    level (`referenceDb`, learned from earlier turns, or the level of this turn's own voice until
 *    there is one): somebody talking in the background is normally much quieter at the microphone
 *    than the person sitting at it;
 *  - when a turn ends it is `verified` only if it holds enough voice (`minVoicedMs`, `minVoicedFraction`),
 *    so a door slam, a cough or a burst of typing is dropped instead of being sent as an answer.
 */
import type { VoicePhase } from "./voiceActivity";

export type SpeechTurnEvent = "speech-start" | "end" | "timeout" | null;

export interface SpeechTurnConfig {
  /** Quiet time after speech before the turn is sent. */
  silenceMs: number;
  /** Give up (pause the call) if the learner never starts talking. */
  noSpeechTimeoutMs: number;
  /** The learner's usual speech level (dB, same unit as `levelDb`); null while unknown (the turn's own voice is used then). */
  referenceDb?: number | null;
  /** How far below the reference a frame can be and still count as the learner. */
  gateDb?: number;
  /** Probability above which a quiet frame becomes voice, and below which a voice frame stops being voice. */
  pOn?: number;
  pOff?: number;
  /** Smoothing of the per-frame probability (0 = none, closer to 1 = slower). */
  smoothing?: number;
  /** Voice must last this long to count as the start of speech. */
  minSpeechMs?: number;
  /** A finished turn needs at least this much voice, and this share of the time it was open. */
  minVoicedMs?: number;
  minVoicedFraction?: number;
  /** Frames at the start that only warm up the features and the smoothing. */
  warmupMs?: number;
  /** Which percentile of the voiced levels counts as "how loud this voice is" (0.5 = median). */
  loudPercentile?: number;
}

export const SPEECH_TURN_DEFAULTS = {
  gateDb: 12,
  pOn: 0.5,
  pOff: 0.35,
  smoothing: 0.5,
  minSpeechMs: 250,
  minVoicedMs: 600,
  minVoicedFraction: 0.35,
  warmupMs: 200,
  loudPercentile: 0.8,
} as const;

/**
 * Levels are averaged over this many frames (about a quarter of a second) before they are compared:
 * a voice swings 20 dB and more from one syllable to the next, so a single frame says little about how
 * loud the speaker is.
 */
const LEVEL_WINDOW_FRAMES = 8;
/** Voiced frames (about a quarter of a second) needed before the turn's own level is trusted as the reference. */
const MIN_FRAMES_FOR_OWN_REFERENCE = 8;

export function createSpeechTurnDetector(config: SpeechTurnConfig) {
  const gateDb = config.gateDb ?? SPEECH_TURN_DEFAULTS.gateDb;
  const pOn = config.pOn ?? SPEECH_TURN_DEFAULTS.pOn;
  const pOff = config.pOff ?? SPEECH_TURN_DEFAULTS.pOff;
  const smoothing = config.smoothing ?? SPEECH_TURN_DEFAULTS.smoothing;
  const minSpeechMs = config.minSpeechMs ?? SPEECH_TURN_DEFAULTS.minSpeechMs;
  const minVoicedMs = config.minVoicedMs ?? SPEECH_TURN_DEFAULTS.minVoicedMs;
  const minVoicedFraction = config.minVoicedFraction ?? SPEECH_TURN_DEFAULTS.minVoicedFraction;
  const warmupMs = config.warmupMs ?? SPEECH_TURN_DEFAULTS.warmupMs;
  const referenceDb = config.referenceDb ?? null;
  const loudPercentile = config.loudPercentile ?? SPEECH_TURN_DEFAULTS.loudPercentile;

  let phase: VoicePhase = "calibrating";
  let elapsedMs = 0;
  let smoothed = 0;
  let isVoice = false;
  /** The model's own verdict, before the level check. */
  let soundsLikeVoice = false;
  let voiceRunMs = 0;
  let quietMs = 0;
  let openMs = 0; // time since the turn started, trailing quiet included
  let voicedMs = 0;
  const recentPower: number[] = [];
  /** Levels (dB) of the voiced frames of this turn, kept sorted so the median is cheap. */
  const voicedLevels: number[] = [];
  /** Voiced frames of the run that may still turn into the start of speech. */
  let runLevels: number[] = [];

  const insertSorted = (list: number[], value: number) => {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    list.splice(lo, 0, value);
  };
  /** A high percentile, not the median: the nearest (loudest) voice sets the level, so quieter voices that fill most of the turn cannot drag it down. */
  const loudLevelOf = (sorted: number[]) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * loudPercentile))];
  /** Level that a frame has to come close to: the learner's usual one, else this turn's voice so far. */
  const currentReference = (): number | null => {
    if (referenceDb !== null) return referenceDb;
    const source =
      voicedLevels.length >= MIN_FRAMES_FOR_OWN_REFERENCE
        ? voicedLevels
        : runLevels.length >= MIN_FRAMES_FOR_OWN_REFERENCE
          ? [...runLevels].sort((a, b) => a - b)
          : null;
    return source ? loudLevelOf(source) : null;
  };

  const verifiedNow = () => {
    const activeMs = Math.max(1, openMs - quietMs);
    return voicedMs >= minVoicedMs && voicedMs / activeMs >= minVoicedFraction;
  };

  return {
    get phase() {
      return phase;
    },
    /** 0 → 1 while counting down to auto-send. */
    get silenceProgress() {
      return phase === "finishing" ? Math.min(1, quietMs / config.silenceMs) : 0;
    },
    /** Time spent waiting for the learner to start talking. */
    get waitingMs() {
      return phase === "waiting" ? Math.max(0, elapsedMs - warmupMs) : 0;
    },
    get silenceMs() {
      return config.silenceMs;
    },
    get probability() {
      return smoothed;
    },
    get voicedMs() {
      return voicedMs;
    },
    /** Whether the turn holds enough voice to be worth sending. */
    get verified() {
      return verifiedNow();
    },
    /** Loud-end level (80th percentile) of the voiced frames of this turn (dB), or null before any. */
    get turnLevelDb(): number | null {
      return voicedLevels.length === 0 ? null : loudLevelOf(voicedLevels);
    },

    /** `probability` is the model's output for this frame, `levelDb` its speech-band level. */
    push(probability: number, levelDb: number, dtMs: number): SpeechTurnEvent {
      elapsedMs += dtMs;
      smoothed = smoothing * smoothed + (1 - smoothing) * probability;

      if (phase === "calibrating") {
        if (elapsedMs < warmupMs) return null;
        phase = "waiting";
      }

      recentPower.push(10 ** (levelDb / 10));
      if (recentPower.length > LEVEL_WINDOW_FRAMES) recentPower.shift();
      const heardDb = 10 * Math.log10(recentPower.reduce((a, b) => a + b, 0) / recentPower.length);

      const reference = currentReference();
      const loudEnough = reference === null || heardDb >= reference - gateDb;
      soundsLikeVoice = smoothed >= (soundsLikeVoice ? pOff : pOn);
      isVoice = loudEnough && soundsLikeVoice;

      if (phase === "waiting") {
        voiceRunMs = isVoice ? voiceRunMs + dtMs : 0;
        if (isVoice) runLevels.push(heardDb);
        else runLevels = [];
        if (voiceRunMs >= minSpeechMs) {
          phase = "speaking";
          quietMs = 0;
          voicedMs = voiceRunMs;
          openMs = voiceRunMs;
          for (const level of runLevels) insertSorted(voicedLevels, level);
          runLevels = [];
          return "speech-start";
        }
        if (elapsedMs - warmupMs >= config.noSpeechTimeoutMs) return "timeout";
        return null;
      }

      // speaking / finishing
      openMs += dtMs;
      // Whether the turn holds enough voice does not depend on how loud it is, only on the model.
      if (soundsLikeVoice) voicedMs += dtMs;
      if (isVoice) {
        quietMs = 0;
        phase = "speaking";
        insertSorted(voicedLevels, heardDb);
        return null;
      }

      quietMs += dtMs;
      phase = "finishing";
      return quietMs >= config.silenceMs ? "end" : null;
    },
  };
}
