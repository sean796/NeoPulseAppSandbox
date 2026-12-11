import { useState, useCallback, useEffect, type ReactNode } from "react";
import { clearAllMasterInstructionsMemory } from "@/lib/master-instructions-storage";
import { clearDeviceAuth, clearLegacyDeviceAuth, setSessionToken } from "@/lib/auth-device";
import { AUTH_DISABLED } from "@/lib/auth-disabled";
import {
  clearStoredWpGate,
  consumeNeoDigitalWpAuthToken,
  isNeoDigitalWpGatedHost,
  readAuthTokenFromLocation,
  readStoredWpGate,
  stripAuthParamFromUrl,
  writeStoredWpGate,
} from "@/lib/neo-digital-wp-gate";
import { fetchAuthMe, loginWithEmail, logoutApi } from "@/lib/teams-api";
import { setActiveUserCacheScope } from "@/lib/reporting/user-cache-scope";
import type { AuthUser, TeamPermissions, TeamSummary } from "@/lib/teams-types";
import { AuthContext } from "./AuthContext";

function applyWpGateUser(gate: { id: number; email: string; displayName: string }): AuthUser {
  return {
    id: gate.id,
    email: gate.email,
    displayName: gate.displayName,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // Wave 0: no optimistic placeholder user from saved device auth.
  // The user is set only after the server verifies the session.
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTeam, setActiveTeam] = useState<TeamSummary | null>(null);
  const [permissions, setPermissions] = useState<TeamPermissions | null>(null);
  const [loading, setLoading] = useState(!AUTH_DISABLED);

  const applyMe = useCallback((data: Awaited<ReturnType<typeof fetchAuthMe>>) => {
    if (data.user) {
      setUser(data.user);
    } else if (data.username) {
      setUser({ id: 0, email: data.username, displayName: data.username });
    } else {
      setUser(null);
    }
    setActiveTeam(data.activeTeam ?? null);
    setPermissions(data.permissions ?? data.activeTeam?.permissions ?? null);
  }, []);

  const checkAuth = useCallback(async () => {
    if (AUTH_DISABLED) {
      setLoading(false);
      return;
    }
    clearLegacyDeviceAuth();
    const gated = isNeoDigitalWpGatedHost();
    try {
      if (gated) {
        const token = readAuthTokenFromLocation();
        if (token) {
          const gateUser = await consumeNeoDigitalWpAuthToken(token);
          if (gateUser) {
            writeStoredWpGate(gateUser);
            setUser(applyWpGateUser(gateUser));
            setActiveTeam(null);
            setPermissions(null);
            const cleaned = stripAuthParamFromUrl();
            if (typeof window !== "undefined" && cleaned !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
              window.history.replaceState(null, "", cleaned);
            }
            return;
          }
        }
        const stored = readStoredWpGate();
        if (stored) {
          setUser(applyWpGateUser(stored));
          setActiveTeam(null);
          setPermissions(null);
          return;
        }
        if (typeof window !== "undefined" && window.__NEO_PULSE_WP_LOGGED_IN__) {
          const shellUser = applyWpGateUser({
            id: 0,
            email: "wordpress@neodigital.ca",
            displayName: "Neo Digital",
          });
          writeStoredWpGate(shellUser);
          setUser(shellUser);
          setActiveTeam(null);
          setPermissions(null);
          return;
        }
      }

      const data = await fetchAuthMe();
      if (data.sessionToken) {
        setSessionToken(data.sessionToken);
      }
      if (data.user || data.username) {
        applyMe(data);
      } else if (!gated) {
        setUser(null);
        setActiveTeam(null);
        setPermissions(null);
      } else {
        setUser(null);
        setActiveTeam(null);
        setPermissions(null);
      }
    } catch {
      if (!gated || !readStoredWpGate()) {
        setUser(null);
        setActiveTeam(null);
        setPermissions(null);
      }
    } finally {
      setLoading(false);
    }
  }, [applyMe]);

  useEffect(() => {
    setActiveUserCacheScope(user?.id ?? null);
  }, [user?.id]);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const login = useCallback(
    async (email: string) => {
      const result = await loginWithEmail(email);
      if (result.ok && result.sessionToken) {
        setSessionToken(result.sessionToken);
        await checkAuth();
      }
      return result;
    },
    [checkAuth],
  );

  const logout = useCallback(async () => {
    clearDeviceAuth();
    clearStoredWpGate();
    await logoutApi();
    setUser(null);
    setActiveTeam(null);
    setPermissions(null);
    clearAllMasterInstructionsMemory();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        activeTeam,
        permissions,
        login,
        logout,
        checkAuth,
        setActiveTeam,
        setPermissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
