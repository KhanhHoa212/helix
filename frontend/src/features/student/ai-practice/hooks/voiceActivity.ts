/**
 * Small energy-based voice activity detector used by the hands-free speaking mode.
 * Pure logic (no Web Audio) so the turn-taking rules are easy to reason about:
 *
 *   calibrating ──► waiting ──(voice ≥ minSpeechMs)──► speaking
 *                     │                                  │ quiet
 *                     │ noSpeechTimeoutMs                ▼
 *                     ▼                              finishing ──(quiet ≥ silenceMs)──► "end"
 *                 "timeout"                              │ voice again
 *                                                        └──────────► speaking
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

export function silenceMsForLevel(cefrLevel?: string | null): number {
  switch (cefrLevel?.toUpperCase()) {
    case "A1":
      return 2200;
    case "A2":
      return 1800;
    default:
      return 1300;
  }
}

export function createVoiceActivityDetector(config: VoiceActivityConfig) {
  const minSpeechMs = config.minSpeechMs ?? 250;
  const calibrationMs = config.calibrationMs ?? 400;
  const minThreshold = config.minThreshold ?? 9;

  let phase: VoicePhase = "calibrating";
  let elapsedMs = 0;
  let noiseSum = 0;
  let noiseSamples = 0;
  let noiseFloor = 0;
  let threshold = minThreshold;
  let voiceRunMs = 0;
  let quietMs = 0;

  return {
    get phase() {
      return phase;
    },
    get noiseFloor() {
      return noiseFloor;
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
        noiseSum += level;
        noiseSamples += 1;
        if (elapsedMs >= calibrationMs) {
          noiseFloor = noiseSum / Math.max(1, noiseSamples);
          threshold = Math.max(minThreshold, noiseFloor * 1.8 + 4);
          phase = "waiting";
        }
        return null;
      }

      const isVoice = level >= threshold;

      if (phase === "waiting") {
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
