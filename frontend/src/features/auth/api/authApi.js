import client, { setAccessToken } from "../../../shared/api/client";

function acceptSession(data) {
  if (data?.accessToken) setAccessToken(data.accessToken);
  return data;
}

export const authApi = {
  async loginWithGoogle(credential, config = {}) {
    return acceptSession(
      (await client.post("/auth/google", { credential }, config)).data,
    );
  },
  async loginWithCredentials(email, password, config = {}) {
    return acceptSession(
      (await client.post("/auth/login", { email, password }, config)).data,
    );
  },
  async refresh(config = {}) {
    const { data } = await client.post("/auth/refresh", {}, config);
    if (data?.isAuthenticated && data?.accessToken)
      setAccessToken(data.accessToken);
    else setAccessToken(null);
    return data;
  },
  async logout(config = {}) {
    try {
      await client.post("/auth/logout", {}, config);
    } finally {
      setAccessToken(null);
    }
  },
};
