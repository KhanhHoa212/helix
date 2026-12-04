import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import { authApi } from "@/features/auth/api/authApi";
import {
  announceAuthSession,
  announceAuthSessionEnded,
  readAuthSessionSnapshot,
  subscribeToAuthSession,
  type AuthSessionIdentity,
  type AuthSessionMessage,
} from "@/features/auth/sessionChannel";
import {
  clearPendingLogout,
  hasPendingLogout,
  markPendingLogout,
} from "@/features/auth/pendingLogout";
import type { AuthSession, AuthUser, UserRole } from "@/features/auth/types";
import {
  beginAuthSessionTransition,
  getAccessToken,
  getAuthSessionVersion,
  getJwtExpirationMs,
  isTransientError,
  refreshAccessToken,
  setActiveSessionIdentity,
  setAuthenticationFailureHandler,
  setSessionIdentityChangedHandler,
} from "@/shared/api/client";

interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isRestoring: boolean;
  loginWithGoogle: (credential: string) => Promise<AuthUser>;
  loginWithCredentials: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Refresh the displayed name/avatar/preferences after the user edits their own account. */
  updateUserProfile: (
    patch: Partial<
      Pick<AuthUser, "fullName" | "avatarUrl" | "uiTheme" | "navLayout">
    >,
  ) => void;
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

const sharedRouteRoots = new Set(["/profile", "/notifications"]);

const dismissibleStorageKeys = ["helix_placement_remind_dismissed"];

export function getDefaultRouteForRole(role?: UserRole | null): string {
  return role ? roleRoutes[role] : "/unauthorized";
}

function identityOf(user: AuthUser): AuthSessionIdentity {
  return { userId: user.id, role: user.role };
}

function resolvedAdoptionRoute(
  pathname: string,
  role: UserRole,
): string | null {
  const section = `/${pathname.split("/")[1] ?? ""}`;
  if (sharedRouteRoots.has(section)) return null;
  const destination = getDefaultRouteForRole(role);
  return pathname === destination ? null : destination;
}

