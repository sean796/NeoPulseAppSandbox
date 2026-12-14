import { describe, expect, it } from "vitest";
import type { LocalGridScanDocument } from "@/lib/local-grid-studio/local-grid-types";
import { whiteLabelLocalGridScanForSlot } from "@/lib/white-label-report/white-label-local-grid-scan";

function scan(scanId: string, address: string): LocalGridScanDocument {
  return {
    scanId,
    siteId: "wp-1791924906059-18",
    scanDateIso: "2026-12-14T12:00:00.000Z",
    scanDateLabel: "Dec 14, 2026",
    keyword: "blinds near me",
    scanSize: "7x7",
    shape: "circle",
    distance: 1,
    distanceMeasure: "mile",
    centerLat: 43.798,
    centerLng: -79.196,
    targetBusiness: {
      key: scanId,
      business: "Night and Day Window Decor",
      address,
      placeId: scanId,
      websiteUrl: "",
      primaryCategory: "",
      secondaryCategories: "",
      rating: null,
      reviews: null,
      latitude: 43.798,
      longitude: -79.196,
    },
    points: [
      {
        pointId: "r0_c0",
        row: 0,
        col: 0,
        latitude: 43.798,
        longitude: -79.196,
        distanceFromCenter: 0,
        items: [],
      },
    ],
  };
}

describe("whiteLabelLocalGridScanForSlot", () => {
  const scans = [
    scan("scan-midtown", "681 Mt Pleasant Rd, Toronto, ON M4S 2N2"),
    scan("scan-beach", "990 Kingston Rd, Toronto, ON M4E 1T2"),
    scan("scan-north-york", "North York, Ontario"),
  ];

  it("keeps Midtown on its scan id", () => {
    expect(
      whiteLabelLocalGridScanForSlot(
        { scanId: "scan-midtown", address: "681 Mt. Pleasant Road, Toronto, Ontario, M4S 2N2" },
        scans,
      )?.scanId,
    ).toBe("scan-midtown");
  });

  it("shows the North York scan when the location scan id is blank", () => {
    expect(
      whiteLabelLocalGridScanForSlot({ scanId: "", address: "North York, Ontario" }, scans)?.scanId,
    ).toBe("scan-north-york");
  });
});
