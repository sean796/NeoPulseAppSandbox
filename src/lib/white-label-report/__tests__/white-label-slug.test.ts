import { describe, expect, it } from "vitest";
import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";

describe("clientReportSitePathSegmentFromDisplayName", () => {
  it("slugifies Blind Magic display names", () => {
    expect(clientReportSitePathSegmentFromDisplayName("Blind Magic Custom Blinds & Drapery")).toBe(
      "blind-magic-custom-blinds-drapery",
    );
  });

  it("returns client for empty input", () => {
    expect(clientReportSitePathSegmentFromDisplayName("")).toBe("client");
    expect(clientReportSitePathSegmentFromDisplayName("   ")).toBe("client");
  });
});
