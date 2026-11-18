/** UI layout preference only. Never store account, token, or business data here. */
export function readNumericLayoutPreference(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
  } catch {
    return fallback;
  }
}

/** UI layout preference only. Never store account, token, or business data here. */
export function writeNumericLayoutPreference(
  key: string,
  value: number,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // Private browsing or quota limits must not block resizing the workspace.
  }
}
