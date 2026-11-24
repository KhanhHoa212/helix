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
 *
 * Two guards keep a turn from being lost or stuck:
 * - Calibration that heard the learner (they answered as the mic opened) is capped by the previous
 *   turn's floor, and once the floor falls far below it the missed speech is found by looking back.
 * - "Voice" that stays flat for STEADY_NOISE_MS is steady noise (fan, air conditioner) and becomes
 *   the new floor, so it neither starts a turn nor keeps one from ending. A learner's long "uhhh"
 *   is flat too, so the window is longer than a filled pause, and after the learner has spoken a
 *   flat sound only counts as noise when it is clearly quieter than their own voice.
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
  /**
   * Room noise measured on the previous turn (same open mic, same room). A calibration far above it
   * heard the learner, not the room, and is capped.
   */
  previousFloor?: number | null;
}

/** Noise floor above which hands-free detection gets unreliable. */
export const NOISY_ROOM_FLOOR = 22;

/** Never wait longer than this before sending, however long the learner's pauses are. */
export const MAX_SILENCE_MS = 3500;

/** A quiet gap shorter than this is part of a word, not a pause. */
const MIN_PAUSE_MS = 300;

/**
 * Speech rises and falls with every syllable and gap; a fan, air conditioner or traffic hum does not.
 * A "voice" level that stays inside a narrow band this long is steady noise. Longer than a learner's
 * filled pause ("uhhh…", "sooo…" are as flat as a fan but rarely last 3 s): at 2 s a hesitation ended
 * the turn mid-sentence, or was taken for the room and hid the answer that followed.
 */
export const STEADY_NOISE_MS = 4000;
/** Width of that band: the larger of an absolute step and a share of the level. */
const STEADY_RANGE_MIN = 2;
const STEADY_RANGE_SHARE = 0.12;
/**
 * Once the learner has spoken, a flat sound is noise only at or below this share of their voice
 * (median of their voiced levels): a fan is quieter than someone talking into the mic, while a
 * flat sound as loud as the learner is most likely the learner, so the turn stays open.
 */
const STEADY_QUIETER_SHARE = 0.8;
/** Samples kept per turn for that comparison (the recorder caps a turn at 60 s = 600 ticks). */
const MAX_SPEAKING_SAMPLES = 1200;

/**
 * A calibration may sit at most this far above the previous turn's floor (×1.5 + 3): the mic stays
 * open in the same room, so a much higher value means the learner was already talking.
 */
const previousFloorCap = (floor: number) => floor * 1.5 + 3;

/** The floor fell to this share of what calibration measured: calibration heard speech, not the room. */
const CONTAMINATED_FLOOR_SHARE = 0.6;

/** …and by at least this much: a floor that settles a little lower after an echo tail is not it. */
const CONTAMINATED_MIN_DROP = 8;

/** Levels kept for looking back at a contaminated calibration (≈ the no-speech timeout at 100 ms). */
const MAX_HISTORY = 300;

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

interface Sample {
  level: number;
  dtMs: number;
}

interface SpeakingSample extends Sample {
  /** Counted as voice when it was heard (at or above the threshold of that moment). */
  voiced: boolean;
}

/** What a flat stretch of "voice" turned out to be. */
type FlatSound =
  /** Nothing but this flat sound since speech started: a fan that came on while waiting. */
  | "noise-only"
  /** The learner spoke, and this flat sound is clearly quieter than their voice: noise after it. */
  | "noise-after-speech"
  /** As loud as the learner's own voice: most likely them (a long "uhhh"), so keep listening. */
  | "learner";

