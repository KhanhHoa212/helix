import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { authApi } from "./api/authApi";
import { setAuthenticationFailureHandler } from "../../shared/api/client";

const AuthContext = createContext(null);

const roleRoutes = {
  Admin: "/admin",
  Coordinator: "/coordinator",
  Mentor: "/mentor",
  Student: "/student",
  HopeSchoolRepresentative: "/hope-school",
};

export function getDefaultRouteForRole(role) {
  return roleRoutes[role] || "/unauthorized";
}

export function AuthProvider({
  children,
  initialSession = null,
  restore = true,
}) {
  const [user, setUser] = useState(initialSession?.user || null);
  const [isRestoring, setIsRestoring] = useState(restore && !initialSession);

  const clearSession = useCallback(() => setUser(null), []);
  useEffect(() => {
    setAuthenticationFailureHandler(clearSession);
    return () => setAuthenticationFailureHandler(() => {});
  }, [clearSession]);

  useEffect(() => {
    if (!restore || initialSession) return undefined;
    const controller = new AbortController();
    authApi
      .refresh({ signal: controller.signal })
      .then((data) => setUser(data?.isAuthenticated ? data.user : null))
      .catch((error) => {
        if (error.code !== "CANCELLED") setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsRestoring(false);
      });
    return () => controller.abort();
  }, [initialSession, restore]);

  const establish = useCallback(async (operation) => {
    const result = await operation();
    setUser(result.user);
    return result.user;
  }, []);
  const loginWithGoogle = useCallback(
    (credential) => establish(() => authApi.loginWithGoogle(credential)),
    [establish],
  );
  const loginWithCredentials = useCallback(
    (email, password) =>
      establish(() => authApi.loginWithCredentials(email, password)),
    [establish],
  );
  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      isRestoring,
      loginWithGoogle,
      loginWithCredentials,
      logout,
      getDefaultRouteForRole,
    }),
    [user, isRestoring, loginWithGoogle, loginWithCredentials, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider.");
  return value;
}
