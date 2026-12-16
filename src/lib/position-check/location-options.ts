/** DataForSEO `location_name` pieces: City,Region,Country */

export const POSITION_CHECK_COUNTRIES = ["Canada", "United States"] as const;

export type PositionCheckCountry = (typeof POSITION_CHECK_COUNTRIES)[number];

export const US_STATES = [
  "Alabama",
  "Alaska",
  "Arizona",
  "Arkansas",
  "California",
  "Colorado",
  "Connecticut",
  "Delaware",
  "Florida",
  "Georgia",
  "Hawaii",
  "Idaho",
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Kentucky",
  "Louisiana",
  "Maine",
  "Maryland",
  "Massachusetts",
  "Michigan",
  "Minnesota",
  "Mississippi",
  "Missouri",
  "Montana",
  "Nebraska",
  "Nevada",
  "New Hampshire",
  "New Jersey",
  "New Mexico",
  "New York",
  "North Carolina",
  "North Dakota",
  "Ohio",
  "Oklahoma",
  "Oregon",
  "Pennsylvania",
  "Rhode Island",
  "South Carolina",
  "South Dakota",
  "Tennessee",
  "Texas",
  "Utah",
  "Vermont",
  "Virginia",
  "Washington",
  "West Virginia",
  "Wisconsin",
  "Wyoming",
  "District of Columbia",
] as const;

export const CA_PROVINCES = [
  "Alberta",
  "British Columbia",
  "Manitoba",
  "New Brunswick",
  "Newfoundland and Labrador",
  "Northwest Territories",
  "Nova Scotia",
  "Nunavut",
  "Ontario",
  "Prince Edward Island",
  "Quebec",
  "Saskatchewan",
  "Yukon",
] as const;

export function regionsForCountry(country: string): readonly string[] {
  if (country === "Canada") return CA_PROVINCES;
  if (country === "United States") return US_STATES;
  return [];
}

/** DFS `location_name`: City,Region,Country with no spaces after commas (spaces → 40501 empty SERP). */
export function composeLocationName(city: string, region: string, country: string): string {
  return [city.trim(), region.trim(), country.trim()]
    .filter(Boolean)
    .join(",")
    .replace(/\s*,\s*/g, ",");
}

export function shortLocationLabel(city: string, region: string): string {
  const c = city.trim();
  const r = region.trim();
  if (c && r) return `${c}, ${r}`;
  return c || r || "";
}
