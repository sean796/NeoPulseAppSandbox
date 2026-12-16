import { faviconUrlForHost } from "@/lib/position-check/favicon-url";
import { isGoogleGotoUrl, isGoogleHost } from "@/lib/position-check/google-host";
import { hostMatchesClient, normalizeHost } from "@/lib/position-check/match-client-domain";
import { cleanAiOverviewText } from "@/lib/position-check/ai-overview-text";
import { websiteNameMatchesClient } from "@/lib/position-check/match-client-domain";
import type {
  NormalizedSerpItem,
  NormalizedSerpItemType,
  PositionCheckSummary,
  SerpAdExtension,
  SerpLocalPlace,
  SerpPaaItem,
  SerpShoppingProduct,
} from "@/components/position-check/position-check-types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

/** DFS packs that must never become fake blue links (e.g. title "Images"). */
const DROP_SERP_PACK_TYPES = new Set([
  "images",
  "images_pack",
  "google_images",
  "video",
  "videos",
  "short_videos",
  "video_carousel",
  "carousel",
  "knowledge_graph",
  "knowledge",
  "twitter",
  "top_stories",
  "news",
  "recipes",
  "jobs",
  "events",
  "app",
  "perspectives",
  "discussions_and_forums",
  "mention_carousel",
  "find_results_on",
  "compare_sites",
]);

function mapType(raw: string): NormalizedSerpItemType {
  switch (raw) {
    case "organic":
      return "organic";
    case "paid":
    case "local_services":
    case "paid_local_services":
      return "paid";
    case "shopping":
    case "shops_list":
    case "popular_products":
      return "shopping";
    case "local_pack":
      return "local_pack";
    case "people_also_ask":
      return "people_also_ask";
    case "related_searches":
      return "related_searches";
    case "featured_snippet":
      return "featured_snippet";
    case "ai_overview":
    case "ai_overview_element":
      return "ai_overview";
    default:
      return "other";
  }
}

function hasHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

