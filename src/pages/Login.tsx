import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "@/contexts/AuthContext";
import { clearLegacyDeviceAuth } from "@/lib/auth-device";
import { AUTH_DISABLED } from "@/lib/auth-disabled";
import {
  currentReturnUrlForGate,
  isNeoDigitalWpGatedHost,
  redirectToNeoDigitalWpGate,
} from "@/lib/neo-digital-wp-gate";
import { LogIn } from "lucide-react";
import {
  NEO_PULSE_BRAND_LOCKUP_SRC,
} from "@/lib/neo-pulse-branding-assets";
import { RowButton } from "@/ui";

const DEFAULT_LOGIN_EMAIL = "sean@neodigital.ca";

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // ProtectedRoute sends deep-link visitors here with their target in
  // state.from; send them back there after sign-in instead of home.
  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const returnTo =
    from?.pathname && from.pathname !== "/login" && from.pathname !== "/register"
      ? `${from.pathname}${from.search ?? ""}`
      : "/";
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    clearLegacyDeviceAuth();
  }, []);

  useEffect(() => {
    if (AUTH_DISABLED) {
      navigate(returnTo, { replace: true });
      return;
    }
    if (isNeoDigitalWpGatedHost()) {
      const abs =
        typeof window !== "undefined"
          ? `${window.location.origin}${returnTo.startsWith("/") ? returnTo : `/${returnTo}`}`
          : currentReturnUrlForGate();
      redirectToNeoDigitalWpGate(abs);
      return;
    }
    if (!loading && user) navigate(returnTo, { replace: true });
  }, [user, loading, navigate, returnTo]);

  async function handleSignIn() {
    setError("");
    setSubmitting(true);
    try {
      const signInEmail = email.trim().toLowerCase() || DEFAULT_LOGIN_EMAIL;
      const result = await login(signInEmail);
      if (result.ok) {
        navigate(returnTo, { replace: true });
      } else {
        setError(result.error || "Could not sign in");
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground">Loading…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="neo-pulse-panel-neon w-full max-w-sm space-y-8 p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <img
            src={NEO_PULSE_BRAND_LOCKUP_SRC}
            alt="NEO Pulse"
            className="h-10 w-auto"
          />
        </div>
        <div className="space-y-dashboard">
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
            aria-label="Email"
            autoComplete="username"
            className="h-8 w-full rounded-none border-0 bg-zinc-900 px-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2"
          />
          <div className="min-h-[3rem]">
            <RowButton
              type="button"
              disabled={submitting}
              onClick={() => void handleSignIn()}
            >
              <LogIn className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-base text-foreground">
                {submitting ? "Signing in…" : "Sign in"}
              </span>
            </RowButton>
          </div>
          <p className="min-h-[1.5rem] text-base text-destructive" role="alert">
            {error || "\u00a0"}
          </p>
          <p className="text-center text-base text-muted-foreground">
            <a href="/terms-of-service" className="hover:underline">
              Terms of Service
            </a>
            {" · "}
            <a href="/privacy-policy" className="hover:underline">
              Privacy Policy
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
