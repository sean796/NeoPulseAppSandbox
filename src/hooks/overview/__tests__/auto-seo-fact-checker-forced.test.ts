import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Auto SEO strict one-pass contract", () => {
  const hookSource = readFileSync(
    resolve(__dirname, "../use-overview-tab-auto-seo-optimize-all.ts"),
    "utf8",
  );
  const runnerSource = readFileSync(
    resolve(__dirname, "../../../lib/overview/auto-seo-batch-runner.ts"),
    "utf8",
  );
  const pipelineSource = readFileSync(
    resolve(__dirname, "../../../lib/overview/overview-auto-seo-research-content-pipeline.ts"),
    "utf8",
  );

  it("runs a two-step one-pass content flow with no brief mutation", () => {
    expect(runnerSource).toContain("AUTO_SEO_STEPS_PER_POST = 2");
    expect(runnerSource).toContain('AUTO_SEO_STEP_OPTIMIZING = "Optimizing content"');
    expect(runnerSource).toContain('AUTO_SEO_STEP_UPLOAD = "Uploading to WordPress"');
    expect(hookSource).not.toContain("SERP Research Brief");
    expect(hookSource).not.toContain("handleDataForSeoResearch");
    expect(hookSource).not.toContain("uploadOverviewResearchedRowToWordPress");
  });

  it("never halts the whole batch on a single post auth or research error", () => {
    expect(hookSource).not.toContain("AUTH_HALT_RE");
    expect(hookSource).not.toContain("haltIfUnauthorized");
    expect(pipelineSource).toContain("onPostError");
    expect(pipelineSource).toContain("A single post failure never stops the rest of the batch");
  });

  it("uses frozen job snapshots and no Vite HMR kill switch on module load", () => {
    expect(hookSource).toContain("freezeAutoSeoJobsFromRows");
    expect(hookSource).toContain("runAutoSeoBlogBatch");
    expect(hookSource).toContain("writeAutoSeoBatchCheckpoint");
    expect(hookSource).not.toMatch(/if \(typeof window !== "undefined"\) \{\s*nextOptimizeAllRunId\(\);/);
  });

  it("preflights auth and marks failed posts as errors without stopping the batch", () => {
    expect(hookSource).toContain("testWordPressConnection");
    expect(hookSource).toContain("resolveOpenRouterApiKeyForHarness");
    expect(hookSource).toContain("onRowFailed");
    expect(hookSource).toContain("skipBatchProgressMutation: true");
  });
});
