import { describe, expect, it } from "vitest";
import { resolveClientSeasonLabel } from "@/lib/task-summary-email/task-summary-email-seasonality";
import { seasonLabelPill } from "@/lib/task-summary-email/task-summary-email-card-html";

describe("task-summary-email-seasonality", () => {
  it("labels Florida snowbird clients Busy season in November and Off season in July", () => {
    expect(resolveClientSeasonLabel("https://intheshadeflorida.com", "In the Shade", "2026-11-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://lindseyblindsetc.com/", "Lindsey Blinds", "2026-11-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://interiorsbylaura.com", "Interiors by Laura", "2026-11-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://intheshadeflorida.com", "In the Shade", "2026-07-01")).toBe("Off season");
  });

  it("labels Arizona window treatments Busy season in fall/winter/spring and Off season in late summer", () => {
    expect(resolveClientSeasonLabel("https://superiorblinds.com", "Superior Blinds", "2026-11-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://superiorblinds.com", "Superior Blinds", "2026-08-01")).toBe("Off season");
  });

  it("labels Alberta trades (painting, outdoor living, tent rentals, junk) Off season in winter and Busy season in summer", () => {
    for (const [url, name] of [
      ["https://phoenixpainting.ca/", "Phoenix Painting"],
      ["https://posh-outdoors.com", "Posh Outdoors"],
      ["https://superiortentrentals.com", "Superior Tent Rentals"],
      ["https://youjunkit.ca", "You Junk It... I Dump It"],
    ]) {
      expect(resolveClientSeasonLabel(url, name, "2026-11-01")).toBe("Off season");
      expect(resolveClientSeasonLabel(url, name, "2026-06-01")).toBe("Busy season");
    }
  });

  it("labels Canadian accounting Busy season Jan-Jun and Off season Jul-Dec", () => {
    expect(resolveClientSeasonLabel("https://kwbllp.com/", "KWB", "2026-03-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://kwbllp.com/", "KWB", "2026-11-01")).toBe("Off season");
  });

  it("labels Canadian and US temperate window treatments Off season in Nov-Feb and Busy season Mar-Oct", () => {
    expect(resolveClientSeasonLabel("https://blindmagic.com/", "Blind Magic", "2026-11-01")).toBe("Off season");
    expect(resolveClientSeasonLabel("https://shutterspot.com/", "Blind Spot", "2026-11-01")).toBe("Off season");
    expect(resolveClientSeasonLabel("https://blindmagic.com/", "Blind Magic", "2026-06-01")).toBe("Busy season");
  });

  it("labels B2B digital marketing Busy season in Q1 and Sep-Nov, Off season in summer and Dec", () => {
    expect(resolveClientSeasonLabel("https://neodigital.ca", "Neo Digital", "2026-11-01")).toBe("Busy season");
    expect(resolveClientSeasonLabel("https://neodigital.ca", "Neo Digital", "2026-07-01")).toBe("Off season");
  });

  it("returns styled pills for Busy season and Off season only", () => {
    expect(seasonLabelPill("Busy season")?.label).toBe("Busy season");
    expect(seasonLabelPill("Off season")?.label).toBe("Off season");
    expect(seasonLabelPill(null)).toBeNull();
  });
});
