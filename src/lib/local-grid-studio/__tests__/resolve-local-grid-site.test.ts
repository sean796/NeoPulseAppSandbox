import { describe, expect, it } from "vitest";
import { resolveOrganicDashboardSite } from "@/lib/local-grid-studio/resolve-local-grid-site";
import type { WordPressSite } from "@/components/integrations/types";

function site(id: string): WordPressSite {
  return {
    id,
    name: id,
    siteUrl: `https://${id}.example`,
    username: "",
    appPassword: "",
    connectedAt: "2026-01-01T00:00:00.000Z",
  } as unknown as WordPressSite;
}

describe("resolveOrganicDashboardSite", () => {
  const sites = [site("a"), site("b"), site("dm"), site("blind")];

  it("prefers URL site id when present", () => {
    expect(resolveOrganicDashboardSite(sites, "b", "a")?.id).toBe("b");
  });

  it("falls back to active site id", () => {
    expect(resolveOrganicDashboardSite(sites, undefined, "dm")?.id).toBe("dm");
    expect(resolveOrganicDashboardSite(sites, "wp-old-id", "dm")?.id).toBe("dm");
  });

  it("resolves Blind Magic style ids", () => {
    expect(resolveOrganicDashboardSite(sites, undefined, "blind")?.id).toBe("blind");
    expect(resolveOrganicDashboardSite(sites, "blind", "blind")?.id).toBe("blind");
  });

  it("returns undefined when nothing matches", () => {
    expect(resolveOrganicDashboardSite(sites, "missing", null)).toBeUndefined();
    expect(resolveOrganicDashboardSite(sites, "missing", "gone")).toBeUndefined();
    expect(resolveOrganicDashboardSite(sites, undefined, null)).toBeUndefined();
  });
});
