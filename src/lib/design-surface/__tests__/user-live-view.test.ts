import { describe, expect, it } from "vitest";
import { factoryUserDesign } from "@/lib/design-surface/design-surface-catalog";
import {
  emptyUserLiveViewOwner,
  resolveUserLiveViewSummary,
  summarizeUserLiveView,
} from "@/lib/design-surface/user-live-view";
import type { WidgetSurfaceLayout } from "@/lib/design-surface/design-surface-widgets";

const owner = emptyUserLiveViewOwner({
  userId: 7,
  email: "matt@neodigital.ca",
  displayName: "Matt",
});

describe("summarizeUserLiveView", () => {
  it("reports no customizations for a factory document", () => {
    const summary = summarizeUserLiveView(owner, factoryUserDesign(), "user");
    expect(summary.scope).toBe("user");
    expect(summary.owner.email).toBe("matt@neodigital.ca");
    expect(summary.customizedSurfaceCount).toBe(0);
    expect(summary.customWidgetCount).toBe(0);
    expect(summary.hasCustomizations).toBe(false);
    expect(summary.isolation.writesOwnRowOnly).toBe(true);
    expect(summary.isolation.factoryImmutable).toBe(true);
  });

  it("counts customized surfaces and custom widgets", () => {
    const doc = factoryUserDesign();
    const layout = {
      surfaceId: "reporting.seo",
      sections: [],
    } as WidgetSurfaceLayout;
    doc.widgets = { "reporting.seo": layout };
    doc.customWidgets = {
      "custom.note": {
        kind: "blocks",
        layout: "stack",
        label: "Note",
        allowedSurfaces: ["reporting.seo"],
        blocks: [{ type: "text", text: "Hi" }],
      },
    };
    const summary = summarizeUserLiveView(owner, doc, "user");
    expect(summary.customizedSurfaces).toEqual(["reporting.seo"]);
    expect(summary.customizedSurfaceCount).toBe(1);
    expect(summary.customWidgetCount).toBe(1);
    expect(summary.hasCustomizations).toBe(true);
  });

  it("prefers a valid server liveView payload when resolving", () => {
    const doc = factoryUserDesign();
    const server = summarizeUserLiveView(
      emptyUserLiveViewOwner({ userId: 1, email: "sean@neodigital.ca", displayName: "Sean" }),
      doc,
      "user",
    );
    server.customizedSurfaceCount = 3;
    server.hasCustomizations = true;
    const resolved = resolveUserLiveViewSummary(server, owner, doc, "user");
    expect(resolved.owner.email).toBe("sean@neodigital.ca");
    expect(resolved.customizedSurfaceCount).toBe(3);
    expect(resolved.hasCustomizations).toBe(true);
  });
});
