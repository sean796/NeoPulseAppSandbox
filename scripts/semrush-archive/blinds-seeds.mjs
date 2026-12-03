/**
 * Blinds / window-treatments niche seed catalog, national competitors,
 * marketplace denylist, and country-first Semrush database resolver.
 */

/** National / multi-market blinds competitors to harvest (Wave 2). */
export const NATIONAL_COMPETITORS = {
  us: [
    "blinds.com",
    "budgetblinds.com",
    "hunterdouglas.com",
    "selectblinds.com",
    "theshadestore.com",
    "3dayblinds.com",
    "smithandnoble.com",
    "graberblinds.com",
    "normanusa.com",
    "lutron.com",
    "zebrablinds.com",
    "blindstogo.com",
    "gotchacovered.com",
    "bumblebeeblinds.com",
    "bloominblinds.com",
    "louvershop.com",
    "factorydirectblinds.com",
  ],
  ca: [
    "blinds.ca",
    "selectblindscanada.ca",
    "hunterdouglas.ca",
    "budgetblinds.ca",
    "alendel.com",
    "blindstogo.com",
    "zebrablinds.com",
  ],
};

/** Generic marketplaces / UGC to exclude from competitor enrichment. */
export const MARKETPLACE_DENYLIST = [
  "amazon.com",
  "amazon.ca",
  "homedepot.com",
  "homedepot.ca",
  "lowes.com",
  "wayfair.com",
  "wayfair.ca",
  "walmart.com",
  "walmart.ca",
  "pinterest.com",
  "reddit.com",
  "youtube.com",
  "facebook.com",
  "instagram.com",
  "ebay.com",
  "etsy.com",
  "ikea.com",
  "target.com",
  "costco.com",
  "costco.ca",
  "wikipedia.org",
  "yelp.com",
];

/**
 * Broad match seed phrases for phrase_fullsearch / phrase_questions.
 * Rotated across monthly runs via cursor-state.
 */
export const BLINDS_SEEDS = [
  "blinds",
  "window blinds",
  "custom blinds",
  "blinds near me",
  "blinds installation",
  "blinds repair",
  "motorized blinds",
  "smart blinds",
  "blackout blinds",
  "cellular blinds",
  "honeycomb blinds",
  "roller blinds",
  "roman blinds",
  "venetian blinds",
  "vertical blinds",
  "wood blinds",
  "faux wood blinds",
  "aluminum blinds",
  "plantation shutters",
  "window shutters",
  "custom shutters",
  "shutters near me",
  "interior shutters",
  "exterior shutters",
  "window shades",
  "roller shades",
  "roman shades",
  "cellular shades",
  "honeycomb shades",
  "zebra shades",
  "dual shades",
  "sheer shades",
  "blackout shades",
  "solar shades",
  "motorized shades",
  "smart shades",
  "window treatments",
  "custom window treatments",
  "window coverings",
  "custom window coverings",
  "drapes",
  "curtains",
  "custom drapery",
  "drapery near me",
  "hunter douglas",
  "hunter douglas blinds",
  "hunter douglas shades",
  "hunter douglas shutters",
  "silhouettes",
  "duettes",
  "pirouettes",
  "luminettes",
  "vignette",
  "sonnette",
  "powerview",
  "skirting boards blinds",
  "bay window blinds",
  "sliding door blinds",
  "patio door blinds",
  "french door blinds",
  "kitchen blinds",
  "bedroom blinds",
  "bathroom blinds",
  "office blinds",
  "commercial blinds",
];

/** Seeds prioritized for Wave 4 phrase_questions (FAQ / AISEO). */
export const BLINDS_QUESTION_SEEDS = [
  "blinds",
  "window blinds",
  "motorized blinds",
  "plantation shutters",
  "window shades",
  "roller shades",
  "cellular shades",
  "window treatments",
  "hunter douglas",
  "blackout blinds",
  "custom blinds",
  "blinds installation",
  "wood blinds",
  "faux wood blinds",
  "roman shades",
];

/**
 * Portfolio sites treated as blinds / window-treatments niche for Wave 1 competitor discovery
 * and Wave 2 local competitor enrichment.
 */
