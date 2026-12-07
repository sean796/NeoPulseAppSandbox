import { describe, expect, it, vi, beforeEach } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import type { EntitySiteWarmBundle } from "@/lib/local-analysis/entity-site-warm-cache";
import {
  PROMPT_IDEAS_GSC_LIMIT,
  buildPromptBulkIdeasContextFromWarm,
  fetchPromptIdeasGscQueries,
  promptBulkIdeasContextIsReady,
} from "@/lib/bulk/prompt-bulk-ideas-context";

vi.mock("@/lib/content-optimization/client-data-repo-gsc-queries", () => ({
  fetchClientDataRepoGscQueries: vi.fn(),
}));

const site: WordPressSite = {
  id: "site-1",
  name: "Example Co",
  siteUrl: "https://example.com",
  username: "u",
  appPassword: "p",
  connectedAt: 0,
  enabled: true,
  connectionStatus: "success",
};

function warmBundle(overrides?: Partial<EntitySiteWarmBundle>): EntitySiteWarmBundle {
  const postsJson = JSON.stringify({
    source: "posts",
    posts: [
      {
        link: "https://example.com/blog/first-post/",
        slug: "first-post",
        title: "First Post",
      },
    ],
  });
  return {
    siteId: site.id,
    credentialsKey: "ck",
    fetchedAt: Date.now(),
    inventory: {
      buckets: {
        pages: { json: "[]", rowCount: 0 },
        posts: { json: postsJson, rowCount: 1 },
        sap: { json: "[]", rowCount: 0 },
      },
      links: [],
      totalRows: 1,
      sources: [],
      errors: {},
      postsMetadata: [],
    },
    gsc: {
      queries: [],
      dateRange: { startDate: "2025-01-01", endDate: "2025-06-30" },
    },
    counts: {
      inventoryTotal: 1,
      pages: 0,
      posts: 1,
      sap: 0,
      gscQueries: 0,
    },
    ...overrides,
  };
}

function gscQueries(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    query: `keyword phrase ${i}`,
    clicks: 10 - i,
    impressions: 100,
    ctr: 0.1,
    position: 5,
  }));
}

describe("buildPromptBulkIdeasContextFromWarm", () => {
  it("caps GSC strings at PROMPT_IDEAS_GSC_LIMIT", () => {
    const ctx = buildPromptBulkIdeasContextFromWarm(site, warmBundle(), gscQueries(600));
    expect(ctx).not.toBeNull();
    expect(ctx!.gscKeywords.length).toBe(PROMPT_IDEAS_GSC_LIMIT);
    expect(ctx!.isReady).toBe(true);
  });

  it("is not ready when GSC is empty", () => {
    const ctx = buildPromptBulkIdeasContextFromWarm(site, warmBundle(), []);
    expect(ctx?.isReady).toBe(false);
  });

  it("is not ready when inventory total is zero even with GSC", () => {
    const bundle = warmBundle({
      counts: {
        inventoryTotal: 0,
        pages: 0,
        posts: 0,
        sap: 0,
        gscQueries: 5,
      },
    });
    expect(promptBulkIdeasContextIsReady(bundle, 5)).toBe(false);
    const ctx = buildPromptBulkIdeasContextFromWarm(site, bundle, gscQueries(5));
    expect(ctx?.isReady).toBe(false);
  });

  it("is not ready when bundle has error", () => {
    const bundle = warmBundle({ error: "GSC failed" });
    expect(promptBulkIdeasContextIsReady(bundle, 10)).toBe(false);
  });

  it("includes inventory JSON with posts bucket", () => {
    const ctx = buildPromptBulkIdeasContextFromWarm(site, warmBundle(), gscQueries(3));
    const parsed = JSON.parse(ctx!.siteInventoryJson) as {
      posts: { posts: Array<{ title: string }> };
    };
    expect(parsed.posts.posts[0]?.title).toBe("First Post");
  });
});

describe("fetchPromptIdeasGscQueries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads keywords from the Data Repo, capped at the Ideas limit", async () => {
    const { fetchClientDataRepoGscQueries } = await import(
      "@/lib/content-optimization/client-data-repo-gsc-queries"
    );
    vi.mocked(fetchClientDataRepoGscQueries).mockResolvedValue({
      ok: true,
      queries: gscQueries(PROMPT_IDEAS_GSC_LIMIT + 5),
      dateRange: { startDate: "2026-06-01", endDate: "2026-12-01" },
    });

    const rows = await fetchPromptIdeasGscQueries(site);
    expect(rows.length).toBe(PROMPT_IDEAS_GSC_LIMIT);
    expect(fetchClientDataRepoGscQueries).toHaveBeenCalledWith({ site });
  });

  it("fails fast when the Data Repo has no snapshot", async () => {
    const { fetchClientDataRepoGscQueries } = await import(
      "@/lib/content-optimization/client-data-repo-gsc-queries"
    );
    vi.mocked(fetchClientDataRepoGscQueries).mockResolvedValue({
      ok: false,
      error: "Data Repo has no GSC data for Example Co",
      dateRange: { startDate: "2026-06-01", endDate: "2026-12-01" },
    });
    await expect(fetchPromptIdeasGscQueries(site)).rejects.toThrow(/Data Repo has no GSC data/);
  });
});
