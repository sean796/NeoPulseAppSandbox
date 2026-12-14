import { describe, expect, it } from "vitest";
import {
  localGridLocationPlaceKey,
  localGridLocationTabKey,
  localGridLocationTabLabel,
} from "../local-grid-panel-helpers";

describe("localGridLocationTabLabel", () => {
  it("uses city from street, city, province, postal", () => {
    expect(
      localGridLocationTabLabel({
        address: "303A Main Ave, Plum Coulee, Manitoba, R0G 1R0",
      }),
    ).toBe("Plum Coulee");
  });

  it("uses city from city, province", () => {
    expect(localGridLocationTabLabel({ address: "Winnipeg, Manitoba" })).toBe("Winnipeg");
    expect(localGridLocationTabLabel({ address: "Morden, Manitoba" })).toBe("Morden");
    expect(localGridLocationTabLabel({ address: "Winkler, MB" })).toBe("Winkler");
  });

  it("does not label tabs with the province alone when a city is present", () => {
    const labels = [
      "303A Main Ave, Plum Coulee, Manitoba, R0G 1R0",
      "Winnipeg, Manitoba",
      "Morden, Manitoba",
      "Winkler, Manitoba",
      "Headingley, Manitoba",
      "Sanford, Manitoba",
      "Niverville, Manitoba",
    ].map((address) => localGridLocationTabLabel({ address }));
    expect(labels.every((label) => label !== "Manitoba")).toBe(true);
    expect(labels).toEqual([
      "Plum Coulee",
      "Winnipeg",
      "Morden",
      "Winkler",
      "Headingley",
      "Sanford",
      "Niverville",
    ]);
  });

  it("reads the city when province and postal sit in one address part", () => {
    expect(
      localGridLocationTabLabel({
        address: "1422 Fanshawe Park Rd W #3A, London, ON N6G 0A4",
      }),
    ).toBe("London");
    expect(
      localGridLocationTabLabel({
        address: "415 Main St S, Exeter, ON N0M 1S1",
      }),
    ).toBe("Exeter");
    expect(
      localGridLocationTabLabel({
        address: "681 Mt Pleasant Rd, Toronto, ON M4S 2N2",
      }),
    ).toBe("Toronto");
    expect(localGridLocationPlaceKey("1422 Fanshawe Park Rd W #3A, London, ON N6G 0A4")).toBe("london");
  });

  it("keeps two streets in the same city as separate tab keys", () => {
    expect(localGridLocationTabKey("681 Mt Pleasant Rd, Toronto, ON M4S 2N2")).not.toBe(
      localGridLocationTabKey("990 Kingston Rd, Toronto, ON M4E 1T2"),
    );
  });

  it("dedupes place keys for the same city", () => {
    const keys = [
      "2932 Canton Road Suite 130, Marietta, Georgia, 30066",
      "Marietta, Georgia",
      "142 River Terrace, Ellijay, Georgia, 30540",
      "Ellijay, GA",
    ].map((address) => localGridLocationPlaceKey(address));
    expect(new Set(keys).size).toBe(2);
    expect(keys[0]).toBe("marietta");
    expect(keys[2]).toBe("ellijay");
  });
});
