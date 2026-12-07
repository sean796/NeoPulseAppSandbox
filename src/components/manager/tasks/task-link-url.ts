export function normalizeTaskLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 32) return null;
  }

  const lower = trimmed.toLowerCase();
  let candidate: string;
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    candidate = trimmed;
  } else if (trimmed.includes(":")) {
    // Reject non-http(s) schemes (javascript:, data:, mailto:, ftp:, etc.) unless it's host:port
    const colonIdx = trimmed.indexOf(":");
    const slashIdx = trimmed.indexOf("/");
    const beforeColon = trimmed.slice(0, colonIdx);
    const looksLikeHostPort = beforeColon.includes(".") && (slashIdx === -1 || colonIdx < slashIdx);
    if (!looksLikeHostPort) return null;
    candidate = `https://${trimmed}`;
  } else {
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function formatTaskLinkDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.startsWith("www.")
      ? parsed.hostname.slice(4)
      : parsed.hostname;
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
  } catch {
    return url;
  }
}
