/**
 * Shared constants of the hands-free speaking mode. The turn-taking itself lives in
 * speechTurnDetector.ts (fed by speechFeatures.ts and speechModel.ts).
 */

export type VoicePhase = "calibrating" | "waiting" | "speaking" | "finishing";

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
