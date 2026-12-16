import { describe, expect, it } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";
import {
  applyFavouritePlace,
  favouritePlaceMatchesForm,
  listFavouritePlaces,
  pickDefaultFavouritePlace,
  seedFormFromFavouritePlaces,
} from "@/lib/position-check/favourite-places";

function siteWithLocations(
  locations: WordPressSite["locations"],
  napLocations?: WordPressSite["locations"],
): WordPressSite {
  return {
    id: "wp-test",
    name: "Test",
    siteUrl: "https://example.com",
    username: "",
    appPassword: "",
    connectedAt: 0,
    enabled: true,
    locations,
    napInfo: napLocations ? { locations: napLocations } : undefined,
  } as WordPressSite;
}

describe("listFavouritePlaces", () => {
  it("keeps cities, skips empty city, dedupes city+region+country", () => {
    const places = listFavouritePlaces(
      siteWithLocations([
        {
          id: "a",
          name: "HQ",
          address: "1 Main",
          city: "Edmonton",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: true,
        },
        {
          id: "b",
          name: "Dup",
          address: "",
          city: "Edmonton",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: false,
        },
        {
          id: "c",
          name: "No city",
          address: "2 Main",
          city: "",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: false,
        },
        {
          id: "d",
          name: "Sherwood Park",
          address: "",
          city: "Sherwood Park",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: false,
        },
      ]),
    );
    expect(places.map((p) => p.city)).toEqual(["Edmonton", "Sherwood Park"]);
    expect(places[0]?.isDefault).toBe(true);
  });

  it("merges napInfo locations without inventing cities", () => {
    const places = listFavouritePlaces(
      siteWithLocations(
        [
          {
            id: "a",
            name: "Calgary",
            address: "",
            city: "Calgary",
            state: "Alberta",
            country: "Canada",
            zip: "",
            phone: "",
            isDefault: true,
          },
        ],
        [
          {
            id: "b",
            name: "Red Deer",
            address: "",
            city: "Red Deer",
            state: "Alberta",
            country: "CA",
            zip: "",
            phone: "",
            isDefault: false,
          },
        ],
      ),
    );
    expect(places).toHaveLength(2);
    expect(places[1]?.country).toBe("Canada");
  });
});

describe("pickDefaultFavouritePlace", () => {
  it("prefers isDefault then first", () => {
    const places = listFavouritePlaces(
      siteWithLocations([
        {
          id: "a",
          name: "A",
          address: "",
          city: "Calgary",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: false,
        },
        {
          id: "b",
          name: "B",
          address: "",
          city: "Edmonton",
          state: "Alberta",
          country: "Canada",
          zip: "",
          phone: "",
          isDefault: true,
        },
      ]),
    );
    expect(pickDefaultFavouritePlace(places)?.city).toBe("Edmonton");
    expect(pickDefaultFavouritePlace([])).toBeNull();
  });
});

describe("applyFavouritePlace", () => {
  it("fills geo and clears coordinate", () => {
    const form = {
      ...POSITION_CHECK_DEFAULT_FORM,
      locationCoordinate: "53.5,-113.4,5000",
      locationCountry: "United States",
    };
    const patch = applyFavouritePlace(form, {
      id: "x",
      label: "Edmonton",
      city: "Edmonton",
      region: "Alberta",
      country: "Canada",
      isDefault: true,
    });
    expect(patch).toEqual({
      locationCountry: "Canada",
      locationRegion: "Alberta",
      locationCity: "Edmonton",
      locationCoordinate: "",
    });
  });
});

describe("seedFormFromFavouritePlaces", () => {
  it("seeds only when city is empty", () => {
    const site = siteWithLocations([
      {
        id: "a",
        name: "Blinds West",
        address: "",
        city: "Calgary",
        state: "Alberta",
        country: "Canada",
        zip: "",
        phone: "",
        isDefault: true,
      },
    ]);
    const empty = seedFormFromFavouritePlaces(
      { ...POSITION_CHECK_DEFAULT_FORM, locationCity: "" },
      site,
    );
    expect(empty.locationCity).toBe("Calgary");
    expect(empty.locationRegion).toBe("Alberta");
    expect(empty.locationCountry).toBe("Canada");

    const kept = seedFormFromFavouritePlaces(
      {
        ...POSITION_CHECK_DEFAULT_FORM,
        locationCity: "Edmonton",
        locationRegion: "Alberta",
        locationCountry: "Canada",
      },
      site,
    );
    expect(kept.locationCity).toBe("Edmonton");
  });
});

describe("favouritePlaceMatchesForm", () => {
  it("matches city and region case-insensitively", () => {
    const place = {
      id: "x",
      label: "Edmonton",
      city: "Edmonton",
      region: "Alberta",
      country: "Canada",
      isDefault: true,
    };
    expect(
      favouritePlaceMatchesForm(place, {
        locationCity: "edmonton",
        locationRegion: "alberta",
        locationCountry: "Canada",
      }),
    ).toBe(true);
    expect(
      favouritePlaceMatchesForm(place, {
        locationCity: "Calgary",
        locationRegion: "Alberta",
        locationCountry: "Canada",
      }),
    ).toBe(false);
  });
});
