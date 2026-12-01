/**
 * A little expression for the partner's voice, worked out from the punctuation and the opening of its own reply
 * (the prompt already asks for a reaction first and "!" only for real excitement). Edge TTS cannot be told a feeling,
 * only a pitch and a rate, so the changes are small: a bigger one sounds like a cheerful robot.
 */
export interface Expression {
  /** Added to the voice's pitch, in Hz. */
  pitchHz: number;
  /** Added to the voice's rate, in percentage points. */
  ratePoints: number;
}

const NEUTRAL: Expression = { pitchHz: 0, ratePoints: 0 };

const SYMPATHY = /\b(oh no|i'm sorry|i am sorry|sorry to hear|that's too bad|that must be)\b/i;

export function expressionFor(text: string): Expression {
  const reply = text.trim();
  if (!reply) return NEUTRAL;
  // The feeling is in the first sentence (the reaction); a question at the end only lifts the voice a little.
  const first = /^[^.!?]*[.!?]?/.exec(reply)?.[0] ?? reply;
  if (SYMPATHY.test(first)) return { pitchHz: -3, ratePoints: -6 };
  if (first.endsWith("!")) return { pitchHz: 5, ratePoints: 3 };
  if (reply.endsWith("?")) return { pitchHz: 2, ratePoints: 0 };
  return NEUTRAL;
}

/** "+5Hz" / "-3Hz" as the TTS service expects it, or null when there is nothing to change. */
export function pitchParam(pitchHz: number): string | null {
  return pitchHz === 0 ? null : `${pitchHz > 0 ? "+" : ""}${pitchHz}Hz`;
}

/** Adds percentage points to a rate such as "-12%"; keeps the rate as it was when it cannot be read. */
export function shiftRate(rate: string, points: number): string {
  const match = /^([+-]?\d+(?:\.\d+)?)%$/.exec(rate.trim());
  if (!match || points === 0) return rate;
  const value = Math.max(-40, Math.min(30, Number(match[1]) + points));
  return `${value >= 0 ? "+" : ""}${value}%`;
}
