import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingState } from "@/components/common/AsyncStates";
import type { UserRole } from "@/features/auth/types";

export default function ProtectedRoute({
  roles,
  children,
}: {
  roles?: UserRole[];
  children: ReactNode;
}) {
  const location = useLocation();
  const { isAuthenticated, isRestoring, role } = useAuth();
  if (isRestoring) return <LoadingState label="Restoring your session…" />;
  if (!isAuthenticated)
    return (
      <Navigate
        to="/welcome"
        replace
        state={{
          returnTo: location.pathname + location.search + location.hash,
        }}
      />
    );
  if (roles && (!role || !roles.includes(role)))
    return <Navigate to="/unauthorized" replace />;
  return children;
}
