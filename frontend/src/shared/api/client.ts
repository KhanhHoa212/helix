import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

import type { RefreshSession, UserRole } from "@/features/auth/types";
import { normalizeApiError } from "@/shared/api/apiError";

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

async function postRefresh(
  config: AxiosRequestConfig = {},
): Promise<RefreshSession> {
  const { data } = await client.post<RefreshSession>(
    "/auth/refresh",
    {},
    config,
  );
  return data;
}

export async function refreshSession(
  config: AxiosRequestConfig = {},
): Promise<RefreshSession> {
  const first = await postRefresh(config);
  if (first.isAuthenticated && first.accessToken) {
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

function refreshAccessToken(): Promise<RefreshSession> {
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
          setAccessToken(null);
          if (!(error instanceof AuthSessionReplacedError)) {
            authenticationFailureHandler();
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

client.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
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
