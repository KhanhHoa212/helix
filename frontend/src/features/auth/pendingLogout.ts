// A sign-out whose POST /auth/logout never reached the server (offline, timeout, 5xx): the
// HttpOnly refresh cookie and the server session are still alive, so a reload would sign the
// user straight back in (unsafe on shared school computers). The intent is remembered here
// and finished as soon as the server is reachable. Storage can be blocked or throw; every
// access is guarded, and the app works without it.
const STORAGE_KEY = "helix.auth.pendingLogout.v1";

export function markPendingLogout(): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage unavailable: the user simply is not remembered as signed out.
  }
}

export function hasPendingLogout(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function clearPendingLogout(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
