/**
 * Classifies failed API calls as "maintenance" or "server briefly unreachable", and keeps a
 * tiny external store the reconnecting banner reads.
 *
 * Kept free of the HTTP library and `@/` aliases so it can be tested on its own;
 * client.ts and ServerConnectionBanner wire it in.
 */
export const MAINTENANCE_CODE = "MAINTENANCE";
export const MAINTENANCE_PAGE_PATH = "/maintenance";
export const MAINTENANCE_RETURN_KEY = "helix.maintenance.returnTo";

const DROPPED_CONNECTION = new Set([
  "ERR_NETWORK",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "EAI_AGAIN",
]);
const UNREACHABLE_STATUS = new Set([502, 503, 504]);

/** The parts of an HTTP client error this module reads. */
export interface FailureLike {
  code?: string;
  response?: { status: number; data?: unknown };
}

interface PageLocation {
  pathname: string;
  search: string;
  hash: string;
}

export function isMaintenanceFailure(
  error: FailureLike | null | undefined,
): boolean {
  const response = error?.response;
  if (response?.status !== 503) return false;
  const data = response.data as { code?: unknown } | null | undefined;
  return data?.code === MAINTENANCE_CODE;
}

/** True when the server did not answer or answered as a gateway/overload failure. */
export function isServerUnreachableFailure(
  error: FailureLike | null | undefined,
): boolean {
  if (!error) return false;
  if (!error.response)
    return error.code !== undefined && DROPPED_CONNECTION.has(error.code);
  return (
    UNREACHABLE_STATUS.has(error.response.status) &&
    !isMaintenanceFailure(error)
  );
}

export function returnPathOf(location: PageLocation): string {
  return location.pathname + location.search + location.hash;
}

let redirected = false;

/**
 * Navigates to the maintenance page at most once per page load. The path to return to
 * is kept in session storage (not the URL) so the maintenance URL stays clean.
 */
export function redirectToMaintenancePage(
  navigate: (url: string) => void,
  location: PageLocation,
  storage: Pick<Storage, "setItem"> | null | undefined = defaultStorage(),
): void {
  if (redirected) return;
  redirected = true;
  try {
    storage?.setItem(MAINTENANCE_RETURN_KEY, returnPathOf(location));
  } catch {
    // Storage may be blocked or full; the page then returns to "/".
  }
  navigate(MAINTENANCE_PAGE_PATH);
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

let unreachable = false;
const listeners = new Set<() => void>();

function setUnreachable(value: boolean): void {
  if (unreachable === value) return;
  unreachable = value;
  listeners.forEach((listener) => listener());
}

export function markServerUnreachable(): void {
  setUnreachable(true);
}

export function markServerReachable(): void {
  setUnreachable(false);
}

export function getServerUnreachable(): boolean {
  return unreachable;
}

export function subscribeServerUnreachable(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type ServerProbe = "up" | "down" | "maintenance";

/** Asks the status endpoint whether the server answers; any doubt counts as "down". */
export async function probeServer(
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<ServerProbe> {
  try {
    const response = await fetchImpl("/api/system/maintenance", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (response.status === 200) return "up";
    if (response.status === 503) {
      const body = (await response.json()) as { code?: unknown } | null;
      if (body?.code === MAINTENANCE_CODE) return "maintenance";
    }
    return "down";
  } catch {
    return "down";
  }
}

let probing = false;

/**
 * A failed call only suggests an outage (a feature may answer 503 on its own), so one
 * probe confirms it before the banner shows. Concurrent reports share one probe.
 */
export function reportSuspectedOutage(
  probe: () => Promise<ServerProbe>,
  onMaintenance: () => void,
): void {
  if (unreachable || probing) return;
  probing = true;
  void (async () => {
    let result: ServerProbe;
    try {
      result = await probe();
    } catch {
      result = "down";
    }
    probing = false;
    if (result === "down") markServerUnreachable();
    else if (result === "maintenance") onMaintenance();
  })();
}
