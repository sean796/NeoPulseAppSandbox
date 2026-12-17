import { describe, expect, it } from "vitest";
import { getManagerNavSections, topNavSectionLeaves } from "@/components/manager/manager-nav-sections";
import { factoryUserDesign } from "@/lib/design-surface/design-surface-catalog";
import {
  fixForSameSite,
  heroSiteContext,
  portfolioNeedHeadline,
  siteNeedsAttention,
  siteRowReason,
  spotlightNumber,
  userSetColor,
} from "@/lib/design-surface/design-surface-live-copy";
import { factorySurfaceLayout, widgetFrameShouldClip, widgetIdsInLayout } from "@/lib/design-surface/design-surface-widgets";

describe("top nav leaves", () => {
  it("keeps a one-item section as a button and opens a menu when there are more pages", () => {
    const sections = getManagerNavSections();
    const dashboard = sections.find((section) => section.id === "dashboard");
    const tools = sections.find((section) => section.id === "tools");
    expect(topNavSectionLeaves(dashboard?.items ?? []).map((item) => item.label)).toEqual([
      "Properties",
      "Settings",
    ]);
    expect(topNavSectionLeaves(tools?.items ?? []).length).toBeGreaterThan(1);
    expect(topNavSectionLeaves([{ value: "chat", label: "Chat", description: "", icon: dashboard!.icon }])).toHaveLength(1);
  });
});

describe("hero and list helpers", () => {
  it("takes the fix from the same site", () => {
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        siteFixTitle: "Refresh the Blind Spot homepage title",
        immediateActions: ["Advance Blinds: Expand the gallery."],
        cardCallout: "Blind Spot callout",
        fallback: "Open the next site",
      }),
    ).toBe("Refresh the Blind Spot homepage title");
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        immediateActions: ["Advance Blinds: Expand the gallery.", "Blind Spot: Fix the title."],
        fallback: "Open the next site",
      }),
    ).toBe("Blind Spot: Fix the title.");
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        immediateActions: ["Advance Blinds: Expand the gallery."],
        cardCallout: "Sessions fell on Blind Spot.",
        openTasks: [{ id: "task-1", enabled: true, text: "Add the FAQ" }],
        fallback: "Open the next site",
      }),
    ).toBe("Sessions fell on Blind Spot.");
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        siteFixTitle: "Refresh the Blind Spot homepage title",
        cardCallout: "",
        openTasks: [{ id: "task-1", enabled: true, text: "Add the FAQ" }],
        fallback: "Open the biggest drop",
      }),
    ).toBe("Refresh the Blind Spot homepage title");
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        cardCallout: "   ",
        openTasks: [
          { id: "off", enabled: false, text: "Skip the disabled task" },
          { id: "blank", enabled: true, text: "   " },
          { id: "on", enabled: true, text: "  Add the FAQ  " },
        ],
        fallback: "Open the biggest drop",
      }),
    ).toBe("Add the FAQ");
    expect(
      fixForSameSite({
        siteName: "Blind Spot",
        cardCallout: "",
        openTasks: [{ id: "off", enabled: false, text: "Skip the disabled task" }],
        fallback: "Open the biggest drop",
      }),
    ).toBe("Open the biggest drop");
    expect(heroSiteContext("Blind Spot", "")).toBe("Blind Spot");
    expect(heroSiteContext("Blind Spot", "   ")).toBe("Blind Spot");
    expect(heroSiteContext("Blind Spot", "Window treatments")).toBe("Blind Spot · Window treatments");
  });

  it("counts declining and behind only", () => {
    expect(siteNeedsAttention("declining")).toBe(true);
    expect(siteNeedsAttention("warming")).toBe(true);
    expect(siteNeedsAttention("neutral")).toBe(false);
    expect(siteNeedsAttention("improving")).toBe(false);
    expect(siteNeedsAttention(null)).toBe(false);
    expect(
      portfolioNeedHeadline({ declining: 1, warming: 8, neutral: 1, improving: 8, total: 18 }),
    ).toBe("9 sites need you this week");
  });

  it("colours the spotlight number by direction and keeps factory app colours unset", () => {
    expect(spotlightNumber(-32)).toEqual({ value: "-32%", direction: "down" });
    expect(spotlightNumber(12)).toEqual({ value: "+12%", direction: "up" });
    expect(spotlightNumber(null)).toEqual({ value: "—", direction: "flat" });
    expect(siteRowReason("declining", -32)).toBe("GA4 sessions down 32%");
    expect(siteRowReason("declining", null)).toBe("GA4 sessions down");
    expect(siteRowReason("warming", 4)).toBe("Behind on deliverables");
    expect(siteRowReason("improving", 20)).toBe("On track");
    const factory = factoryUserDesign();
    expect(userSetColor(factory, "appSurfaceBg")).toBeUndefined();
    expect(userSetColor({ ...factory, color: { ...factory.color, appPanelBg: "#112233" } }, "appPanelBg")).toBe(
      "#112233",
    );
  });

  it("clips only when radius is above 0 and does not place highlights on the factory overview", () => {
    expect(widgetFrameShouldClip(undefined)).toBe(false);
    expect(widgetFrameShouldClip({ radius: 0 })).toBe(false);
    expect(widgetFrameShouldClip({ radius: 24 })).toBe(true);
    const placed = widgetIdsInLayout(factorySurfaceLayout("sites.overview"));
    expect(placed.has("sites.overview_clients")).toBe(true);
    expect(placed.has("sites.overview_highlights")).toBe(false);
    expect(placed.has("sites.overview_news")).toBe(false);
  });
});
