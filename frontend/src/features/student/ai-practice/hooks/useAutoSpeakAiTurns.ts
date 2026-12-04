import { useEffect, useRef } from "react";
import {
  NO_SESSION,
  nextAutoSpeak,
  type AutoSpeakTurn,
} from "../utils/autoSpeak";

interface UseAutoSpeakAiTurnsOptions {
  sessionId: string | number | null;
  turns: readonly AutoSpeakTurn[];
  /** Reading out is allowed now: the call is live and the learner has the sound on. */
  enabled: boolean;
  speak: (text: string) => void;
  /** Ends what this call was saying. */
  stop: () => void;
}

/**
 * Reads the partner's new turns out loud (see `nextAutoSpeak` for which ones). What the call was
 * saying ends with the call: when the session changes or goes away, `stop` runs and the baseline is
 * dropped, so a conversation that is opened again is judged afresh.
 */
export function useAutoSpeakAiTurns({
  sessionId,
  turns,
  enabled,
  speak,
  stop,
}: UseAutoSpeakAiTurnsOptions) {
  const memoryRef = useRef(NO_SESSION);

  useEffect(() => {
    const step = nextAutoSpeak(memoryRef.current, sessionId, turns, enabled);
    memoryRef.current = step.memory;
    if (step.speak) speak(step.speak.content);
  }, [sessionId, turns, enabled, speak]);

  useEffect(
    () => () => {
      memoryRef.current = NO_SESSION;
      stop();
    },
    [sessionId, stop],
  );
}