/** First non-Google http(s) URL embedded in a DFS breadcrumb string. */
function firstRealUrlFromBreadcrumb(breadcrumb: string): string {
  const parts = breadcrumb.split(/\s*[›»>]\s*|\s+\|\s+/);
  for (const part of parts) {
    const bit = part.trim();
    if (!/^https?:\/\//i.test(bit)) continue;
    try {
      const host = new URL(bit).hostname;
      if (host && !isGoogleHost(host)) return bit.split(/\s/)[0] || bit;
    } catch {
      /* skip */
    }
  }
  return "";
}

/**
 * DFS organic rows often use google.com/goto (or google.ca/goto) redirect URLs.
 * Prefer the real destination from the breadcrumb when present.
 */
function resolveOrganicUrl(url: string, breadcrumb: string): string {
  if (!isGoogleGotoUrl(url)) return url;
  return firstRealUrlFromBreadcrumb(breadcrumb) || url;
}

/**
 * Recover the real site host from domain / url / website_name / breadcrumb.
 */
function resolveOrganicDomain(
  domain: string,
  url: string,
  breadcrumb: string,
  websiteName = "",
): string {
  const fromDomain = normalizeHost(domain);
  if (fromDomain && !isGoogleHost(fromDomain)) return fromDomain;
  const fromUrl = normalizeHost(url);
  if (fromUrl && !isGoogleHost(fromUrl)) return fromUrl;
  // Prefer website_name with a real TLD before crumbs — DFS often puts google.com/goto in the crumb.
  const nameHost = normalizeHost(websiteName);
  if (nameHost.includes(".") && !isGoogleHost(nameHost)) return nameHost;
  const fromCrumbUrl = firstRealUrlFromBreadcrumb(breadcrumb);
  if (fromCrumbUrl) return normalizeHost(fromCrumbUrl);
  const crumbParts = breadcrumb.split(/\s*[›»>]\s*|\s+\|\s+/);
  for (const part of crumbParts) {
    const fromCrumb = normalizeHost(part.trim());
    if (fromCrumb && !isGoogleHost(fromCrumb) && fromCrumb.includes(".")) {
      return fromCrumb;
    }
  }
  return fromDomain || fromUrl;
}

/** Local-pack description often starts with "123 Main St · (780) …". */
function addressFromLocalDescription(description: string, phone: string): string {
  const firstLine = description.split(/\n/)[0]?.trim() || "";
  if (!firstLine) return "";
  const beforeDot = firstLine.split(/\s*[·•|]\s*/)[0]?.trim() || "";
  if (!beforeDot) return "";
  if (phone && beforeDot.includes(phone)) return "";
  if (/^\+?\d[\d\s().-]{6,}$/.test(beforeDot)) return "";
  return beforeDot;
}

function extractRating(row: Record<string, unknown>): { rating: number | null; votes: number | null } {
  const ratingObj = asRecord(row.rating);
  const rating =
    asNumber(ratingObj.value) ??
    asNumber(ratingObj.rating_value) ??
    asNumber(row.rating) ??
    null;
  const votes =
    asNumber(ratingObj.votes_count) ??
    asNumber(ratingObj.rating_count) ??
    asNumber(row.reviews_count) ??
    null;
  return { rating, votes };
}

function extractThumbnails(row: Record<string, unknown>): string[] {
  const out: string[] = [];
  const single =
    asString(row.image) ||
    asString(row.thumbnail) ||
    asString(asRecord(row.image).url) ||
    asString(asRecord(row.thumbnail).url);
  if (single) out.push(single);
  const images = Array.isArray(row.images) ? row.images : [];
  for (const img of images) {
    if (typeof img === "string" && img.trim()) out.push(img.trim());
    else {
      const r = asRecord(img);
      const url = asString(r.url) || asString(r.image_url) || asString(r.thumbnail);
      if (url) out.push(url);
    }
  }
  return [...new Set(out)].slice(0, 6);
}

function extractSitelinks(row: Record<string, unknown>): { title: string; url: string }[] {
  const links = Array.isArray(row.links) ? row.links : [];
  return links
    .map((link) => {
      const r = asRecord(link);
      return { title: asString(r.title), url: asString(r.url) };
    })
    .filter((l) => l.title || l.url)
    .slice(0, 8);
}

function extractAdExtensions(row: Record<string, unknown>): SerpAdExtension[] {
  const sources = [
    ...(Array.isArray(row.links) ? row.links : []),
    ...(Array.isArray(row.extensions) ? row.extensions : []),
    ...(Array.isArray(row.extra) ? row.extra : []),
  ];
  return sources
    .map((link) => {
      const r = asRecord(link);
      return {
        title: asString(r.title) || asString(r.description) || asString(r.text),
        url: asString(r.url),
      };
    })
    .filter((l) => l.title)
    .slice(0, 8);
}

function extractLocalPlace(
  item: unknown,
  highlightDomain: string,
): SerpLocalPlace | null {
  const r = asRecord(item);
  const title = asString(r.title);
  const url = asString(r.url) || asString(r.domain);
  if (!title && !url) return null;
  const { rating, votes } = extractRating(r);
  const gps = asRecord(r.gps_coordinates);
  const latitude = asNumber(gps.latitude) ?? asNumber(r.latitude);
  const longitude = asNumber(gps.longitude) ?? asNumber(r.longitude);
  const domain = asString(r.domain) || normalizeHost(url);
  const isClientHit = hostMatchesClient(url || domain, highlightDomain);
  const workHours = asRecord(r.work_hours);
  const statusCore =
    asString(workHours.current_status) ||
    asString(r.work_hours_status) ||
    (typeof r.is_closed === "boolean" ? (r.is_closed ? "Closed" : "Open now") : "");
  // open_until / opens_at may be objects on DFS Maps; only take plain strings.
  const statusTime =
    asString(workHours.open_until) ||
    asString(workHours.opens_at) ||
    asString(r.open_hours) ||
    "";
  const phone = asString(r.phone);
  const description = asString(r.description) || asString(r.snippet);
  let openStatus =
    statusCore && statusTime && !statusCore.includes(statusTime)
      ? `${statusCore} · ${statusTime}`
      : statusCore || statusTime;
  if (!openStatus && description) {
    // Organic local_pack rows pack hours into description lines: "Open · Closes 5 p.m."
    const hourLine = description
      .split(/\n/)
      .map((line) => line.trim())
      .find((line) => /^(open|closed|opens)/i.test(line));
    if (hourLine) openStatus = hourLine;
  }

  const categoryIds = Array.isArray(r.category_ids)
    ? r.category_ids.map((c) => asString(c)).filter(Boolean)
    : [];
  const category =
    asString(r.category) ||
    asString(r.category_name) ||
    asString(asRecord(r.category).name) ||
    categoryIds[0] ||
    "";

  const address =
    asString(r.address) ||
    asString(asRecord(r.address_info).address) ||
    addressFromLocalDescription(description, phone);
  const justificationFromArray = (() => {
    const raw = r.local_justifications ?? r.justifications ?? r.reviews;
    if (typeof raw === "string") return raw;
    if (!Array.isArray(raw) || raw.length === 0) return "";
    const first = asRecord(raw[0]);
    return (
      asString(first.text) ||
      asString(first.description) ||
      asString(first.snippet) ||
      asString(first.title) ||
      asString(raw[0])
    );
  })();
  // Local pack description often mixes address / hours / review — keep as review when not the address.
  const reviewSnippet =
    justificationFromArray ||
    (description && description !== address && !description.startsWith(address)
      ? description
      : "");

  const thumb =
    extractThumbnails(r)[0] ||
    asString(r.main_image) ||
    asString(asRecord(r.main_image).image_url) ||
    asString(asRecord(r.main_image).url) ||
    asString(r.original_image) ||
    asString(r.image_url) ||
    asString(r.logo) ||
    asString(asRecord(r.logo).url) ||
    "";

  return {
    title,
    url,
    domain,
    category,
    rating,
    votes,
    address,
    phone,
    openStatus,
    reviewSnippet,
    thumbnail: thumb,
    latitude,
    longitude,
    isSponsored: Boolean(r.is_paid) || asString(r.type).includes("paid"),
    isClientHit,
  };
}

function extractLocalItems(
  row: Record<string, unknown>,
  highlightDomain: string,
): SerpLocalPlace[] {
  const items = Array.isArray(row.items) ? row.items : [];
  return items
    .map((item) => extractLocalPlace(item, highlightDomain))
    .filter((p): p is SerpLocalPlace => p != null)
    .slice(0, 10);
}

function extractPaa(row: Record<string, unknown>): SerpPaaItem[] {
  const items = Array.isArray(row.items) ? row.items : [];
  return items
    .map((item) => {
      const r = asRecord(item);
      const question = asString(r.title) || asString(r.question);
      const expanded = asRecord(r.expanded_element);
      const answer =
        asString(r.description) ||
        asString(r.snippet) ||
        asString(expanded.description) ||
        asString(expanded.text) ||
        "";
      return { question, answer };
    })
    .filter((p) => p.question)
    .slice(0, 8);
}

function extractRelated(row: Record<string, unknown>): string[] {
  const items = Array.isArray(row.items) ? row.items : [];
  return items
    .map((item) => {
      if (typeof item === "string") return item.trim();
      const r = asRecord(item);
      return asString(r.title) || asString(r.query);
    })
    .filter(Boolean)
    .slice(0, 10);
}

function formatPrice(priceObj: Record<string, unknown>, fallback: unknown): string {
  return (
    asString(priceObj.current) ||
    asString(priceObj.displayed_price) ||
    asString(priceObj.amount) ||
    asString(fallback) ||
    ""
  );
}

function extractAiOverviewBody(row: Record<string, unknown>): string {
  const markdown = asString(row.markdown);
  if (markdown) return cleanAiOverviewText(markdown);
  const direct = asString(row.description) || asString(row.snippet);
  if (direct) return cleanAiOverviewText(direct);
  const items = Array.isArray(row.items) ? row.items : [];
  const parts: string[] = [];
  for (const item of items) {
    const r = asRecord(item);
    const chunk =
      asString(r.markdown) ||
      asString(r.text) ||
      asString(r.description) ||
      asString(r.title) ||
      asString(r.snippet);
    if (chunk) parts.push(chunk);
    const nested = Array.isArray(r.items) ? r.items : [];
    for (const child of nested) {
      const c = asRecord(child);
      const inner =
        asString(c.markdown) ||
        asString(c.text) ||
        asString(c.description) ||
        asString(c.title) ||
        asString(c.snippet);
      if (inner) parts.push(inner);
    }
  }
  return cleanAiOverviewText(parts.filter(Boolean).join("\n\n"));
}

/** DFS `ai_overview.references` (+ nested element refs) → sitelinks for citation URLs. */
function extractAiOverviewReferences(
  row: Record<string, unknown>,
): { title: string; url: string }[] {
  const collected: { title: string; url: string }[] = [];
  const pushRefs = (raw: unknown) => {
    if (!Array.isArray(raw)) return;
    for (const ref of raw) {
      const r = asRecord(ref);
      const url = asString(r.url);
      const title =
        asString(r.source) || asString(r.title) || asString(r.domain) || url;
      if (url || title) collected.push({ title, url });
    }
  };
  pushRefs(row.references);
  const items = Array.isArray(row.items) ? row.items : [];
  for (const item of items) {
    const r = asRecord(item);
    pushRefs(r.references);
    pushRefs(r.links);
  }
  const seen = new Set<string>();
  return collected
    .filter((l) => {
      const key = (l.url || l.title).toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

function extractShoppingProducts(row: Record<string, unknown>): SerpShoppingProduct[] {
  const items = Array.isArray(row.items) ? row.items : [row];
  return items
    .map((item) => {
      const r = asRecord(item);
      const { rating, votes } = extractRating(r);
      const priceObj = asRecord(r.price);
      const title = asString(r.title);
      if (!title) return null;
      return {
        title,
        url: asString(r.url),
        price: formatPrice(priceObj, r.price),
        priceWas:
          asString(priceObj.regular_price) ||
          asString(priceObj.old) ||
          asString(priceObj.was) ||
          asString(r.old_price) ||
          "",
        merchant: asString(r.seller) || asString(r.merchant) || asString(r.domain),
        rating,
        votes,
        thumbnail: extractThumbnails(r)[0] || "",
      };
    })
    .filter((p): p is SerpShoppingProduct => p != null)
    .slice(0, 12);
}

function emptyItem(
  partial: Partial<NormalizedSerpItem> & Pick<NormalizedSerpItem, "id" | "type">,
): NormalizedSerpItem {
  return {
    rankAbsolute: null,
    rankGroup: null,
    title: "",
    url: "",
    domain: "",
    websiteName: "",
    breadcrumb: "",
    favicon: "",
    snippet: "",
    isClientHit: false,
    phone: "",
    address: "",
    openStatus: "",
    rating: null,
    votes: null,
    thumbnails: [],
    adExtensions: [],
    sitelinks: [],
    localItems: [],
    paaItems: [],
    relatedQueries: [],
    shoppingProducts: [],
    price: "",
    priceWas: "",
    merchant: "",
    category: "",
    mapUrl: "",
    ...partial,
  };
}

function groupConsecutiveLocalPacks(items: NormalizedSerpItem[]): NormalizedSerpItem[] {
  const out: NormalizedSerpItem[] = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i]!;
    if (item.type !== "local_pack") {
      out.push(item);
      i += 1;
      continue;
    }
    const merged: NormalizedSerpItem = {
      ...item,
      localItems: [...item.localItems],
    };
    i += 1;
    while (i < items.length && items[i]?.type === "local_pack") {
      const next = items[i]!;
      merged.localItems.push(...next.localItems);
      if (next.isClientHit) merged.isClientHit = true;
      if (!merged.mapUrl && next.mapUrl) merged.mapUrl = next.mapUrl;
      if (merged.rankAbsolute == null && next.rankAbsolute != null) {
        merged.rankAbsolute = next.rankAbsolute;
      }
      if (merged.rankGroup == null && next.rankGroup != null) {
        merged.rankGroup = next.rankGroup;
      }
      i += 1;
    }
    out.push(merged);
  }
  return out;
}

function normalizeOne(
  raw: unknown,
  index: number,
  highlightDomain: string,
): NormalizedSerpItem | null {
  const row = asRecord(raw);
  const rawType = asString(row.type).toLowerCase();
  if (DROP_SERP_PACK_TYPES.has(rawType)) {
    return null;
  }
  let type = mapType(rawType);
  const url = asString(row.url);
  const title = asString(row.title);
  const breadcrumbArrEarly = Array.isArray(row.breadcrumb) ? row.breadcrumb : null;
  const breadcrumbEarly =
    asString(row.breadcrumb) ||
    (breadcrumbArrEarly
      ? breadcrumbArrEarly
          .map((b) => {
            const crumb = asRecord(b);
            return asString(crumb.url) || asString(crumb.title) || asString(b);
          })
          .filter(Boolean)
          .join(" › ")
      : "");
  const websiteName =
    asString(row.website_name) || asString(row.pre_snippet) || "";
  const resolvedUrl = resolveOrganicUrl(url, breadcrumbEarly);
  let domain =
    resolveOrganicDomain(
      asString(row.domain),
      resolvedUrl,
      breadcrumbEarly,
      websiteName,
    ) ||
    asString(row.domain) ||
    normalizeHost(resolvedUrl);

  if (type === "other") {
    const nested = Array.isArray(row.items) ? row.items : [];
    const looksLocal = nested.some((item) => {
      const r = asRecord(item);
      const gps = asRecord(r.gps_coordinates);
      return (
        asNumber(gps.latitude) != null ||
        asNumber(r.latitude) != null ||
        asString(r.address) !== "" ||
        asString(r.phone) !== ""
      );
    });
    if (looksLocal) {
      type = "local_pack";
    } else if (!title && !url && nested.length === 0) {
      return null;
    } else if (!title && !url && nested.length > 0) {
      // Unknown pack without a clear local shape — skip (do not invent organic).
      return null;
    } else if (hasHttpUrl(url) && title) {
      // Only promote unknowns that look like real blue links.
      type = "organic";
    } else {
      return null;
    }
  }

  if (
    (type === "organic" || type === "featured_snippet") &&
    (!hasHttpUrl(resolvedUrl) || !title)
  ) {
    return null;
  }

  const { rating, votes } = extractRating(row);
  let localItems =
    type === "local_pack" ? extractLocalItems(row, highlightDomain) : [];
  if (type === "local_pack" && localItems.length === 0) {
    const single = extractLocalPlace(row, highlightDomain);
    if (single) localItems = [single];
    else return null;
  }
  const sitelinks =
    type === "ai_overview"
      ? extractAiOverviewReferences(row)
      : extractSitelinks(row);
  const isClientHit =
    (type === "organic" ||
      type === "paid" ||
      type === "featured_snippet" ||
      type === "local_pack" ||
      type === "ai_overview") &&
    (hostMatchesClient(domain, highlightDomain) ||
      hostMatchesClient(resolvedUrl, highlightDomain) ||
      websiteNameMatchesClient(websiteName, highlightDomain) ||
      localItems.some((loc) => loc.isClientHit) ||
      sitelinks.some((link) => hostMatchesClient(link.url, highlightDomain)));

  const breadcrumb = breadcrumbEarly;

  let address = asString(row.address);
  const phone = asString(row.phone);
  if (type === "local_pack" && !address) {
    address = addressFromLocalDescription(
      asString(row.description) || asString(row.snippet),
      phone,
    );
  }

  return emptyItem({
    id: `${type}-${index}-${asNumber(row.rank_absolute) ?? index}`,
    type,
    rankAbsolute: asNumber(row.rank_absolute),
    rankGroup: asNumber(row.rank_group),
    title,
    url: resolvedUrl,
    domain,
    websiteName: websiteName || domain,
    breadcrumb,
    favicon:
      asString(row.favicon) ||
      asString(asRecord(row.favicon).url) ||
      faviconUrlForHost(domain),
    snippet:
      type === "ai_overview"
        ? extractAiOverviewBody(row)
        : asString(row.description) || asString(row.snippet),
    isClientHit,
    phone,
    address,
    openStatus: asString(asRecord(row.work_hours).current_status) || asString(row.is_closed),
    rating,
    votes,
    thumbnails: extractThumbnails(row),
    adExtensions: type === "paid" ? extractAdExtensions(row) : [],
    sitelinks,
    localItems,
    paaItems: type === "people_also_ask" ? extractPaa(row) : [],
    relatedQueries: type === "related_searches" ? extractRelated(row) : [],
    shoppingProducts: type === "shopping" ? extractShoppingProducts(row) : [],
    price: formatPrice(asRecord(row.price), row.price),
    priceWas:
      asString(asRecord(row.price).regular_price) ||
      asString(asRecord(row.price).old) ||
      asString(row.old_price) ||
      "",
    merchant: asString(row.seller) || asString(row.merchant),
    category:
      asString(row.category) ||
      asString(row.category_name) ||
      asString(asRecord(row.category).name) ||
      "",
  });
}

/** Pull place rows from DFS maps live advanced `mapsRaw`. */
export function normalizeMapsRawPlaces(
  mapsRaw: unknown,
  highlightDomain: string,
): SerpLocalPlace[] {
  const root = asRecord(mapsRaw);
  const task = asRecord((Array.isArray(root.tasks) ? root.tasks[0] : null) ?? null);
  const result = asRecord((Array.isArray(task.result) ? task.result[0] : null) ?? null);
  const items = Array.isArray(result.items) ? result.items : [];
  const places: SerpLocalPlace[] = [];
  items.forEach((item) => {
    const place = extractLocalPlace(item, highlightDomain);
    if (place) places.push(place);
  });
  return places.slice(0, 12);
}

export function normalizeSerpItems(
  rawItems: unknown[],
  highlightDomain: string,
  mapsRaw?: unknown,
): NormalizedSerpItem[] {
  const out: NormalizedSerpItem[] = [];
  let pendingMapUrl = "";
  rawItems.forEach((raw, index) => {
    const row = asRecord(raw);
    const rawType = asString(row.type);
    if (rawType === "map") {
      const mapLink = asString(row.url);
      if (mapLink) pendingMapUrl = mapLink;
      return;
    }
    const item = normalizeOne(raw, index, highlightDomain);
    if (!item) return;
    if (item.type === "local_pack" && pendingMapUrl) {
      item.mapUrl = pendingMapUrl;
      pendingMapUrl = "";
    }
    out.push(item);
  });
  const grouped = groupConsecutiveLocalPacks(out);
  if (pendingMapUrl) {
    const pack = grouped.find((i) => i.type === "local_pack");
    if (pack && !pack.mapUrl) pack.mapUrl = pendingMapUrl;
  }

  if (mapsRaw != null) {
    const mapPlaces = normalizeMapsRawPlaces(mapsRaw, highlightDomain);
    if (mapPlaces.length > 0) {
      const existingPack = grouped.find((i) => i.type === "local_pack");
      if (existingPack) {
        mergeMapsPlacesIntoPack(existingPack.localItems, mapPlaces);
        if (mapPlaces.some((p) => p.isClientHit)) existingPack.isClientHit = true;
      } else {
        grouped.unshift(
          emptyItem({
            id: `local_pack-maps-0`,
            type: "local_pack",
            title: "Places",
            localItems: mapPlaces,
            isClientHit: mapPlaces.some((p) => p.isClientHit),
          }),
        );
      }
    }
  }

  return grouped;
}

function placeKey(title: string, url: string): string {
  return `${title.trim().toLowerCase()}|${normalizeHost(url)}`;
}

/** Collapse &/punctuation so pack + Maps titles can match for photo merge. */
function normalizePlaceTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findPackPlaceForMaps(
  localItems: SerpLocalPlace[],
  byTitle: Map<string, SerpLocalPlace>,
  mp: SerpLocalPlace,
): SerpLocalPlace | undefined {
  const exact =
    byTitle.get(placeKey(mp.title, mp.url)) ||
    byTitle.get(mp.title.trim().toLowerCase()) ||
    byTitle.get(normalizePlaceTitle(mp.title));
  if (exact) return exact;
  const mapNorm = normalizePlaceTitle(mp.title);
  if (!mapNorm) return undefined;
  return localItems.find((p) => {
    const packNorm = normalizePlaceTitle(p.title);
    if (!packNorm) return false;
    return packNorm === mapNorm || packNorm.includes(mapNorm) || mapNorm.includes(packNorm);
  });
}

/** Enrich organic local_pack rows with Maps lat/lng + thumbs; append unmatched Maps places. */
function mergeMapsPlacesIntoPack(
  localItems: SerpLocalPlace[],
  mapPlaces: SerpLocalPlace[],
): void {
  const byTitle = new Map<string, SerpLocalPlace>();
  for (const p of localItems) {
    byTitle.set(p.title.trim().toLowerCase(), p);
    byTitle.set(placeKey(p.title, p.url), p);
    const norm = normalizePlaceTitle(p.title);
    if (norm) byTitle.set(norm, p);
  }
  for (const mp of mapPlaces) {
    const hit = findPackPlaceForMaps(localItems, byTitle, mp);
    if (hit) {
      if (hit.latitude == null && mp.latitude != null) hit.latitude = mp.latitude;
      if (hit.longitude == null && mp.longitude != null) hit.longitude = mp.longitude;
      if (!hit.thumbnail && mp.thumbnail) hit.thumbnail = mp.thumbnail;
      if (!hit.address && mp.address) hit.address = mp.address;
      if (!hit.category && mp.category) hit.category = mp.category;
      if (!hit.phone && mp.phone) hit.phone = mp.phone;
      if (!hit.openStatus && mp.openStatus) hit.openStatus = mp.openStatus;
      if (mp.isClientHit) hit.isClientHit = true;
      continue;
    }
    localItems.push(mp);
  }
}

export function buildPositionCheckSummary(
  items: NormalizedSerpItem[],
  seResultsCount: number,
  checkUrl: string,
): PositionCheckSummary {
  let bestOrganicRank: number | null = null;
  let bestLocalPackRank: number | null = null;
  let bestAiOverviewRank: number | null = null;
  let clientHitCount = 0;

  for (const item of items) {
    if (item.type === "ai_overview") {
      const rank = item.rankGroup ?? item.rankAbsolute ?? 1;
      if (bestAiOverviewRank == null || rank < bestAiOverviewRank) {
        bestAiOverviewRank = rank;
      }
      if (item.isClientHit) clientHitCount += 1;
      continue;
    }
    if (item.type === "local_pack") {
      item.localItems.forEach((place, index) => {
        if (!place.isClientHit) return;
        clientHitCount += 1;
        // Google Local pack pin order (1–3), not the pack’s SERP absolute rank.
        const placeRank = index + 1;
        if (bestLocalPackRank == null || placeRank < bestLocalPackRank) {
          bestLocalPackRank = placeRank;
        }
      });
      if (
        bestLocalPackRank == null &&
        item.isClientHit &&
        item.localItems.length === 0
      ) {
        bestLocalPackRank = 1;
        clientHitCount += 1;
      }
      continue;
    }
    if (!item.isClientHit) continue;
    clientHitCount += 1;
    if (item.type === "organic" || item.type === "featured_snippet") {
      const rank = item.rankGroup ?? item.rankAbsolute;
      if (rank != null && (bestOrganicRank == null || rank < bestOrganicRank)) {
        bestOrganicRank = rank;
      }
    }
  }

  return {
    bestOrganicRank,
    bestLocalPackRank,
    bestAiOverviewRank,
    seResultsCount,
    checkUrl,
    clientHitCount,
  };
}
