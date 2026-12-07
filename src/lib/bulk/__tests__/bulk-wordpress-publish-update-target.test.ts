import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import { BulkFileManager } from "@/lib/bulk-file-manager";

const {
  createWordPressPostMock,
  updateWordPressPostMock,
  updateOverviewSeoItemMock,
  runAiseoAuditMock,
} = vi.hoisted(() => ({
  createWordPressPostMock: vi.fn(),
  updateWordPressPostMock: vi.fn(),
  updateOverviewSeoItemMock: vi.fn(),
  runAiseoAuditMock: vi.fn(async (..._args: unknown[]) => ({ ok: true, started: true, runId: 91 })),
}));

vi.mock("@/lib/wordpress-api", () => ({
  createWordPressPost: (...args: unknown[]) => createWordPressPostMock(...args),
  updateWordPressPost: (...args: unknown[]) => updateWordPressPostMock(...args),
}));

vi.mock("@/lib/aiseo-audit/aiseo-audit-api", () => ({
  runAiseoAudit: (...args: unknown[]) => runAiseoAuditMock(...args),
}));

vi.mock("@/lib/wordpress-api/meta", () => ({
  updateOverviewSeoItem: (...args: unknown[]) => updateOverviewSeoItemMock(...args),
}));

vi.mock("@/lib/wordpress-api/validate-internal-links", () => ({
  validateAndStripInvalidLinksFromContent: vi.fn(async (html: string) => ({
    html,
    strippedCount: 0,
    invalidUrls: [],
  })),
}));

vi.mock("@/lib/bulk/bulk-wordpress-publish-media", () => ({
  resolveInitialBulkFeaturedImage: vi.fn(async () => ({
    featuredImageId: undefined,
    featuredImageLink: undefined,
    directFeaturedPayload: undefined,
    imageFile: undefined,
  })),
  resolveBulkSiteFeaturedImage: vi.fn(async () => ({
    siteFeaturedImageId: undefined,
    featuredImageLink: undefined,
  })),
  ensureBulkSiteFeaturedImageFromMaps: vi.fn(async () => ({
    siteFeaturedImageId: undefined,
    featuredImageLink: undefined,
  })),
}));

import { publishBulkRowToWordPressSites } from "@/lib/bulk/bulk-wordpress-publish-row";
import type { BulkRowPublishedPayload } from "@/lib/bulk/bulk-auto-generate-types";

const site: WordPressSite = {
  id: "site-blinds-west",
  name: "Blinds West",
  siteUrl: "https://blindswest.ca",
  username: "admin",
  appPassword: "app-password",
  connectedAt: Date.now(),
};

function basePublishContext(overrides?: {
  updateTargetPostId?: number;
  wordpressRestEndpoint?: string;
  sitemapType?: "post" | "entity";
  markdownContent?: string;
  onRowPublished?: (payload: BulkRowPublishedPayload) => void;
}) {
  const row = {
    keyword: "french door blinds",
    title: "French Door Blinds Guide",
    featuredImage: "n" as const,
    target_slug: "french-door-blinds-narrow-windows-sidelights",
  };
  return {
    options: {
      apiKey: "test-key",
      openRouterApiKey: "test-key",
      updateTargetPostId: overrides?.updateTargetPostId ?? 5554,
      optimizePreserveSlug: "french-door-blinds-narrow-windows-sidelights",
      wordPressPosting: {
        enabled: true,
        site,
        sitemapType: overrides?.sitemapType ?? "post",
        frequency: "immediately" as const,
        startDate: new Date("2026-12-01T12:00:00Z"),
        startTime: "12:00",
        totalRows: 1,
        wordpressRestEndpoint: overrides?.wordpressRestEndpoint ?? "posts",
      },
      onRowPublished: overrides?.onRowPublished,
    },
    rowIndex: 0,
    row,
    enrichedRow: row,
    markdownContent:
      overrides?.markdownContent ??
      `<h2>Answer</h2><p>Narrow french door blinds fit tightly.</p><div class="flo-faq"><h2 id="faq">FAQ</h2><table><tbody><tr><td>Do cellular shades fit french doors?</td><td>Yes, low-profile mounts clear handles.</td></tr></tbody></table></div>`,
    generatedFiles: [],
    fileManager: new BulkFileManager(),
    timestamp: 1733068800000,
    bulkPrimaryKwResolved: "french door blinds",
    bulkResolvedPostTitle: "French Door Blinds Guide",
    blueprintResult: { agents: [], title: "French Door Blinds Guide" },
    keywordData: {
      keyword: "french door blinds",
      difficulty: 10,
      searchVolume: 100,
      cpc: 1,
      competition: "LOW" as const,
      intent: "informational" as const,
      relatedKeywords: [],
      serpFeatures: [],
    },
    postsForInternalLinks: [],
    rowExplicitExternalPairs: [],
    pipelineBlogModel: "google/gemini-2.5-flash",
    useGoogleMaps: false,
    useAiImagePath: false,
    precomputedAcfSeoBundle: {
      seoResearchJson: JSON.stringify({ primary_keyword: "french door blinds" }),
      faqForAcf: '<script type="application/ld+json">{"@type":"FAQPage"}</script>',
      faqEntries: [
        {
          question: "Do cellular shades fit french doors?",
          answer: "Yes, low-profile mounts clear handles.",
        },
      ],
    },
    semrushCitationForAcf: null,
    intelligentMergeForAcf: null,
    semrushSnapshotForAcf: null,
    rowExternalUrlsForSanitize: [],
  };
}

