/**
 * DataForSEO city location_code + GPS for Position Check.
 * Literal "near me" + name-only geo returns hollow national junk half the time.
 * Rewrite "near me" → "near {City}". Organic uses city location_name; Maps uses GPS zoom.
 */

export type PositionCheckCityGeo = {
  locationCode: number;
  /** DFS organic format: latitude,longitude,radius_meters */
  coordinate: string;
};

/** City-scale organic GPS radius (meters). Keep in sync with PHP. */
export const POSITION_CHECK_ORGANIC_RADIUS_M = 5000;

/** City-scale Maps zoom. DFS Maps wants lat,lng,zoom — not organic radius. */
export const POSITION_CHECK_MAPS_ZOOM = "14z";

/** City token (lowercase) => DFS geo. Codes from serp/google/locations. */
const CITY_GEO: Record<string, PositionCheckCityGeo> = {
  calgary: { locationCode: 1001801, coordinate: `51.0447,-114.0719,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  edmonton: { locationCode: 1001808, coordinate: `53.5461,-113.4938,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  toronto: { locationCode: 1002451, coordinate: `43.6532,-79.3832,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  vancouver: { locationCode: 1001970, coordinate: `49.2827,-123.1207,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  montreal: { locationCode: 1002604, coordinate: `45.5017,-73.5673,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  ottawa: { locationCode: 1002376, coordinate: `45.4215,-75.6972,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  winnipeg: { locationCode: 1002045, coordinate: `49.8951,-97.1384,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  "red deer": { locationCode: 1001837, coordinate: `52.2681,-113.8112,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  "sherwood park": { locationCode: 1001841, coordinate: `53.5412,-113.2958,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
  winkler: { locationCode: 1002044, coordinate: `49.1817,-97.9410,${POSITION_CHECK_ORGANIC_RADIUS_M}` },
};

export function cityGeoFromName(city: string): PositionCheckCityGeo | null {
  const key = city.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return null;
  return CITY_GEO[key] ?? null;
}

/**
 * Prefer explicit form values; otherwise fill city code + GPS from the city field.
 * DFS: send coordinates for near-me localization (one primary geo param).
 */
export function resolvePositionCheckGeo(input: {
  locationCity: string;
  locationCode: string;
  locationCoordinate: string;
}): { locationCode: number | null; locationCoordinate: string } {
  const explicitCode = input.locationCode.trim() ? Number(input.locationCode.trim()) : NaN;
  const explicitCoord = input.locationCoordinate.trim();
  const city = cityGeoFromName(input.locationCity);

  const locationCode =
    Number.isFinite(explicitCode) && explicitCode > 0
      ? explicitCode
      : city?.locationCode ?? null;

  const locationCoordinate = explicitCoord || city?.coordinate || "";

  return { locationCode, locationCoordinate };
}

/**
 * Literal "near me" is hollow/national on DFS ~half the time.
 * Pin local intent: "blinds near me" + Edmonton → "blinds near Edmonton".
 */
export function resolveNearMeKeyword(keyword: string, city: string): string {
  const kw = keyword.trim().replace(/\s+/g, " ");
  const cityName = city.trim().replace(/\s+/g, " ");
  if (!kw || !cityName) return kw;
  if (!/\bnear\s+me\b/i.test(kw)) return kw;
  const cityRe = new RegExp(`\\b${cityName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  if (cityRe.test(kw)) return kw;
  return kw.replace(/\bnear\s+me\b/i, `near ${cityName}`);
}

/** Organic GPS (lat,lng,radius) → Maps GPS (lat,lng,zoom). */
export function organicCoordinateToMapsCoordinate(coordinate: string): string {
  const parts = coordinate.split(",").map((p) => p.trim());
  if (parts.length < 2) return coordinate;
  const [lat, lng, third = ""] = parts;
  if (/z$/i.test(third)) return `${lat},${lng},${third}`;
  return `${lat},${lng},${POSITION_CHECK_MAPS_ZOOM}`;
}

/** Browser geolocation → DFS organic coordinate (max 7 decimal digits). */
export function formatBrowserLocationCoordinate(
  latitude: number,
  longitude: number,
  radiusMeters: number = POSITION_CHECK_ORGANIC_RADIUS_M,
): string {
  const lat = Number(latitude.toFixed(7));
  const lng = Number(longitude.toFixed(7));
  const radius = Math.max(199, Math.min(199999, Math.round(radiusMeters)));
  return `${lat},${lng},${radius}`;
}
