import type { PositionCheckFormState } from "@/components/position-check/position-check-types";
import { composeLocationName } from "@/lib/position-check/location-options";

/** Map sidebar country to Google `gl` (market). */
export function googleGlForCountry(country: string): string {
  const c = country.trim().toLowerCase();
  if (c === "canada") return "ca";
  if (c === "united states" || c === "usa" || c === "us") return "us";
  if (c === "united kingdom" || c === "uk" || c === "great britain") return "uk";
  if (c === "australia") return "au";
  if (c === "new zealand") return "nz";
  if (c === "ireland") return "ie";
  return "us";
}

/**
 * Whitespark-style `w+` UULE for a Google Ads canonical location name
 * (`City,Region,Country` with no spaces after commas).
 */
export function encodeGoogleUule(canonicalName: string): string {
  const name = canonicalName.trim();
  if (!name) return "";
  const nameBytes = new TextEncoder().encode(name);
  if (nameBytes.length === 0 || nameBytes.length > 255) return "";
  const payload = new Uint8Array(6 + nameBytes.length);
  payload[0] = 8;
  payload[1] = 2;
  payload[2] = 16;
  payload[3] = 32;
  payload[4] = 34;
  payload[5] = nameBytes.length;
  payload.set(nameBytes, 6);
  let binary = "";
  for (let i = 0; i < payload.length; i += 1) {
    binary += String.fromCharCode(payload[i]!);
  }
  const b64 = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `w+${b64}`;
}

/**
 * Live Google SERP URL (first page only) matching Position Check sidebar
 * keyword + location via UULE (Whitespark method).
 */
export function buildGoogleVerifySearchUrl(form: PositionCheckFormState): string | null {
  const keyword = form.keyword.trim();
  const location = composeLocationName(
    form.locationCity,
    form.locationRegion,
    form.locationCountry,
  );
  if (!keyword || !form.locationCity.trim() || !form.locationCountry.trim()) {
    return null;
  }
  const uule = encodeGoogleUule(location);
  if (!uule) return null;

  const gl = googleGlForCountry(form.locationCountry);
  const hl = (form.languageCode.trim() || "en").toLowerCase();
  const seHost = form.seDomain.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const host = seHost || "www.google.com";

  const url = new URL(`https://${host}/search`);
  url.searchParams.set("q", keyword);
  url.searchParams.set("hl", hl);
  url.searchParams.set("gl", gl);
  url.searchParams.set("uule", uule);
  // First page only: do not set start=
  return url.toString();
}
