import { describe, expect, it } from "vitest";
import type { SerpLocalPlace } from "@/components/position-check/position-check-types";
import { pickTopPlaces } from "@/lib/position-check/pick-top-places";

function place(partial: Partial<SerpLocalPlace> & { title: string }): SerpLocalPlace {
  return {
    title: partial.title,
    url: partial.url ?? "",
    domain: partial.domain ?? "",
    rating: partial.rating ?? null,
    votes: partial.votes ?? null,
    category: partial.category ?? "",
    address: partial.address ?? "",
    phone: partial.phone ?? "",
    openStatus: partial.openStatus ?? "",
    reviewSnippet: partial.reviewSnippet ?? "",
    thumbnail: partial.thumbnail ?? "",
    latitude: partial.latitude ?? null,
    longitude: partial.longitude ?? null,
    isSponsored: partial.isSponsored ?? false,
    isClientHit: partial.isClientHit ?? false,
  };
}

describe("pickTopPlaces", () => {
  it("keeps pack order so a #2 client hit without coords stays visible", () => {
    const items = [
      place({ title: "Real Blinds", latitude: 53.5, longitude: -113.5 }),
      place({ title: "Blind Magic Window Coverings", isClientHit: true }),
      place({ title: "Blinds For Your Home", latitude: 53.51, longitude: -113.51 }),
      place({ title: "Wigger", latitude: 53.52, longitude: -113.52 }),
      place({ title: "Northern Shades", latitude: 53.53, longitude: -113.53 }),
    ];
    const top = pickTopPlaces(items);
    expect(top.map((p) => p.title)).toEqual([
      "Real Blinds",
      "Blind Magic Window Coverings",
      "Blinds For Your Home",
      "Wigger",
    ]);
    expect(top[1]?.isClientHit).toBe(true);
  });
});
