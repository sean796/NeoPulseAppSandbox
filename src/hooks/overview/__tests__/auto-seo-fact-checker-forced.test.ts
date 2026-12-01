import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Auto SEO strict one-pass contract", () => {
  const hookSource = readFileSync(
    resolve(__dirname, "../use-overview-tab-auto-seo-optimize-all.ts"),
    "utf8",
  );

  it("runs a two-step one-pass content flow with no brief mutation", () => {
    expect(hookSource).toContain("AUTO_SEO_STEPS_PER_POST = 2");
    expect(hookSource).toContain('AUTO_SEO_STEP_OPTIMIZING = "Optimizing content"');
    expect(hookSource).toContain('AUTO_SEO_STEP_UPLOAD = "Uploading to WordPress"');
    expect(hookSource).not.toContain("SERP Research Brief");
    expect(hookSource).not.toContain("handleDataForSeoResearch");
    expect(hookSource).not.toContain("uploadOverviewResearchedRowToWordPress");
  });

  it("does not run fact-checker, FAQ claim extraction, or live WordPress re-audit", () => {
    expect(hookSource).not.toContain("applyProductFactCheckResearchAndHtmlAudit");
    expect(hookSource).not.toContain("extractSectionMaterialClaims");
    expect(hookSource).not.toContain("auditAndRepairLiveWordPressPost");
    expect(hookSource).not.toContain("runProductFactChecker");
    expect(hookSource).not.toContain("FACT_CHECKER_STEP_LABEL");
    expect(hookSource).not.toContain("AUTO_SEO_STEP_FACT_CHECKER");
    expect(hookSource).toContain("runDeterministicHarnessHtmlCleanup");
    expect(hookSource).toContain("keepFirstAnswerParagraph");
    expect(hookSource).toContain("ensureTheadThScopeCol");
  });

  it("preflights auth and marks failed posts as errors", () => {
    expect(hookSource).toContain("testWordPressConnection");
    expect(hookSource).toContain("resolveOpenRouterApiKeyForHarness");
    expect(hookSource).toContain("AUTH_HALT_RE");
    expect(hookSource).toContain("markUrlFailed(url, msg)");
    expect(hookSource).toContain("skipBatchProgressMutation: true");
  });
});
