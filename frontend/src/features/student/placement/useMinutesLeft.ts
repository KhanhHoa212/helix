import { useEffect, useState } from "react";
import { minutesLeft } from "./placementAttemptLabels";

/** Minutes left on a test that can be resumed, kept current while the screen stays open. Null when unknown or over. */
export function useMinutesLeft(
  expiresAt: string | null | undefined,
): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(id);
  }, []);
  return minutesLeft(expiresAt, now);
}
