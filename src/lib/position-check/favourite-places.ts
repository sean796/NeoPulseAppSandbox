import type { PositionCheckFormState } from "@/components/position-check/position-check-types";
import type { Location, WordPressSite } from "@/components/integrations/types";
import {
  POSITION_CHECK_COUNTRIES,
  regionsForCountry,
} from "@/lib/position-check/location-options";

export type FavouritePlace = {
  id: string;
  label: string;
  city: string;
  region: string;
  country: string;
  isDefault: boolean;
};

function normalizeCountry(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  if (/^canada$/i.test(t) || /^ca$/i.test(t)) return "Canada";
  if (/^united\s+states$/i.test(t) || /^usa$/i.test(t) || /^us$/i.test(t)) {
    return "United States";
  }
  const hit = POSITION_CHECK_COUNTRIES.find((c) => c.toLowerCase() === t.toLowerCase());
  return hit ?? t;
}

function placeKey(city: string, region: string, country: string): string {
  return `${city.trim().toLowerCase()}|${region.trim().toLowerCase()}|${country.trim().toLowerCase()}`;
}

function fromLocation(loc: Location, index: number): FavouritePlace | null {
  const city = loc.city?.trim() ?? "";
  if (!city) return null;
  const region = loc.state?.trim() ?? "";
  const country = normalizeCountry(loc.country ?? "");
  const label = city || loc.name?.trim() || "Location";
  return {
    id: loc.id?.trim() || `fav-${index}-${placeKey(city, region, country)}`,
    label,
    city,
    region,
    country,
    isDefault: Boolean(loc.isDefault),
  };
}

/** Profile locations with a city, deduped by city+region+country. */
export function listFavouritePlaces(site: WordPressSite | null | undefined): FavouritePlace[] {
  if (!site) return [];
  const raw = [...(site.locations ?? []), ...(site.napInfo?.locations ?? [])];
  const seen = new Set<string>();
  const out: FavouritePlace[] = [];
  raw.forEach((loc, index) => {
    const place = fromLocation(loc, index);
    if (!place) return;
    const key = placeKey(place.city, place.region, place.country);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(place);
  });
  return out;
}

/** Default favourite: isDefault with city, else first city place. */
export function pickDefaultFavouritePlace(
  places: FavouritePlace[],
): FavouritePlace | null {
  if (places.length === 0) return null;
  return places.find((p) => p.isDefault) ?? places[0] ?? null;
}

export function favouritePlaceMatchesForm(
  place: FavouritePlace,
  form: Pick<PositionCheckFormState, "locationCity" | "locationRegion" | "locationCountry">,
): boolean {
  return (
    place.city.trim().toLowerCase() === form.locationCity.trim().toLowerCase() &&
    place.region.trim().toLowerCase() === form.locationRegion.trim().toLowerCase() &&
    (!place.country ||
      place.country.trim().toLowerCase() === form.locationCountry.trim().toLowerCase())
  );
}

/**
 * Fill geo from a favourite. Clears GPS so Maps uses city name.
 * Keeps country when the place has none; aligns region to known CA/US lists when possible.
 */
export function applyFavouritePlace(
  form: PositionCheckFormState,
  place: FavouritePlace,
): Partial<PositionCheckFormState> {
  const country = place.country || form.locationCountry || "Canada";
  const regions = regionsForCountry(country);
  const region =
    regions.length === 0
      ? place.region
      : regions.find((r) => r.toLowerCase() === place.region.toLowerCase()) ??
        (regions.some((r) => r === form.locationRegion) && !place.region
          ? form.locationRegion
          : place.region);
  return {
    locationCountry: country,
    locationRegion: region,
    locationCity: place.city,
    locationCoordinate: "",
  };
}

/** When prefs have no city, seed from the profile default favourite. */
export function seedFormFromFavouritePlaces(
  form: PositionCheckFormState,
  site: WordPressSite | null | undefined,
): PositionCheckFormState {
  if (form.locationCity.trim()) return form;
  const place = pickDefaultFavouritePlace(listFavouritePlaces(site));
  if (!place) return form;
  return { ...form, ...applyFavouritePlace(form, place) };
}
