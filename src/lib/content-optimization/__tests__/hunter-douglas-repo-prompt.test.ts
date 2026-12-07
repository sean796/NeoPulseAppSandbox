import { afterEach, describe, expect, it, vi } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import {
  loadHunterDouglasRepoPromptBlock,
  siteUsesHunterDouglas,
} from "@/lib/content-optimization/hunter-douglas-repo-prompt";

function site(childSitemaps: string[], country = "Canada"): WordPressSite {
  return {
    id: "s1",
    name: "Blinds West",
    siteUrl: "https://blindswest.ca",
    sitemaps: { mainSitemapUrl: "https://blindswest.ca/sitemap_index.xml", childSitemaps },
    serviceCountry: country,
  } as unknown as WordPressSite;
}

describe("hunter-douglas-repo-prompt", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("detects Hunter Douglas dealers by the HD CPT sitemap", () => {
    expect(siteUsesHunterDouglas(site(["https://blindswest.ca/hunter-douglas-sitemap.xml"]))).toBe(true);
    expect(siteUsesHunterDouglas(site(["https://kwbllp.com/post-sitemap.xml"]))).toBe(false);
    expect(siteUsesHunterDouglas(null)).toBe(false);
  });

  it("returns empty for non Hunter Douglas clients without calling the server", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadHunterDouglasRepoPromptBlock(site(["https://kwbllp.com/post-sitemap.xml"]))).resolves.toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the server block for Hunter Douglas clients", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, block: "=== HUNTER DOUGLAS PRODUCT REPO ===" }), { status: 200 })),
    );
    await expect(
      loadHunterDouglasRepoPromptBlock(site(["https://blindswest.ca/hunter-douglas-sitemap.xml"])),
    ).resolves.toContain("HUNTER DOUGLAS PRODUCT REPO");
  });

  it("returns empty without throwing when the catalog cannot load for a Hunter Douglas client", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "needs country" }), { status: 500 })),
    );
    await expect(
      loadHunterDouglasRepoPromptBlock(site(["https://blindswest.ca/hunter-douglas-sitemap.xml"])),
    ).resolves.toBe("");
  });

  it("returns empty without throwing on network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    await expect(
      loadHunterDouglasRepoPromptBlock(site(["https://blindswest.ca/hunter-douglas-sitemap.xml"])),
    ).resolves.toBe("");
  });
});
