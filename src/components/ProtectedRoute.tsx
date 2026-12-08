import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AUTH_DISABLED } from "@/lib/auth-disabled";
import {
  isNeoDigitalWpGatedHost,
  isPublicReportingPath,
  redirectToNeoDigitalWpGate,
} from "@/lib/neo-digital-wp-gate";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const wpGated = isNeoDigitalWpGatedHost();

  useEffect(() => {
    if (AUTH_DISABLED || loading || user) return;
    if (!wpGated) return;
    if (isPublicReportingPath(location.pathname)) return;
    redirectToNeoDigitalWpGate();
  }, [loading, location.pathname, user, wpGated]);

  if (AUTH_DISABLED) {
    return <>{children}</>;
  }

  // Wait for the session restore before deciding, or every cold load of a
  // deep link bounces to /login and loses the target path.
  if (loading) {
    return null;
  }

  if (!user) {
    if (wpGated) {
      return null;
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
