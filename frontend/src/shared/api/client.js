import axios from "axios";
import { normalizeApiError } from "./apiError";

let accessToken = null;
let refreshPromise = null;
let authenticationFailureHandler = () => {};

export function setAccessToken(token) {
  accessToken = token || null;
}

export function setAuthenticationFailureHandler(handler) {
  authenticationFailureHandler =
    typeof handler === "function" ? handler : () => {};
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

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = axios
      .post("/api/auth/refresh", {}, { withCredentials: true })
      .then(({ data }) => {
        if (!data?.isAuthenticated || !data?.accessToken)
          throw new Error("Session could not be restored.");
        setAccessToken(data.accessToken);
        return data;
      })
      .catch((error) => {
        setAccessToken(null);
        authenticationFailureHandler();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

client.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization)
    config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    if (
      error.response?.status === 401 &&
      request &&
      !request.__retriedAfterRefresh &&
      !isAuthRequest(request.url)
    ) {
      request.__retriedAfterRefresh = true;
      try {
        const restored = await refreshAccessToken();
        request.headers = request.headers || {};
        request.headers.Authorization = `Bearer ${restored.accessToken}`;
        return client(request);
      } catch (refreshError) {
        throw normalizeApiError(refreshError);
      }
    }
    throw normalizeApiError(error);
  },
);

export default client;
