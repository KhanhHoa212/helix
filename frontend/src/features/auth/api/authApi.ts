import client, { setAccessToken } from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { AuthSession, RefreshSession } from "@/features/auth/types";

function acceptSession(data: AuthSession) {
  setAccessToken(data.accessToken);
  return data;
}

export const authApi = {
  async loginWithGoogle(credential: string, config: ApiRequestConfig = {}) {
    const { data } = await client.post<AuthSession>(
      "/auth/google",
      { credential },
      config,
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
      config,
    );
    return acceptSession(data);
  },
  async refresh(config: ApiRequestConfig = {}) {
    const { data } = await client.post<RefreshSession>(
      "/auth/refresh",
      {},
      config,
    );
    setAccessToken(
      data.isAuthenticated && data.accessToken ? data.accessToken : null,
    );
    return data;
  },
  async logout(config: ApiRequestConfig = {}) {
    try {
      await client.post("/auth/logout", {}, config);
    } finally {
      setAccessToken(null);
    }
  },
};
