import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { LoadingState } from "../../components/AsyncStates";

export default function ProtectedRoute({ roles, children }) {
  const location = useLocation();
  const { isAuthenticated, isRestoring, role } = useAuth();
  if (isRestoring) return <LoadingState label="Restoring your session…" />;
  if (!isAuthenticated)
    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo: location.pathname + location.search }}
      />
    );
  if (roles && !roles.includes(role))
    return <Navigate to="/unauthorized" replace />;
  return children;
}
