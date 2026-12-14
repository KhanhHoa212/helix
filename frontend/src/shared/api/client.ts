import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

import type { RefreshSession, UserRole } from "@/features/auth/types";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import {
  isMaintenanceFailure,
  isServerUnreachableFailure,
  probeServer,
  redirectToMaintenancePage,
  reportSuspectedOutage,
} from "@/shared/api/connectionStatus";
import { retryReadOnce, shouldRetryRead } from "@/shared/api/readRetry";

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  __retriedAfterRefresh?: boolean;
}

export interface ActiveAuthSessionIdentity {
  userId: number;
  role: UserRole;
}

export class AuthSessionReplacedError extends Error {
  constructor() {
    super("Your session was replaced by another sign-in in this browser.");
    this.name = "AuthSessionReplacedError";
  }
}

export function isTransientError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof ApiError && error.originalError) {
    return isTransientError(error.originalError);
  }
  if (
    axios.isCancel(error) ||
    (error instanceof Error && error.name === "AbortError")
  ) {
    return true;
  }
  if (axios.isAxiosError(error)) {
    // Network errors (offline, connection refused, DNS failure, timeout, no response from server)
    if (!error.response) return true;
    const status = error.response.status;
    // 429 Rate limited, or 502/503/504 Bad Gateway / Service Unavailable
    return status === 429 || status === 502 || status === 503 || status === 504;
  }
  return false;
}

export function getJwtExpirationMs(
  token: string | null | undefined,
): number | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    const parsed = JSON.parse(jsonPayload) as { exp?: number };
    if (typeof parsed.exp === "number") {
      return parsed.exp * 1000;
    }
  } catch {
    return null;
  }
  return null;
}

export type ApiRequestConfig = AxiosRequestConfig;

let accessToken: string | null = null;
let refreshPromise: Promise<RefreshSession> | null = null;
let authenticationFailureHandler: () => void = () => undefined;
let sessionIdentityChangedHandler: (() => void) | null = null;
let activeSessionIdentity: ActiveAuthSessionIdentity | null = null;
let authSessionVersion = 0;

