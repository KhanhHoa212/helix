import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingState } from "@/components/common/AsyncStates";
import type { UserRole } from "@/features/auth/types";
import { useTranslation } from "@/shared/i18n";

export default function ProtectedRoute({
  roles,
  children,
}: {
  roles?: UserRole[];
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const { isAuthenticated, isRestoring, role } = useAuth();
  if (isRestoring) return <LoadingState label={t("states.restoringSession")} />;
  if (!isAuthenticated)
    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo: location.pathname + location.search }}
      />
    );
  if (roles && (!role || !roles.includes(role)))
    return <Navigate to="/unauthorized" replace />;
  return children;
}
