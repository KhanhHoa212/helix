import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { authApi } from "@/features/auth/api/authApi";
import type { AuthSession, AuthUser, UserRole } from "@/features/auth/types";
import { setAuthenticationFailureHandler } from "@/shared/api/client";
import { toast } from "@/shared/utils/toast";

interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isRestoring: boolean;
  loginWithGoogle: (credential: string) => Promise<AuthUser>;
  loginWithCredentials: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  getDefaultRouteForRole: typeof getDefaultRouteForRole;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const roleRoutes: Record<UserRole, string> = {
  Admin: "/admin",
  Coordinator: "/coordinator",
  Mentor: "/mentor",
  Student: "/student",
  HopeSchoolRepresentative: "/hope-school-rep",
};

export function getDefaultRouteForRole(role?: UserRole | null): string {
  return role ? roleRoutes[role] : "/unauthorized";
}

export function AuthProvider({
  children,
  initialSession = null,
  restore = true,
}: {
  children: ReactNode;
  initialSession?: AuthSession | null;
  restore?: boolean;
}) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(
    initialSession?.user ?? null,
  );
  const [isRestoring, setIsRestoring] = useState(restore && !initialSession);

  const clearSession = useCallback(() => {
    toast.dismiss();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);
  useEffect(() => {
    setAuthenticationFailureHandler(clearSession);
    return () => setAuthenticationFailureHandler(() => {});
  }, [clearSession]);

  useEffect(() => {
    if (!restore || initialSession) return undefined;
    const controller = new AbortController();
    authApi
      .refresh({ signal: controller.signal })
      .then((data) =>
        setUser(data.isAuthenticated && data.user ? data.user : null),
      )
      .catch((error: unknown) => {
        if (
          !error ||
          typeof error !== "object" ||
          !("code" in error) ||
          error.code !== "CANCELLED"
        )
          setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsRestoring(false);
      });
    return () => controller.abort();
  }, [initialSession, restore]);

  const establish = useCallback(
    async (operation: () => Promise<AuthSession>) => {
      const result = await operation();
      try {
        sessionStorage.removeItem("helix_learning_profile_dismissed");
        sessionStorage.removeItem("helix_placement_remind_dismissed");
      } catch {
        // Ignore storage errors
      }
      toast.dismiss();
      queryClient.clear();
      setUser(result.user);
      return result.user;
    },
    [queryClient],
  );
  const loginWithGoogle = useCallback(
    (credential: string) =>
      establish(() => authApi.loginWithGoogle(credential)),
    [establish],
  );
  const loginWithCredentials = useCallback(
    (email: string, password: string) =>
      establish(() => authApi.loginWithCredentials(email, password)),
    [establish],
  );
  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      try {
        sessionStorage.removeItem("helix_learning_profile_dismissed");
        sessionStorage.removeItem("helix_placement_remind_dismissed");
      } catch {
        // Ignore storage errors
      }
      toast.dismiss();
      queryClient.clear();
      setUser(null);
    }
  }, [queryClient]);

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
