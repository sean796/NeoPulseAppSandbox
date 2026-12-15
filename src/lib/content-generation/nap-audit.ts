import type { WordPressSite } from "@/components/integrations/types";
import {
  findServiceAreaPageForPlace,
  inventoryRowsToWordPressLinkables,
  isServiceAreaUrl,
} from "@/lib/bulk/bulk-generation-wp-inventory";
import { getBulkGenerationWpInventoryIfReady } from "@/lib/bulk/bulk-generation-inventory-cache-store";
import { phoneDigits } from "@/lib/content-optimization/research-fact-check";

export const NAP_AUDIT_STEP_LABEL = "NAP audit";
/** Marker so upload sanitizer keeps Maps / location-page anchors. */
export const NAP_LINK_ATTR = "data-nap-link";

/** North-American style phones; avoids bare street numbers like "10615 170". */
const PHONE_RE =
  /(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const STREET_SUFFIX =
  "(?:street|st(?!\\.?\\s+(?:albert|paul|john|louis|catharines|charles|clair|james|joseph|thomas|mary|lawrence|vital|boniface)\\b)|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|way|court|ct|crescent|cres|highway|hwy|place|pl|trail|trl)\\.?";
/** 2-letter compass directions MUST come before 1-letter so "NW" never splits into "N" + stray "W". */
const STREET_DIR = "(?:ne|nw|se|sw|n|s|e|w)\\.?\\b";
/** Non-stop street token (prevents matching across prose words like "and no St. Albert"). */
const STREET_WORD = "(?!(?:and|or|no|not|with|without|in|at|for|to|from|near|the|a|an)\\b)[A-Za-z0-9.'\\-]+";
/** Street-like span: house number + up to 4 street tokens + street suffix + optional direction/city/postal. */
const ADDRESS_RE = new RegExp(
  String.raw`\b\d{1,6}[A-Za-z]?(?:\s+${STREET_WORD}){1,4}\s+${STREET_SUFFIX}\b` +
    String.raw`(?:\s+${STREET_DIR})?` +
    String.raw`(?:\s*,\s*[A-Za-z][A-Za-z\s.'\-]{1,40}){0,3}` +
    String.raw`(?:\s*,?\s*(?:[A-Z]{2}|[A-Za-z]{2,})\s+[A-Z]\d[A-Z]\s?\d[A-Z]\d|\s*,?\s*(?:[A-Z]{2}|[A-Za-z]{2,})\s+\d{5}(?:-\d{4})?)?`,
  "gi",
);

const PROTECTED_RE =
  /(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<a\b[^>]*>[\s\S]*?<\/a>)/gi;

export type NapLocationRow = {
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  isDefault: boolean;
  fullAddress: string;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatFullAddress(
  street: string,
  city: string,
  state: string,
  zip: string,
): string {
  const cityState = [city, state].filter(Boolean).join(", ");
  const tail = [cityState, zip].filter(Boolean).join(" ").trim();
  if (street && tail) return `${street}, ${tail}`;
  if (street) return street;
  if (tail) return tail;
  return "";
}

/** Profile locations with street paired to city (any location is valid). */
export function buildNapLocationRows(site?: WordPressSite | null): NapLocationRow[] {
  if (!site) return [];
  const nap = site.napInfo;
  const raw = [...(site.locations ?? []), ...(nap?.locations ?? [])];
  const seen = new Set<string>();
  const rows: NapLocationRow[] = [];
  for (const loc of raw) {
    const street = loc.address?.trim() ?? "";
    const city = loc.city?.trim() ?? "";
    const state = loc.state?.trim() ?? "";
    const zip = loc.zip?.trim() ?? "";
    const phone = loc.phone?.trim() ?? "";
    const email = loc.email?.trim() ?? "";
    const fullAddress = formatFullAddress(street, city, state, zip);
    if (!fullAddress && !phone && !email) continue;
    const key = `${street}|${city}|${phoneDigits(phone)}|${email.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      name: loc.name?.trim() || city || "Location",
      street,
      city,
      state,
      zip,
      phone,
      email,
      isDefault: Boolean(loc.isDefault),
      fullAddress,
    });
  }
  if (rows.length === 0 && (nap?.address || nap?.phone || nap?.email)) {
    const street = nap.address?.trim() ?? "";
    rows.push({
      name: nap.name?.trim() || site.name?.trim() || "Location",
      street,
      city: "",
      state: "",
      zip: "",
      phone: nap.phone?.trim() ?? "",
      email: nap.email?.trim() ?? "",
      isDefault: true,
      fullAddress: street,
    });
  }
  return rows;
}

export function pickLocationForContext(
  rows: NapLocationRow[],
  context: string,
): NapLocationRow | undefined {
  if (!rows.length) return undefined;
  const lower = context.toLowerCase();
  for (const row of rows) {
    if (row.city && lower.includes(row.city.toLowerCase())) return row;
  }
  return rows.find((r) => r.isDefault) ?? rows[0];
}

function phoneMatchesRow(digits: string, row: NapLocationRow): boolean {
  const p = phoneDigits(row.phone);
  if (!p || p.length < 7 || digits.length < 7) return false;
  return p === digits || p.endsWith(digits) || digits.endsWith(p);
}

function findPhoneRow(digits: string, rows: NapLocationRow[]): NapLocationRow | undefined {
  return rows.find((r) => phoneMatchesRow(digits, r));
}

function findEmailRow(email: string, rows: NapLocationRow[]): NapLocationRow | undefined {
  const lower = email.trim().toLowerCase();
  return rows.find((r) => r.email.trim().toLowerCase() === lower);
}

function addressMatchesRow(span: string, row: NapLocationRow): boolean {
  const a = row.street.trim().toLowerCase();
  const full = row.fullAddress.trim().toLowerCase();
  const s = span.trim().toLowerCase();
  if (!s) return false;
  if (a && (s.includes(a) || a.includes(s))) return true;
  if (full && (s.includes(full) || full.includes(s))) return true;
  return false;
}

function findAddressRow(span: string, rows: NapLocationRow[]): NapLocationRow | undefined {
  return rows.find((r) => addressMatchesRow(span, r));
}

function googleMapsSearchUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}

function samePageUrl(a: string, b?: string): boolean {
  if (!b?.trim()) return false;
  const norm = (u: string) => {
    try {
      const o = new URL(u.startsWith("http") ? u : `https://${u}`);
      return `${o.hostname.replace(/^www\./i, "").toLowerCase()}${o.pathname.replace(/\/+$/, "").toLowerCase() || "/"}`;
    } catch {
      return u.trim().toLowerCase().replace(/\/+$/, "");
    }
  };
  return norm(a) === norm(b);
}

function citySlug(city: string): string {
  return city
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Service-area or /location(s)/ page for the city; undefined when none or same as current page. */
export function findNapLocationPageHref(args: {
  city: string;
  siteId?: string;
  currentPageUrl?: string;
}): string | undefined {
  const city = args.city.trim();
  if (!city || !args.siteId) return undefined;
  const inventory = getBulkGenerationWpInventoryIfReady(args.siteId);
  if (!inventory?.length) return undefined;
  const linkables = inventoryRowsToWordPressLinkables(inventory);
  const placeHit = findServiceAreaPageForPlace(linkables, city);
  if (placeHit?.link && !samePageUrl(placeHit.link, args.currentPageUrl)) {
    return placeHit.link;
  }
  const slug = citySlug(city);
  if (!slug) return undefined;
  const cityLower = city.toLowerCase();
  for (const row of linkables) {
    const link = row.link.trim();
    if (!link) continue;
    const n = link.toLowerCase();
    const isLoc =
      isServiceAreaUrl(n) || n.includes("/location/") || n.includes("/locations/");
    if (!isLoc) continue;
    const titleHit = row.title.toLowerCase().includes(cityLower);
    const slugHit = n.includes(`/${slug}/`) || n.endsWith(`/${slug}`);
    if ((titleHit || slugHit) && !samePageUrl(link, args.currentPageUrl)) {
      return link;
    }
  }
  return undefined;
}

function addressHref(row: NapLocationRow, siteId?: string, currentPageUrl?: string): string {
  const page = findNapLocationPageHref({
    city: row.city,
    siteId,
    currentPageUrl,
  });
  if (page) return page;
  return googleMapsSearchUrl(row.fullAddress || row.street);
}

function napAnchor(href: string, label: string): string {
  const safeHref = href.replace(/"/g, "&quot;").replace(/&/g, "&amp;");
  const isMaps = /^https?:\/\/(?:www\.)?google\.com\/maps\//i.test(href);
  const blank = isMaps ? ' target="_blank" rel="nofollow noopener noreferrer"' : "";
  return `<a href="${safeHref}" ${NAP_LINK_ATTR}="1"${blank}>${escapeHtml(label)}</a>`;
}

function telAnchor(phoneDisplay: string): string {
  const digits = phoneDigits(phoneDisplay);
  if (digits.length < 7) return escapeHtml(phoneDisplay);
  return `<a href="tel:${digits}">${escapeHtml(phoneDisplay)}</a>`;
}

function mailtoAnchor(email: string): string {
  const e = email.trim();
  return `<a href="mailto:${escapeHtml(e)}">${escapeHtml(e)}</a>`;
}

function rewritePlainTextNode(
  text: string,
  rows: NapLocationRow[],
  siteId?: string,
  currentPageUrl?: string,
): string {
  if (!text) return text;
  const hasProfile = rows.length > 0;
  const context = text;

  // Addresses before phones so street numbers are not mistaken for tel runs.
  const withAddresses = text.replace(ADDRESS_RE, (raw) => {
    if (!hasProfile) return raw;
    const matched = findAddressRow(raw, rows);
    const row = matched ?? pickLocationForContext(rows, context);
    if (!row?.fullAddress && !row?.street) return raw;
    const label = row.fullAddress || row.street;
    const href = addressHref(row, siteId, currentPageUrl);
    return napAnchor(href, label);
  });

  const linkProtect = /(<a\b[^>]*>[\s\S]*?<\/a>)/gi;
  return withAddresses
    .split(linkProtect)
    .map((part) => {
      if (!part || /^<a\b/i.test(part)) return part;
      let chunk = part.replace(PHONE_RE, (raw) => {
        const digits = phoneDigits(raw);
        if (digits.length < 7) return raw;
        if (!hasProfile) return telAnchor(raw);
        const matched = findPhoneRow(digits, rows);
        const row = matched ?? pickLocationForContext(rows, context);
        const display = row?.phone?.trim() || raw;
        if (!phoneDigits(display)) return raw;
        return telAnchor(display);
      });
      chunk = chunk.replace(EMAIL_RE, (raw) => {
        if (!hasProfile) return mailtoAnchor(raw);
        const matched = findEmailRow(raw, rows);
        if (matched?.email) return mailtoAnchor(matched.email);
        const profileEmails = rows.map((r) => r.email).filter(Boolean);
        if (!profileEmails.length) return raw;
        const row = pickLocationForContext(rows, context);
        const email = row?.email?.trim() || profileEmails[0];
        return mailtoAnchor(email);
      });
      return chunk;
    })
    .join("");
}

function rewriteTextSegment(
  text: string,
  rows: NapLocationRow[],
  siteId?: string,
  currentPageUrl?: string,
): string {
  if (!text) return text;
  // Never run address/phone regexes inside HTML tag attributes.
  return text
    .split(/(<[^>]+>)/g)
    .map((chunk) => {
      if (!chunk || chunk.startsWith("<")) return chunk;
      return rewritePlainTextNode(chunk, rows, siteId, currentPageUrl);
    })
    .join("");
}

/**
 * Wrap bare phones (`tel:`) and emails (`mailto:`) so Opt editor and Update Post
 * always show/save them as links. Does not rewrite addresses or NAP profile values.
 */
export function ensureCommunicationLinksInHtml(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  PROTECTED_RE.lastIndex = 0;
  return src
    .split(PROTECTED_RE)
    .map((part) => {
      if (!part) return part;
      if (/^<(script|style|a)\b/i.test(part)) return part;
      return rewriteTextSegment(part, [], undefined, undefined);
    })
    .join("");
}

/**
 * Rewrite off-profile phones and addresses to a profile location, then link
 * phones (tel), emails (mailto), and addresses (location page or Google Maps).
 */
export function runNapAudit(input: {
  html: string;
  site?: WordPressSite | null;
  currentPageUrl?: string;
  onProgress?: (message: string) => void;
}): string {
  const html = input.html ?? "";
  if (!html.trim()) return html;
  input.onProgress?.(NAP_AUDIT_STEP_LABEL);

  const rows = buildNapLocationRows(input.site);
  const siteId = input.site?.id?.trim() || undefined;
  const currentPageUrl = input.currentPageUrl?.trim() || undefined;

  PROTECTED_RE.lastIndex = 0;
  const parts = html.split(PROTECTED_RE);
  return parts
    .map((part) => {
      if (!part) return part;
      if (/^<(script|style|a)\b/i.test(part)) return part;
      return rewriteTextSegment(part, rows, siteId, currentPageUrl);
    })
    .join("");
}