function clearDismissibleStorage() {
  try {
    for (const key of dismissibleStorageKeys) sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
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
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(
    initialSession?.user ?? null,
  );
  const [isRestoring, setIsRestoring] = useState(restore && !initialSession);
  const userRef = useRef<AuthUser | null>(initialSession?.user ?? null);
  const adoptionRef = useRef<Promise<void> | null>(null);

  const applyUser = useCallback((next: AuthUser | null) => {
    userRef.current = next;
    setActiveSessionIdentity(next ? identityOf(next) : null);
    setUser(next);
  }, []);

  const clearSession = useCallback(() => {
    toast.dismiss();
    beginAuthSessionTransition();
    queryClient.clear();
    applyUser(null);
    setIsRestoring(false);
  }, [applyUser, queryClient]);

  const applySignedOut = useEffectEvent(() => {
    const hadUser = Boolean(userRef.current);
    beginAuthSessionTransition();
    queryClient.clear();
    clearDismissibleStorage();
    applyUser(null);
    setIsRestoring(false);
    if (!hadUser) return;
    toast.info("You were signed out in another tab.");
    if (window.location.pathname !== "/login") {
      navigate("/login", { replace: true });
    }
  });

  const adoptSharedSession = useCallback(async () => {
    if (adoptionRef.current) return adoptionRef.current;

    const previousUser = userRef.current;
    const version = beginAuthSessionTransition();
    queryClient.clear();
    applyUser(null);
    setIsRestoring(true);

    const adoption = (async () => {
      try {
        const data = await authApi.refresh();
        if (version !== getAuthSessionVersion()) return;

        if (!data.isAuthenticated || !data.user) {
          applyUser(null);
          setIsRestoring(false);
          announceAuthSessionEnded();
          if (previousUser) toast.info("This browser session ended.");
          return;
        }

        const nextUser = data.user;
        const destination = resolvedAdoptionRoute(
          window.location.pathname,
          nextUser.role,
        );
        clearDismissibleStorage();
        React.startTransition(() => {
          if (destination) navigate(destination, { replace: true });
          applyUser(nextUser);
          setIsRestoring(false);
        });
        announceAuthSession(identityOf(nextUser));
        toast.info(
          `This browser signed in as ${nextUser.fullName || nextUser.email}. Switched accounts.`,
        );
      } catch (error) {
        if (version !== getAuthSessionVersion()) return;
        if (isTransientError(error) && previousUser) {
          applyUser(previousUser);
          setIsRestoring(false);
          return;
        }
        applyUser(null);
        setIsRestoring(false);
        navigate("/login", { replace: true });
      }
    })();

    adoptionRef.current = adoption;
    try {
      await adoption;
    } finally {
      if (adoptionRef.current === adoption) adoptionRef.current = null;
    }
  }, [applyUser, navigate, queryClient]);

  const handleSessionMessage = useEffectEvent((message: AuthSessionMessage) => {
    if (message.type === "signed-out") {
      applySignedOut();
      return;
    }
    const current = userRef.current;
    if (
      current &&
      current.id === message.identity.userId &&
      current.role === message.identity.role
    )
      return;
    void adoptSharedSession();
  });

  const reconcileWithSharedSession = useEffectEvent(() => {
    const snapshot = readAuthSessionSnapshot();
    if (!snapshot) return;
    if (snapshot.type === "signed-out") {
      applySignedOut();
      return;
    }
    const current = userRef.current;
    if (
      current &&
      current.id === snapshot.identity.userId &&
      current.role === snapshot.identity.role
    )
      return;
    void adoptSharedSession();
  });

  useEffect(() => {
    setActiveSessionIdentity(
      initialSession?.user ? identityOf(initialSession.user) : null,
    );
  }, [initialSession]);

  useEffect(() => {
    setAuthenticationFailureHandler(clearSession);
    return () => setAuthenticationFailureHandler(() => {});
  }, [clearSession]);

  useEffect(() => {
    setSessionIdentityChangedHandler(() => {
      void adoptSharedSession();
    });
    return () => setSessionIdentityChangedHandler(null);
  }, [adoptSharedSession]);

  useEffect(() => subscribeToAuthSession(handleSessionMessage), []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        reconcileWithSharedSession();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (!restore || initialSession) return undefined;
    const controller = new AbortController();
    const version = getAuthSessionVersion();
    // A sign-out that could not reach the server last time is finished first, and the user
    // stays signed out: refreshing would resurrect the very session they ended.
    const settle = hasPendingLogout()
      ? authApi
          .logout({ signal: controller.signal })
          .then(() => clearPendingLogout())
          .catch((error: unknown) => {
            // The server answered (not a connectivity problem): nothing more to retry.
            if (!isTransientError(error)) clearPendingLogout();
          })
          .then(() => null)
      : authApi.refresh({ signal: controller.signal });
    settle
      .then((data) => {
        if (!data) {
          if (getAuthSessionVersion() !== version) return;
          applyUser(null);
          return;
        }
        if (getAuthSessionVersion() !== version) return;
        if (data.isAuthenticated && data.user) {
          applyUser(data.user);
          announceAuthSession(identityOf(data.user));
        } else {
          applyUser(null);
        }
      })
      .catch(() => {
        if (controller.signal.aborted || getAuthSessionVersion() !== version)
          return;
        applyUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted && getAuthSessionVersion() === version)
          setIsRestoring(false);
      });
    return () => controller.abort();
  }, [applyUser, initialSession, restore]);

  // Finish a sign-out that could not reach the server once the connection returns.
  useEffect(() => {
    const finishPendingLogout = () => {
      if (!hasPendingLogout() || userRef.current) return;
      authApi
        .logout()
        .then(() => clearPendingLogout())
        .catch((error: unknown) => {
          if (!isTransientError(error)) clearPendingLogout();
        });
    };
    window.addEventListener("online", finishPendingLogout);
    return () => window.removeEventListener("online", finishPendingLogout);
  }, []);

  // Proactive token refresh: schedule refresh before access token expires
  useEffect(() => {
    if (!user) return undefined;
    const token = getAccessToken();
    const expMs = getJwtExpirationMs(token);
    if (!expMs) return undefined;

    // Refresh 5 minutes before expiration, but at least 15 seconds from now
    const timeUntilRefresh = Math.max(
      15_000,
      expMs - Date.now() - 5 * 60 * 1000,
    );
    const timer = setTimeout(() => {
      // Shared single-flight refresh: the timer, the 401 interceptor and SignalR never
      // race two POST /auth/refresh calls in this tab.
      refreshAccessToken()
        .then((data) => {
          if (data.isAuthenticated && data.user) {
            applyUser(data.user);
          }
        })
        .catch((err) => {
          // Silent catch on proactive refresh: reactive 401 handler remains fallback
          console.warn("[Auth] Proactive token refresh skipped:", err);
        });
    }, timeUntilRefresh);

    return () => clearTimeout(timer);
  }, [user, applyUser]);

  const establish = useCallback(
    async (operation: () => Promise<AuthSession>) => {
      const result = await operation();
      // A new sign-in must never be ended by a leftover pending sign-out.
      clearPendingLogout();
      clearDismissibleStorage();
      toast.dismiss();
      queryClient.clear();
      applyUser(result.user);
      setIsRestoring(false);
      announceAuthSession(identityOf(result.user));
      return result.user;
    },
    [applyUser, queryClient],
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
    const version = beginAuthSessionTransition();
    setIsRestoring(false);
    let unreachable = false;
    let failure: unknown = null;
    try {
      await authApi.logout();
    } catch (error) {
      if (isTransientError(error)) unreachable = true;
      else failure = error;
    }
    if (getAuthSessionVersion() !== version) {
      if (failure) throw failure;
      return;
    }
    // The user's intent wins even when the server could not be reached: clear local state,
    // but remember to end the server session (and its HttpOnly cookie) when back online.
    if (unreachable) markPendingLogout();
    clearDismissibleStorage();
    toast.dismiss();
    queryClient.clear();
    applyUser(null);
    announceAuthSessionEnded();
    if (unreachable) {
      toast.info(
        "The server could not be reached. You are signed out here, and the session will be ended on the server when the connection returns.",
      );
    }
    if (failure) throw failure;
  }, [applyUser, queryClient]);

  const updateUserProfile = useCallback(
    (
      patch: Partial<
        Pick<AuthUser, "fullName" | "avatarUrl" | "uiTheme" | "navLayout">
      >,
    ) => {
      const current = userRef.current;
      if (!current) return;
      applyUser({ ...current, ...patch });
    },
    [applyUser],
  );

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      isRestoring,
      loginWithGoogle,
      loginWithCredentials,
      logout,
      updateUserProfile,
      getDefaultRouteForRole,
    }),
    [
      user,
      isRestoring,
      loginWithGoogle,
      loginWithCredentials,
      logout,
      updateUserProfile,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider.");
  return value;
}

export function useOptionalAuth() {
  return useContext(AuthContext);
}
