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
import type { AuthSession, AuthUser, UserRole } from "@/features/auth/types";
import {
  beginAuthSessionTransition,
  getAuthSessionVersion,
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

const dismissibleStorageKeys = [
  "helix_learning_profile_dismissed",
  "helix_placement_remind_dismissed",
];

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
    if (window.location.pathname !== "/welcome") {
      navigate("/welcome", { replace: true });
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
      } catch {
        if (version !== getAuthSessionVersion()) return;
        applyUser(null);
        setIsRestoring(false);
        navigate("/welcome", { replace: true });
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
    authApi
      .refresh({ signal: controller.signal })
      .then((data) => {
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

  const establish = useCallback(
    async (operation: () => Promise<AuthSession>) => {
      const result = await operation();
      clearDismissibleStorage();
      toast.dismiss();
      queryClient.clear();
      applyUser(result.user);
      setIsRestoring(false);
      announceAuthSession(identityOf(result.user));
      const name = result.user.fullName.trim();
      toast.success(name ? `Welcome back, ${name}!` : "Welcome back!");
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
    const name = userRef.current?.fullName.trim();
    const version = beginAuthSessionTransition();
    let completed = false;
    setIsRestoring(false);
    try {
      await authApi.logout();
      completed = true;
    } finally {
      if (getAuthSessionVersion() !== version) return;
      clearDismissibleStorage();
      toast.dismiss();
      queryClient.clear();
      applyUser(null);
      announceAuthSessionEnded();
      if (completed) toast.success(`See you soon${name ? `, ${name}` : ""}!`);
    }
  }, [applyUser, queryClient]);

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