export const BLINDS_CLIENT_SLUGS = new Set([
  "advance-blinds",
  "blind-magic",
  "blinds-west",
  "custom-shades-of-london",
  "dm-interiors",
  "elite-shutters-shadings",
  "in-the-shade",
  "lindsey-blinds",
  "blind-spot",
  "shutter-spot",
  "superior-blinds",
  "tailored-interiors",
  "night-and-day-decor",
  "interiors-by-laura",
]);

/**
 * @param {string} domain
 * @returns {string}
 */
export function cleanDomain(domain) {
  return String(domain || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

/**
 * @param {string} domain
 * @param {string[]} [extraBlocked]
 */
export function isMarketplaceDomain(domain, extraBlocked = []) {
  const d = cleanDomain(domain);
  if (!d) return true;
  const list = [...MARKETPLACE_DENYLIST, ...extraBlocked].map(cleanDomain);
  return list.some((b) => d === b || d.endsWith(`.${b}`));
}

/**
 * Resolve Semrush database from client profile / seed.
 * Country from locations wins over TLD (Blind Magic .com -> ca).
 *
 * @param {{
 *   siteUrl?: string,
 *   domain?: string,
 *   serviceCountry?: string,
 *   locations?: Array<{ country?: string, isDefault?: boolean }>,
 * }} profile
 * @returns {"us"|"ca"}
 */
export function databaseFromProfile(profile) {
  const fromLocations = countryFromLocations(profile?.locations);
  if (fromLocations) return countryToDatabase(fromLocations);

  const service = String(profile?.serviceCountry || "").trim();
  if (service) return countryToDatabase(service);

  const host = cleanDomain(profile?.domain || profile?.siteUrl || "");
  if (host.endsWith(".ca")) return "ca";
  if (host.endsWith(".co.uk")) return "uk";
  if (host.endsWith(".com.au")) return "au";
  return "us";
}

/**
 * @param {Array<{ country?: string, isDefault?: boolean }>|undefined} locations
 * @returns {string}
 */
export function countryFromLocations(locations) {
  if (!Array.isArray(locations) || locations.length === 0) return "";
  const def = locations.find((l) => l && l.isDefault);
  const pick = def || locations[0];
  return String(pick?.country || "").trim();
}

/**
 * @param {string} country
 * @returns {"us"|"ca"|"uk"|"au"}
 */
export function countryToDatabase(country) {
  const c = String(country || "").trim().toLowerCase();
  if (!c) return "us";
  if (c === "ca" || c === "canada" || c.includes("canada")) return "ca";
  if (c === "uk" || c === "gb" || c.includes("united kingdom") || c.includes("england")) {
    return "uk";
  }
  if (c === "au" || c.includes("australia")) return "au";
  if (c === "us" || c === "usa" || c.includes("united states") || c.includes("america")) {
    return "us";
  }
  return "us";
}

/**
 * @param {string} slug
 */
export function isBlindsClientSlug(slug) {
  return BLINDS_CLIENT_SLUGS.has(String(slug || "").toLowerCase());
}

/**
 * Portfolio hosts to block when enriching competitors (don't treat sibling clients as competitors).
 * @param {Array<{ domain?: string, siteUrl?: string }>} profiles
 * @returns {string[]}
 */
export function portfolioBlockedHosts(profiles) {
  /** @type {Set<string>} */
  const out = new Set();
  for (const p of profiles || []) {
    const d = cleanDomain(p.domain || p.siteUrl || "");
    if (d) out.add(d);
  }
  return [...out];
}

/**
 * Pick seed slice for this month based on cursor index (rotate through catalog).
 * @param {string[]} seeds
 * @param {number} cursorIndex
 * @param {number} count
 */
export function rotateSeeds(seeds, cursorIndex, count) {
  if (!seeds.length || count <= 0) return [];
  const start = ((cursorIndex % seeds.length) + seeds.length) % seeds.length;
  /** @type {string[]} */
  const out = [];
  for (let i = 0; i < Math.min(count, seeds.length); i++) {
    out.push(seeds[(start + i) % seeds.length]);
  }
  return out;
}
