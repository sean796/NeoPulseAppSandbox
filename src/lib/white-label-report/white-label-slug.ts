/** Slug for White Label / reporting URLs (display name, not wp-* accounting id). */
export function clientReportSitePathSegmentFromDisplayName(siteDisplayName: string): string {
  const base = siteDisplayName
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "client";
}
