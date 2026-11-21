import { useEffect, useState } from "react";
import { waitParts, type WaitParts } from "./placementAttemptLabels";

/**
 * The time left until `availableAt`, kept current every 30 seconds while the screen stays open. Null when there is no
 * wait or it is over, so the caller switches to the "available" state on its own.
 */
export function useWaitParts(
  availableAt: string | null | undefined,
): WaitParts | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!availableAt) return;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [availableAt]);
  return waitParts(availableAt, now);
}
