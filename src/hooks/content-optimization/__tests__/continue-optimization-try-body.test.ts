import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const tryBodyPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../continue-optimization-try-body.ts",
);

describe("continue-optimization-try-body single Creator Studio path", () => {
  it("routes directly into generateBlueprintAndContent with updateTargetPostId", () => {
    const src = readFileSync(tryBodyPath, "utf8");
    expect(src).toMatch(/generateBlueprintAndContent/);
    expect(src).toMatch(/updateTargetPostId/);
    expect(src).not.toMatch(/generateBlueprintFlow/);
    expect(src).not.toMatch(/generateAndUploadFlow/);
    expect(src).not.toMatch(/blueprint-content-flow/);
    expect(src).not.toMatch(/content-generation-upload/);
  });

  it("still ensures stored SEO research before generate", () => {
    const src = readFileSync(tryBodyPath, "utf8");
    expect(src).toMatch(/ensureSeoResearchBriefForOptimize/);
    expect(src).toMatch(/buildOptimizeSelectionsFromStoredBrief/);
    expect(src).toMatch(/isAgentRunBatchKey\(batchKey\)/);
    expect(src).not.toMatch(/performKeywordResearchFlow/);
    expect(src).not.toMatch(/runTopicResearchFanout/);
  });
});
