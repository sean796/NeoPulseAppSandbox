/**
 * WordPress login on neodigital.ca unlocks Pulse UI on pulse.neodigital.ca.
 * Reporting hub routes stay public and never enter this gate.
 */

export const NEO_DIGITAL_WP_ORIGIN = "https://neodigital.ca";
export const NEO_PULSE_WP_AUTH_PARAM = "neo_pulse_wp_auth";
export const NEO_PULSE_WP_GATE_STORAGE_KEY = "neo_pulse_wp_gate_v1";

const GATED_HOSTS = new Set(["pulse.neodigital.ca", "neo-pulse-static.onrender.com"]);

export type NeoDigitalWpGateUser = {
  id: number;
  email: string;
  displayName: string;
};

type StoredGate = {
  user: NeoDigitalWpGateUser;
  at: number;
};

/** True when this browser host should use Neo Digital WordPress login as the Pulse door. */
export function isNeoDigitalWpGatedHost(hostname?: string): boolean {
  const host = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : ""))
    .trim()
    .toLowerCase();
  return GATED_HOSTS.has(host);
}

/** Reporting hub: never require WordPress login. */
export function isPublicReportingPath(pathname: string): boolean {
  const path = pathname.split("?")[0] || "/";
  return (
    path === "/white-label" ||
    path.startsWith("/white-label/") ||
    path.startsWith("/client/") ||
    path === "/reporting" ||
    path.startsWith("/reporting/")
  );
}

export function readStoredWpGate(): NeoDigitalWpGateUser | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(NEO_PULSE_WP_GATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGate;
    if (!parsed?.user?.email) return null;
    return {
      id: Number(parsed.user.id) || 0,
      email: String(parsed.user.email),
      displayName: String(parsed.user.displayName || parsed.user.email),
    };
  } catch {
    return null;
  }
}

export function writeStoredWpGate(user: NeoDigitalWpGateUser): void {
  if (typeof sessionStorage === "undefined") return;
  const payload: StoredGate = { user, at: Date.now() };
  sessionStorage.setItem(NEO_PULSE_WP_GATE_STORAGE_KEY, JSON.stringify(payload));
}

export function clearStoredWpGate(): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(NEO_PULSE_WP_GATE_STORAGE_KEY);
}

export function buildNeoDigitalWpGateUrl(returnUrl: string): string {
  const u = new URL(`${NEO_DIGITAL_WP_ORIGIN}/neo-pulse-auth/`);
  u.searchParams.set("return", returnUrl);
  return u.toString();
}

export function stripAuthParamFromUrl(url: string = typeof window !== "undefined" ? window.location.href : ""): string {
  try {
    const u = new URL(url);
    u.searchParams.delete(NEO_PULSE_WP_AUTH_PARAM);
    return u.pathname + u.search + u.hash;
  } catch {
    return "/";
  }
}

export function currentReturnUrlForGate(): string {
  if (typeof window === "undefined") return "https://pulse.neodigital.ca/";
  const u = new URL(window.location.href);
  u.searchParams.delete(NEO_PULSE_WP_AUTH_PARAM);
  return u.toString();
}

export function readAuthTokenFromLocation(search: string = typeof window !== "undefined" ? window.location.search : ""): string | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const token = (params.get(NEO_PULSE_WP_AUTH_PARAM) || "").trim();
  return token || null;
}

export async function consumeNeoDigitalWpAuthToken(token: string): Promise<NeoDigitalWpGateUser | null> {
  const res = await fetch(`${NEO_DIGITAL_WP_ORIGIN}/wp-json/neo-pulse-wp/v1/pulse-gate/consume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    ok?: boolean;
    user?: { id?: number; email?: string; displayName?: string };
  };
  if (!data?.ok || !data.user?.email) return null;
  return {
    id: Number(data.user.id) || 0,
    email: String(data.user.email),
    displayName: String(data.user.displayName || data.user.email),
  };
}

/** Full-page redirect to neodigital.ca WordPress login / gate. */
export function redirectToNeoDigitalWpGate(returnUrl?: string): void {
  if (typeof window === "undefined") return;
  window.location.replace(buildNeoDigitalWpGateUrl(returnUrl ?? currentReturnUrlForGate()));
}
