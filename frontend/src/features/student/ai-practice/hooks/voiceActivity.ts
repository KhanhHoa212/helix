/**
 * Small energy-based voice activity detector used by the hands-free speaking mode.
 * Pure logic (no Web Audio) so the turn-taking rules are easy to reason about:
 *
 *   calibrating ──► waiting ──(voice ≥ minSpeechMs)──► speaking
 *                     │                                  │ quiet
 *                     │ noSpeechTimeoutMs                ▼
 *                     ▼                              finishing ──(quiet ≥ silenceMs)──► "end"
 *                 "timeout"                              │ voice again
 *                                                        └──────────► speaking (a pause, remembered)
 */

export type VoicePhase = "calibrating" | "waiting" | "speaking" | "finishing";

export type VoiceActivityEvent = "speech-start" | "end" | "timeout" | null;

export interface VoiceActivityConfig {
  /** Quiet time after speech before the turn is sent. */
  silenceMs: number;
  /** Give up (pause the call) if the learner never starts talking. */
  noSpeechTimeoutMs: number;
  /** Voice must last this long to count as speech (ignores clicks / coughs). */
  minSpeechMs?: number;
  /** Time spent measuring room noise before listening. */
  calibrationMs?: number;
  /** Lowest level (0–255 frequency average) treated as voice, whatever the room noise. */
  minThreshold?: number;
}

/** Noise floor above which hands-free detection gets unreliable. */
export const NOISY_ROOM_FLOOR = 22;

/** Never wait longer than this before sending, however long the learner's pauses are. */
export const MAX_SILENCE_MS = 3500;

/** A quiet gap shorter than this is part of a word, not a pause. */
const MIN_PAUSE_MS = 300;

/**
 * Quiet time before a hands-free turn is sent. Vietnamese learners often stop mid-sentence to
 * find the next English word (1.5–3 s is common up to B1), so the wait is longer than a native
 * conversation would need; `adaptiveSilenceMs` lengthens it further for learners who pause more.
 */
export function silenceMsForLevel(cefrLevel?: string | null): number {
  switch (cefrLevel?.toUpperCase()) {
    case "A1":
      return 2500;
    case "A2":
      return 2200;
    case "B1":
      return 1800;
    default:
      return 1500;
  }
}

/**
 * The learner's own rhythm: wait a little longer than nine in ten of their recent mid-sentence
 * pauses, never less than the level's wait and never more than MAX_SILENCE_MS. Needs a few
 * pauses before it moves away from the level's wait.
 */
export function adaptiveSilenceMs(baseMs: number, recentPausesMs: readonly number[]): number {
  if (recentPausesMs.length < 5) return baseMs;
  const sorted = [...recentPausesMs].sort((a, b) => a - b);
  const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
  return Math.min(MAX_SILENCE_MS, Math.max(baseMs, Math.round(p90 + 400)));
}

export function createVoiceActivityDetector(config: VoiceActivityConfig) {
  const minSpeechMs = config.minSpeechMs ?? 250;
  const calibrationMs = config.calibrationMs ?? 400;
  const minThreshold = config.minThreshold ?? 9;

  let phase: VoicePhase = "calibrating";
  let elapsedMs = 0;
  const calibration: number[] = [];
  let noiseFloor = 0;
  let threshold = minThreshold;
  let voiceRunMs = 0;
  let quietMs = 0;
  const pauses: number[] = [];

  const setFloor = (floor: number) => {
    noiseFloor = floor;
    threshold = Math.max(minThreshold, noiseFloor * 1.8 + 4);
  };

  return {
    get phase() {
      return phase;
    },
    get noiseFloor() {
      return noiseFloor;
    },
    /** Mid-sentence pauses of this turn (quiet gaps that ended with the learner talking again). */
    get pauses(): readonly number[] {
      return pauses;
    },
    /** 0 → 1 while counting down to auto-send. */
    get silenceProgress() {
      return phase === "finishing" ? Math.min(1, quietMs / config.silenceMs) : 0;
    },
    /** Time spent waiting for the learner to start talking. */
    get waitingMs() {
      return phase === "waiting" ? Math.max(0, elapsedMs - calibrationMs) : 0;
    },

    push(level: number, dtMs: number): VoiceActivityEvent {
      elapsedMs += dtMs;

      if (phase === "calibrating") {
        calibration.push(level);
        if (elapsedMs >= calibrationMs) {
          // The mic opens just after the AI voice stops, so the first samples can still carry its
          // echo: the quieter half of the samples is the room.
          const sorted = [...calibration].sort((a, b) => a - b);
          const quiet = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
          setFloor(quiet.reduce((sum, v) => sum + v, 0) / quiet.length);
          phase = "waiting";
        }
        return null;
      }

      const isVoice = level >= threshold;

      if (phase === "waiting") {
        // A floor measured on a fading echo is too high: follow the room down while nobody talks.
        if (!isVoice && level < noiseFloor) setFloor(noiseFloor * 0.8 + level * 0.2);
        voiceRunMs = isVoice ? voiceRunMs + dtMs : 0;
        if (voiceRunMs >= minSpeechMs) {
          phase = "speaking";
          quietMs = 0;
          return "speech-start";
        }
        if (elapsedMs - calibrationMs >= config.noSpeechTimeoutMs) {
          return "timeout";
        }
        return null;
      }

      // speaking / finishing
      if (isVoice) {
        if (phase === "finishing" && quietMs >= MIN_PAUSE_MS) pauses.push(quietMs);
        quietMs = 0;
        phase = "speaking";
        return null;
      }

      quietMs += dtMs;
      phase = "finishing";
      return quietMs >= config.silenceMs ? "end" : null;
    },
  };
}