export function createVoiceActivityDetector(config: VoiceActivityConfig) {
  const minSpeechMs = config.minSpeechMs ?? 250;
  const calibrationMs = config.calibrationMs ?? 400;
  const minThreshold = config.minThreshold ?? 9;

  let phase: VoicePhase = "calibrating";
  let elapsedMs = 0;
  const calibration: number[] = [];
  let noiseFloor = 0;
  /** What calibration measured, before any cap; 0 once it no longer matters. */
  let measuredFloor = 0;
  let threshold = minThreshold;
  let voiceRunMs = 0;
  let quietMs = 0;
  const pauses: number[] = [];
  /** Every level after calibration until speech starts. */
  const history: Sample[] = [];
  /** Every level since speech started (steady-noise check). */
  const speaking: SpeakingSample[] = [];

  const setFloor = (floor: number) => {
    noiseFloor = floor;
    threshold = Math.max(minThreshold, noiseFloor * 1.8 + 4);
  };

  /**
   * Speech the threshold missed because calibration measured the learner's voice: the latest run of
   * at least minSpeechMs above the (now lower) threshold. Returns the quiet time since it ended.
   */
  const findMissedSpeech = (): number | null => {
    let i = history.length - 1;
    let quietAfter = 0;
    for (; i >= 0 && history[i].level < threshold; i--) quietAfter += history[i].dtMs;
    let runMs = 0;
    for (; i >= 0; i--) {
      if (history[i].level < threshold) {
        runMs = 0;
        continue;
      }
      runMs += history[i].dtMs;
      if (runMs >= minSpeechMs) return quietAfter;
    }
    return null;
  };

  /**
   * When the last STEADY_NOISE_MS of levels stayed inside a narrow band, says what that flat sound
   * was (see FlatSound) and its mean level; null while the level keeps moving.
   */
  const judgeFlatSound = (): { kind: FlatSound; level: number } | null => {
    let start = speaking.length;
    let span = 0;
    while (start > 0 && span < STEADY_NOISE_MS) span += speaking[--start].dtMs;
    if (span < STEADY_NOISE_MS) return null;

    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (let i = start; i < speaking.length; i++) {
      sum += speaking[i].level;
      min = Math.min(min, speaking[i].level);
      max = Math.max(max, speaking[i].level);
    }
    const level = sum / (speaking.length - start);
    const band = Math.max(STEADY_RANGE_MIN, level * STEADY_RANGE_SHARE);
    if (max - min > band) return null;

    // The learner's voice before this stretch: voiced levels that are not this same flat sound
    // (a fan that caused a false start before the learner spoke is left out).
    const voice: number[] = [];
    let voiceMs = 0;
    for (let i = 0; i < start; i++) {
      if (speaking[i].voiced && Math.abs(speaking[i].level - level) > band) {
        voice.push(speaking[i].level);
        voiceMs += speaking[i].dtMs;
      }
    }
    if (voiceMs < minSpeechMs) return { kind: "noise-only", level };

    voice.sort((a, b) => a - b);
    const voiceLevel = voice[Math.floor(voice.length / 2)];
    return {
      kind: level <= voiceLevel * STEADY_QUIETER_SHARE ? "noise-after-speech" : "learner",
      level,
    };
  };

  return {
    get phase() {
      return phase;
    },
    get noiseFloor() {
      return noiseFloor;
    },
    /** Level at or above which a tick counts as voice. */
    get threshold() {
      return threshold;
    },
    /** Quiet time after speech before this turn is sent. */
    get silenceMs() {
      return config.silenceMs;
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
        // Not kept in `history`: these samples may be the AI voice's echo, which must never be
        // mistaken for the learner when looking back.
        calibration.push(level);
        if (elapsedMs >= calibrationMs) {
          // The mic opens just after the AI voice stops, so the first samples can still carry its
          // echo: the quieter half of the samples is the room.
          const sorted = [...calibration].sort((a, b) => a - b);
          const quiet = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
          measuredFloor = quiet.reduce((sum, v) => sum + v, 0) / quiet.length;
          const previous = config.previousFloor;
          setFloor(
            previous != null && previous >= 0
              ? Math.min(measuredFloor, previousFloorCap(previous))
              : measuredFloor,
          );
          phase = "waiting";
        }
        return null;
      }

      const isVoice = level >= threshold;

      if (phase === "waiting") {
        if (history.length >= MAX_HISTORY) history.shift();
        history.push({ level, dtMs });

        // A floor measured on a fading echo is too high: follow the room down while nobody talks.
        if (!isVoice && level < noiseFloor) setFloor(noiseFloor * 0.8 + level * 0.2);

        // The floor is far below what calibration measured: the learner was already talking when
        // the mic opened, and that speech never crossed the inflated threshold. Look back for it.
        if (
          measuredFloor > 0 &&
          noiseFloor <= measuredFloor * CONTAMINATED_FLOOR_SHARE &&
          measuredFloor - noiseFloor >= CONTAMINATED_MIN_DROP
        ) {
          const quietSince = findMissedSpeech();
          if (quietSince !== null) {
            measuredFloor = 0;
            history.length = 0;
            speaking.length = 0;
            voiceRunMs = 0;
            quietMs = quietSince;
            phase = quietMs > 0 ? "finishing" : "speaking";
            return quietMs >= config.silenceMs ? "end" : "speech-start";
          }
        }

        voiceRunMs = isVoice ? voiceRunMs + dtMs : 0;
        if (voiceRunMs >= minSpeechMs) {
          phase = "speaking";
          quietMs = 0;
          speaking.length = 0;
          history.length = 0;
          return "speech-start";
        }
        if (elapsedMs - calibrationMs >= config.noSpeechTimeoutMs) {
          return "timeout";
        }
        return null;
      }

      // speaking / finishing
      if (speaking.length >= MAX_SPEAKING_SAMPLES) speaking.shift();
      speaking.push({ level, dtMs, voiced: isVoice });

      // "Voice" that has not moved for STEADY_NOISE_MS: a fan, air conditioner or hum louder than
      // the room was at calibration (it becomes the new floor), or the learner's own long "uhhh".
      const flat = isVoice ? judgeFlatSound() : null;
      if (flat?.kind === "noise-only") {
        // Only the noise ever counted as speech: keep waiting for the learner (the no-speech
        // timeout still applies).
        setFloor(Math.max(noiseFloor, flat.level));
        phase = "waiting";
        voiceRunMs = 0;
        quietMs = 0;
        pauses.length = 0;
        speaking.length = 0;
        return null;
      }
      if (flat?.kind === "noise-after-speech") {
        // The learner spoke, then the noise took over: they have been quiet the whole time since.
        setFloor(Math.max(noiseFloor, flat.level));
        speaking.length = 0;
        phase = "finishing";
        quietMs = Math.max(quietMs, STEADY_NOISE_MS);
        return quietMs >= config.silenceMs ? "end" : null;
      }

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
