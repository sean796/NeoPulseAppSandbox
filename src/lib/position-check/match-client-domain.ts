/** Normalize a URL or host to a lowercase registrable-looking host (no www). */
export function normalizeHost(urlOrHost: string): string {
  const raw = urlOrHost.trim().toLowerCase();
  if (!raw) return "";
  let host = raw;
  if (raw.includes("://") || raw.startsWith("//")) {
    try {
      const href = raw.startsWith("//") ? `https:${raw}` : raw;
      host = new URL(href).hostname;
    } catch {
      host = raw.replace(/^https?:\/\//, "").split("/")[0] ?? raw;
    }
  } else {
    host = raw.split("/")[0] ?? raw;
  }
  host = host.replace(/:\d+$/, "");
  if (host.startsWith("www.")) host = host.slice(4);
  return host;
}

/** True when item host equals highlight, or is a subdomain of highlight, or vice versa for apex match. */
export function hostMatchesClient(itemHostOrUrl: string, highlightDomain: string): boolean {
  const item = normalizeHost(itemHostOrUrl);
  const target = normalizeHost(highlightDomain);
  if (!item || !target) return false;
  if (item === target) return true;
  if (item.endsWith(`.${target}`)) return true;
  if (target.endsWith(`.${item}`)) return true;
  return false;
}
