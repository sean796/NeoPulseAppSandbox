import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = dirname(fileURLToPath(import.meta.url));
const enrichmentPath = join(dir, "../bulk-row-research-enrichment.ts");
const contentMediaPath = join(dir, "../bulk-row-content-media-phase.ts");
const contentImagePath = join(dir, "../bulk-row-content-image-phase.ts");
const keywordAnalyzePath = join(dir, "../bulk-csv-keyword-analyze.ts");
const batchPath = join(dir, "../bulk-batch-run-context.ts");
const splashHookPath = join(dir, "../../../hooks/bulk/use-bulk-splash-ai-status.ts");
const linkMatchPath = join(dir, "../../content-generation/internal-link-intent-match.ts");
const blueprintDraftPath = join(dir, "../bulk-row-blueprint-draft-phase.ts");
const publishMediaPath = join(dir, "../bulk-wordpress-publish-media.ts");
const harnessPath = join(dir, "../bulk-markdown-content-harness.ts");
const typesPath = join(dir, "../bulk-auto-generate-types.ts");

describe("bulk row research one brief pass", () => {
  it("builds the brief without topic fan-out", () => {
    const enrichment = readFileSync(enrichmentPath, "utf8");
    expect(enrichment).not.toMatch(/runTopicResearchFanout/);
    expect(enrichment).not.toMatch(/forceFreshTopicFanout/);
  });

  it("builds the Import research brief with the live brief wave", () => {
    const enrichment = readFileSync(enrichmentPath, "utf8");
    expect(enrichment).toMatch(/fetchSeoContentBriefWave/);
    expect(enrichment).not.toMatch(/no live LLM audit/);
    expect(enrichment).not.toMatch(/fallbackSeoContentBrief/);
  });

  it("runs the Blog Ideas fact checker then research disclosure after FAQ", () => {
    const contentMedia = readFileSync(contentMediaPath, "utf8");
    expect(contentMedia).toMatch(/prepareHarnessContentForUpload/);
    expect(contentMedia).toMatch(/skipProductFactCheck:\s*true/);
    expect(contentMedia).toMatch(/applyProductFactCheckResearchAndHtmlAudit/);
    expect(contentMedia).toMatch(/runMetaAndFaqTask/);
    const prep = readFileSync(join(dir, "../../content-generation/harness-upload-prep.ts"), "utf8");
    expect(prep).toMatch(/runProductFactChecker/);
    expect(prep).toMatch(/promoteFactSourceMarkdownLinks/);
    expect(prep).toMatch(/insertResearchAndFactCheckingDisclosure/);
    expect(prep).toMatch(/runHarnessHtmlQualityControl/);
    expect(prep).toMatch(/applyLinkTargetsPlanToHtml/);
    const draft = readFileSync(blueprintDraftPath, "utf8");
    expect(draft).toMatch(/Blueprint\.\.\./);
    expect(draft).not.toMatch(/Blueprint \+ SEO draft/);
    expect(draft).not.toMatch(/generateMetaDescription/);
    const harness = readFileSync(harnessPath, "utf8");
    expect(harness).not.toMatch(/collectSectionClaims/);
  });

  it("keeps DataForSEO and skips OpenRouter keyword analysis", () => {
    const keywordAnalyze = readFileSync(keywordAnalyzePath, "utf8");
    expect(keywordAnalyze).toMatch(/emptyKeywordAiAnalysis/);
    expect(keywordAnalyze).not.toMatch(/fan-out brief path/);
    expect(keywordAnalyze).not.toMatch(/analyzeKeywordWithAI/);
    expect(keywordAnalyze).not.toMatch(/OpenRouter keyword analysis started/);
  });

  it("does not abort the batch when one row fails", () => {
    const batch = readFileSync(batchPath, "utf8");
    expect(batch).not.toMatch(/controller\.abort\(\)/);
  });

  it("maps splash status locally with no model call", () => {
    const splash = readFileSync(splashHookPath, "utf8");
    expect(splash).toMatch(/defaultSplashStatusForStep/);
    expect(splash).not.toMatch(/generateBulkSplashStatus/);
  });

  it("matches internal links in one model call", () => {
    const linkMatch = readFileSync(linkMatchPath, "utf8");
    expect(linkMatch).toMatch(/Match every query below/);
    expect(linkMatch).not.toMatch(/pLimit/);
    expect(linkMatch).toMatch(/LINK_INTENT_MATCH_CONCURRENCY = 1/);
  });

  it("keeps the sheet title and skips the title agent when a title is present", () => {
    const draft = readFileSync(blueprintDraftPath, "utf8");
    expect(draft).toMatch(/Import Studio and CSV rows: keep the sheet title/);
    expect(draft).toMatch(/sheetTitle/);
    expect(draft).toMatch(/enrichedRow\.title\?\.trim\(\)/);
  });

  it("never gates WordPress upload on a missing featured image", () => {
    const publishMedia = readFileSync(publishMediaPath, "utf8");
    const publishRow = readFileSync(join(dir, "../bulk-wordpress-publish-row.ts"), "utf8");
    expect(publishMedia).not.toMatch(/Featured image was required/);
    expect(publishMedia).toMatch(/Never upload here/);
    expect(publishRow).toMatch(/Content first\. No featured_media on create/);
    expect(publishRow).not.toMatch(/Featured image attach skipped \(non-fatal\)/);
  });

  it("keeps Studio parallel harness Promise.all by default", () => {
    const harness = readFileSync(harnessPath, "utf8");
    expect(harness).toMatch(
      /const \[overviewIsolated, researchIsolated, \.\.\.bodyIsolated\] = await Promise\.all/,
    );
    expect(harness).toMatch(/buildBlogHarnessResearchAgent/);
    expect(harness).toMatch(/requireResearch:\s*true/);
    expect(harness).toMatch(/sequentialHarnessSections/);
    expect(harness).toMatch(/finalizeStitchedHarnessHtml/);
    expect(harness).toMatch(/runDeterministicHarnessHtmlCleanup/);
    expect(harness).not.toMatch(/await runHarnessHtmlQualityControl\(/);
  });

  it("uses the same OpenRouter key path for featured image as chat", () => {
    const contentMedia = readFileSync(contentMediaPath, "utf8");
    const contentImage = readFileSync(contentImagePath, "utf8");
    expect(contentMedia).toMatch(/options\.openRouterApiKey \|\| loadApiKey\(\)/);
    expect(contentImage).toMatch(/DEFAULT_IMAGE_MODEL/);
    expect(contentMedia).toMatch(/runContentTask/);
    expect(contentMedia).toMatch(/runMetaAndFaqTask/);
    expect(contentImage).toMatch(/runBulkRowFeaturedImageTask/);
    expect(contentMedia).toMatch(/prestartedFeaturedImagePromise/);
    expect(contentMedia).toMatch(/runFeaturedImageLane/);
    expect(contentMedia).toMatch(/Promise\.all\(\[\s*runContentTask/);
  });

  it("drops Import-only fan-out flag from bulk options", () => {
    const types = readFileSync(typesPath, "utf8");
    expect(types).not.toMatch(/forceFreshTopicFanout/);
    expect(types).toMatch(/sequentialHarnessSections/);
    expect(types).toMatch(/prestartedFeaturedImagePromise/);
    expect(types).toMatch(/prestartedWarehousePromise/);
  });
});
