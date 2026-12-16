import type { SerpLocalPlace } from "@/components/position-check/position-check-types";

/**
 * Keep Google Local pack order for list + pin numbers.
 * Do not sort by who has lat/lng — that pushed client hits (e.g. Places #2) off the visible list.
 */
export function pickTopPlaces(items: SerpLocalPlace[], limit = 4): SerpLocalPlace[] {
  return items.slice(0, Math.max(0, limit));
}
