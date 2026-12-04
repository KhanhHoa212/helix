/**
 * Which of the partner's turns a call reads out on its own.
 *
 * A call is a conversation the learner takes part in, so only what is NEW in it is read out: a reply
 * that arrives while the call is open, and the opening line of a call nobody has answered yet. What
 * was already said in an earlier visit (a conversation that is resumed) is on screen, not read again.
 *
 * "New" is decided once, when the view takes the session on (its baseline), and from then on by turn
 * id: it does not depend on how long the component has been mounted. Pure functions, no React.
 */

export interface AutoSpeakTurn {
  id: string;
  role: "assistant" | "user";
  content: string;
  isPending?: boolean;
  /** Id of the streamed turn this saved turn replaces: that one was already spoken. */
  streamedFrom?: string;
}

export interface AutoSpeakMemory {
  sessionId: string | number | null;
  /** Ids of the turns that need no reading: heard before, or already spoken. */
  heard: ReadonlySet<string>;
}

export const NO_SESSION: AutoSpeakMemory = {
  sessionId: null,
  heard: new Set(),
};

export interface AutoSpeakStep {
  memory: AutoSpeakMemory;
  /** The turn to read out now, if any. */
  speak: AutoSpeakTurn | null;
}

/** The baseline of a session the view has just taken on. */
function adopt(
  sessionId: string | number | null,
  turns: readonly AutoSpeakTurn[],
): AutoSpeakMemory {
  if (sessionId === null) return NO_SESSION;
  // Once the learner has spoken in this call, everything said so far belongs to an earlier visit.
  // Before that there is only the opening line, and it is the one thing worth hearing.
  const learnerHasSpoken = turns.some((turn) => turn.role === "user");
  return {
    sessionId,
    heard: learnerHasSpoken ? new Set(turns.map((turn) => turn.id)) : new Set(),
  };
}

/**
 * `enabled` is whether reading out is allowed right now (the call is live, the sound is on). While it
 * is off the baseline is still kept and nothing is marked as heard, so the first turn that arrives
 * once it is on is read out.
 */
export function nextAutoSpeak(
  memory: AutoSpeakMemory,
  sessionId: string | number | null,
  turns: readonly AutoSpeakTurn[],
  enabled: boolean,
): AutoSpeakStep {
  const current =
    memory.sessionId === sessionId ? memory : adopt(sessionId, turns);
  if (sessionId === null || !enabled) return { memory: current, speak: null };

  const latest = turns[turns.length - 1];
  if (
    !latest ||
    latest.role !== "assistant" ||
    !latest.content ||
    latest.isPending ||
    current.heard.has(latest.id)
  ) {
    return { memory: current, speak: null };
  }

  const alreadySpoken =
    latest.streamedFrom !== undefined && current.heard.has(latest.streamedFrom);
  return {
    memory: { sessionId, heard: new Set(current.heard).add(latest.id) },
    speak: alreadySpoken ? null : latest,
  };
}
