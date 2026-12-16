import { describe, expect, it } from "vitest";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";
import {
  cityGeoFromName,
  formatBrowserLocationCoordinate,
  organicCoordinateToMapsCoordinate,
  resolveNearMeKeyword,
  resolvePositionCheckGeo,
} from "@/lib/position-check/location-geo";
import { formToSerpRequest } from "@/lib/position-check/run-position-check";

describe("location-geo", () => {
  it("resolves Edmonton city code and GPS", () => {
    const geo = cityGeoFromName("Edmonton");
    expect(geo?.locationCode).toBe(1001808);
    expect(geo?.coordinate).toBe("53.5461,-113.4938,5000");
  });

  it("fills GPS when Parameters leave coordinate blank", () => {
    const resolved = resolvePositionCheckGeo({
      locationCity: "Edmonton",
      locationCode: "",
      locationCoordinate: "",
    });
    expect(resolved.locationCoordinate).toBe("53.5461,-113.4938,5000");
    expect(resolved.locationCode).toBe(1001808);
  });

  it("pins near me to the city so DFS is not hollow", () => {
    expect(resolveNearMeKeyword("blinds near me", "Edmonton")).toBe("blinds near Edmonton");
    expect(resolveNearMeKeyword("blinds near Edmonton", "Edmonton")).toBe(
      "blinds near Edmonton",
    );
    expect(resolveNearMeKeyword("shutters", "Edmonton")).toBe("shutters");
  });

  it("converts organic GPS radius to Maps zoom", () => {
    expect(organicCoordinateToMapsCoordinate("53.5461,-113.4938,5000")).toBe(
      "53.5461,-113.4938,14z",
    );
  });

  it("formats browser geolocation for DFS", () => {
    expect(formatBrowserLocationCoordinate(53.54612345, -113.49381234)).toBe(
      "53.5461235,-113.4938123,5000",
    );
  });

  it("sends GPS + pinned near-me keyword for Edmonton", () => {
    const req = formToSerpRequest({
      ...POSITION_CHECK_DEFAULT_FORM,
      keyword: "blinds near me",
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
      locationCoordinate: "",
      locationCode: "",
      seDomain: "",
    });
    expect(req.keyword).toBe("blinds near Edmonton");
    expect(req.location_code).toBe(1001808);
    expect(req.location_coordinate).toBe("53.5461,-113.4938,5000");
    expect(req.location_name).toBe("Edmonton,Alberta,Canada");
    expect(req.se_domain).toBe("google.ca");
  });
});
