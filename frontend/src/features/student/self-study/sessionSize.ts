import { useState } from "react";

/** The session sizes the server accepts for Grammar and Vocabulary. */
export const SESSION_SIZES = [5, 10, 15, 20] as const;
export type SessionSize = (typeof SESSION_SIZES)[number];
export const DEFAULT_SESSION_SIZE: SessionSize = 5;

const STORAGE_KEY = "helix.selfStudy.sessionSize";

const isSize = (value: number): value is SessionSize =>
  (SESSION_SIZES as readonly number[]).includes(value);

/** The size this student chose last on this device; the default when nothing (or nothing readable) is stored. */
export function readSessionSize(): SessionSize {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    return isSize(stored) ? stored : DEFAULT_SESSION_SIZE;
  } catch {
    return DEFAULT_SESSION_SIZE;
  }
}

/** The chosen size, remembered on this device only. A failed write just means it is not remembered. */
export function useSessionSize(): [SessionSize, (size: SessionSize) => void] {
  const [size, setSize] = useState<SessionSize>(readSessionSize);
  const choose = (next: SessionSize) => {
    setSize(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Private window or blocked storage: the choice still applies to this visit.
    }
  };
  return [size, choose];
}