describe("publishBulkRowToWordPressSites updateTargetPostId contract", () => {
  beforeEach(() => {
    createWordPressPostMock.mockReset();
    updateWordPressPostMock.mockReset();
    updateOverviewSeoItemMock.mockReset();
    runAiseoAuditMock.mockReset();
    runAiseoAuditMock.mockResolvedValue({ ok: true, started: true, runId: 91 });
  });

  it("updates in place, preserves CPT endpoint + slug, upgrades legacy FAQ table, and fires onRowPublished", async () => {
    updateWordPressPostMock.mockResolvedValue({
      success: true,
      postId: 5554,
      link: "https://blindswest.ca/service-area/french-door-blinds-narrow-windows-sidelights/",
      status: "publish",
    });
    updateOverviewSeoItemMock.mockResolvedValue({ ok: true });
    const onRowPublished = vi.fn<(payload: BulkRowPublishedPayload) => void>();

    await publishBulkRowToWordPressSites(
      basePublishContext({
        updateTargetPostId: 5554,
        sitemapType: "entity",
        wordpressRestEndpoint: "service-area",
        onRowPublished,
      }),
    );

    expect(createWordPressPostMock).not.toHaveBeenCalled();
    expect(updateWordPressPostMock).toHaveBeenCalledTimes(1);
    const callArgs = updateWordPressPostMock.mock.calls[0];
    expect(callArgs[3]).toBe(5554);
    expect(callArgs[5]).toContain("<details open>");
    expect(callArgs[5]).toContain("<summary>Do cellular shades fit french doors?</summary>");
    expect(callArgs[5]).not.toContain("<table");
    expect(callArgs[8]).toBe("service-area");
    expect(callArgs[12]).toBe("french-door-blinds-narrow-windows-sidelights");
    expect(callArgs[13]).toBe("service-area");

    expect(updateOverviewSeoItemMock).toHaveBeenCalledTimes(1);
    expect(runAiseoAuditMock).toHaveBeenCalledTimes(1);
    expect(runAiseoAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        siteId: site.id,
        siteUrl: site.siteUrl,
        posts: [expect.objectContaining({ postId: 5554 })],
      }),
    );
    expect(onRowPublished).toHaveBeenCalledTimes(1);
    expect(onRowPublished).toHaveBeenCalledWith(
      expect.objectContaining({
        postId: 5554,
        faqSchemaJsonLd: expect.stringContaining("application/ld+json"),
      }),
    );
  });

  it("fails fast when updateWordPressPost returns success: false", async () => {
    updateWordPressPostMock.mockResolvedValue({
      success: false,
      error: "403 Forbidden from WordPress",
    });
    const onRowPublished = vi.fn<(payload: BulkRowPublishedPayload) => void>();

    await expect(
      publishBulkRowToWordPressSites(basePublishContext({ onRowPublished })),
    ).rejects.toThrow(/403 Forbidden/);
    expect(onRowPublished).not.toHaveBeenCalled();
  });

  it("fails fast when updateWordPressPost returns contentSaveWarning", async () => {
    updateWordPressPostMock.mockResolvedValue({
      success: true,
      postId: 5554,
      contentSaveWarning: "Persisted content did not match submitted body",
    });
    const onRowPublished = vi.fn<(payload: BulkRowPublishedPayload) => void>();

    await expect(
      publishBulkRowToWordPressSites(basePublishContext({ onRowPublished })),
    ).rejects.toThrow(/did not persist body content/i);
    expect(onRowPublished).not.toHaveBeenCalled();
  });
});

describe("One True Path static architecture contracts", () => {
  const here = dirname(fileURLToPath(import.meta.url));

  it("runs HTML QC once in bulk-row-content-media-phase and never in bulk-wordpress-publish-row", () => {
    const mediaSrc = readFileSync(join(here, "../bulk-row-content-media-phase.ts"), "utf8");
    const publishSrc = readFileSync(join(here, "../bulk-wordpress-publish-row.ts"), "utf8");
    expect(mediaSrc).toMatch(/skipHtmlQualityControl:\s*true/);
    expect(mediaSrc).toMatch(/forceRegenerateFaq:\s*Boolean\(options\.updateTargetPostId\)/);
    expect(publishSrc).not.toMatch(/runHarnessHtmlQualityControl/);
    expect(publishSrc).not.toMatch(/auditAndRepairLiveWordPressPost/);
  });

  it("routes Optimizer Studio Auto SEO directly into generateBlueprintAndContent with updateTargetPostId", () => {
    const autoSeoSrc = readFileSync(
      join(here, "../../overview/auto-seo-batch-runner.ts"),
      "utf8",
    );
    expect(autoSeoSrc).toMatch(/generateBlueprintAndContent/);
    expect(autoSeoSrc).toMatch(/updateTargetPostId:\s*targetPostId/);
    expect(autoSeoSrc).not.toMatch(/runAutoSeoBlogBodyRewrite/);
    expect(autoSeoSrc).not.toMatch(/runAutoSeoMetaAndFaqFinale/);
    expect(autoSeoSrc).toMatch(/if \(!publishedThisRow\)/);
  });
});
