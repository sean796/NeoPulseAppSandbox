import { describe, expect, it } from "vitest";
import { mergePositionCheckForm } from "@/lib/position-check/position-check-prefs";

describe("mergePositionCheckForm", () => {
  it("keeps empty city/region instead of inventing Sacramento", () => {
    const form = mergePositionCheckForm(null);
    expect(form.locationCity).toBe("");
    expect(form.locationRegion).toBe("");
    expect(form.locationCity.toLowerCase()).not.toContain("sacramento");
  });

  it("restores last saved Edmonton location", () => {
    const form = mergePositionCheckForm({
      keyword: "blinds near me",
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
      highlightDomain: "blindmagic.com",
    });
    expect(form.locationCity).toBe("Edmonton");
    expect(form.locationRegion).toBe("Alberta");
    expect(form.locationCountry).toBe("Canada");
    expect(form.highlightDomain).toBe("blindmagic.com");
  });
});
