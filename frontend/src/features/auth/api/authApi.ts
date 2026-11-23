import client, {
  beginAuthSessionTransition,
  getAuthSessionVersion,
  refreshSession,
  setAccessTokenIfCurrent,
} from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { AuthSession } from "@/features/auth/types";

const SIGN_IN_TIMEOUT_MS = 20_000;

function acceptSession(data: AuthSession) {
  const version = beginAuthSessionTransition();
  setAccessTokenIfCurrent(data.accessToken, version);
  return data;
}

export const authApi = {
  async loginWithGoogle(credential: string, config: ApiRequestConfig = {}) {
    const { data } = await client.post<AuthSession>(
      "/auth/google",
      { credential },
      { timeout: SIGN_IN_TIMEOUT_MS, ...config },
    );
    return acceptSession(data);
  },
  async loginWithCredentials(
    email: string,
    password: string,
    config: ApiRequestConfig = {},
  ) {
    const { data } = await client.post<AuthSession>(
      "/auth/login",
      { email, password },
      { timeout: SIGN_IN_TIMEOUT_MS, ...config },
    );
    return acceptSession(data);
  },
  async refresh(config: ApiRequestConfig = {}) {
    const version = getAuthSessionVersion();
    const data = await refreshSession(config);
    setAccessTokenIfCurrent(data.accessToken, version);
    return data;
  },
  async logout(config: ApiRequestConfig = {}) {
    const version = getAuthSessionVersion();
    try {
      await client.post("/auth/logout", {}, config);
    } finally {
      setAccessTokenIfCurrent(null, version);
    }
  },
  async forgotPassword(email: string, config: ApiRequestConfig = {}) {
    const { data } = await client.post<{ success: boolean; message: string }>(
      "/auth/forgot-password",
      { email },
      config,
    );
    return data;
  },
  async resetPassword(
    token: string,
    newPassword: string,
    config: ApiRequestConfig = {},
  ) {
    const { data } = await client.post<{ success: boolean; message: string }>(
      "/auth/reset-password",
      { token, newPassword },
      config,
    );
    return data;
  },
};