export function setAccessToken(token: string | null | undefined) {
  accessToken = token || null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getAuthSessionVersion(): number {
  return authSessionVersion;
}

export function beginAuthSessionTransition(): number {
  authSessionVersion += 1;
  accessToken = null;
  refreshPromise = null;
  activeSessionIdentity = null;
  return authSessionVersion;
}

export function setActiveSessionIdentity(
  identity: ActiveAuthSessionIdentity | null,
) {
  activeSessionIdentity = identity;
}

export function setSessionIdentityChangedHandler(handler: (() => void) | null) {
  sessionIdentityChangedHandler = handler || null;
}

export function setAccessTokenIfCurrent(
  token: string | null | undefined,
  version: number,
) {
  if (version === authSessionVersion) accessToken = token || null;
}

export function setAuthenticationFailureHandler(handler: (() => void) | null) {
  authenticationFailureHandler = handler || (() => undefined);
}

function assertSessionIdentity(session: RefreshSession) {
  if (!session.isAuthenticated || !session.user || !activeSessionIdentity)
    return;
  const { id, role } = session.user;
  if (
    id === activeSessionIdentity.userId &&
    role === activeSessionIdentity.role
  )
    return;

  sessionIdentityChangedHandler?.();
  throw new AuthSessionReplacedError();
}

const client = axios.create({
  baseURL: "/api",
  withCredentials: true,
  headers: { Accept: "application/json" },
});

const authPaths = [
  "/auth/google",
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
];
const isAuthRequest = (url = "") =>
  authPaths.some((path) => url.includes(path));

const REFRESH_RETRY_DELAY_MS = 300;
const REFRESH_TIMEOUT_MS = 10_000;

async function postRefresh(
  config: AxiosRequestConfig = {},
): Promise<RefreshSession> {
  const { data } = await client.post<RefreshSession>(
    "/auth/refresh",
    {},
    { timeout: REFRESH_TIMEOUT_MS, ...config },
  );
  return data;
}

export async function refreshSession(
  config: AxiosRequestConfig = {},
): Promise<RefreshSession> {
  let first: RefreshSession | null = null;
  try {
    first = await postRefresh(config);
  } catch (error) {
    if (isTransientError(error)) {
      throw error;
    }
  }

  if (first?.isAuthenticated && first.accessToken) {
    assertSessionIdentity(first);
    return first;
  }

  // Tabs share one HttpOnly refresh cookie. If another tab rotated it between
  // this request and its response, give that Set-Cookie time to land and retry
  // once instead of dropping a session the winner just renewed.
  await new Promise((resolve) => setTimeout(resolve, REFRESH_RETRY_DELAY_MS));
  const retry = await postRefresh(config);
  if (!retry.isAuthenticated || !retry.accessToken) {
    throw new Error("Session could not be restored.");
  }
  assertSessionIdentity(retry);
  return retry;
}

/**
 * Single-flight session refresh: concurrent callers (the 401 interceptor, the
 * proactive timer, the SignalR hub) share one in-flight POST /auth/refresh per tab.
 */
export function refreshAccessToken(): Promise<RefreshSession> {
  if (!refreshPromise) {
    const version = getAuthSessionVersion();
    const promise = refreshSession()
      .then((data) => {
        if (version !== getAuthSessionVersion()) {
          throw new Error("Authentication session changed.");
        }
        setAccessTokenIfCurrent(data.accessToken, version);
        return data;
      })
      .catch((error: unknown) => {
        if (version === getAuthSessionVersion()) {
          if (!isTransientError(error)) {
            setAccessToken(null);
            if (!(error instanceof AuthSessionReplacedError)) {
              authenticationFailureHandler();
            }
          }
        }
        throw error;
      });

    refreshPromise = promise;
    void promise.then(
      () => {
        if (refreshPromise === promise) refreshPromise = null;
      },
      () => {
        if (refreshPromise === promise) refreshPromise = null;
      },
    );
  }
  return refreshPromise;
}

// Margin so a token is not handed out seconds before it expires mid-handshake.
const ACCESS_TOKEN_EXPIRY_MARGIN_MS = 30_000;

/**
 * Returns an access token that is still valid, refreshing through the shared
 * single-flight refresh when the in-memory token is missing or about to expire.
 * For callers outside Axios (the SignalR hub), which never pass through the
 * 401 → refresh interceptor below.
 *
 * `forceRefresh` skips the local expiry check. The check uses this device's
 * clock; when it runs behind the server, a token that looks valid here has
 * already been rejected (401), and only a refresh recovers.
 */
export async function getFreshAccessToken(
  options: { forceRefresh?: boolean } = {},
): Promise<string> {
  const expiresAt = getJwtExpirationMs(accessToken);
  if (
    !options.forceRefresh &&
    accessToken &&
    (expiresAt === null ||
      expiresAt - Date.now() > ACCESS_TOKEN_EXPIRY_MARGIN_MS)
  ) {
    return accessToken;
  }
  const restored = await refreshAccessToken();
  return restored.accessToken ?? "";
}

client.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

function goToMaintenancePage(): void {
  redirectToMaintenancePage(
    (url) => window.location.replace(url),
    window.location,
  );
}

client.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    // Maintenance is planned downtime: send the tab to the maintenance page, no retry.
    if (isMaintenanceFailure(error)) {
      goToMaintenancePage();
      throw normalizeApiError(error);
    }
    // A read that failed in transit gets one retry; writes are never replayed (see readRetry.ts).
    if (shouldRetryRead(error))
      return retryReadOnce((config) => client(config), error);
    if (isServerUnreachableFailure(error))
      reportSuspectedOutage(
        () => probeServer((input, init) => fetch(input, init)),
        goToMaintenancePage,
      );
    const request = error.config as RetriableRequestConfig | undefined;
    if (
      error.response?.status === 401 &&
      request &&
      !request.__retriedAfterRefresh &&
      !isAuthRequest(request.url)
    ) {
      request.__retriedAfterRefresh = true;
      try {
        const restored = await refreshAccessToken();
        request.headers.Authorization = `Bearer ${restored.accessToken}`;
        return await client(request);
      } catch (refreshError) {
        if (refreshError instanceof AuthSessionReplacedError)
          throw refreshError;
        throw normalizeApiError(refreshError);
      }
    }
    throw normalizeApiError(error);
  },
);

export default client;
