import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCountResult } from "../lib/build-count.mjs";
import { validateReviewDoc } from "../lib/validate-review.mjs";

const skillRoot = path.resolve(__dirname, "../..");
const scriptsRoot = path.join(skillRoot, "scripts");

function runScript(script: string, args: string[]) {
  return spawnSync(process.execPath, [path.join(scriptsRoot, script), ...args], {
    encoding: "utf8",
    cwd: path.resolve(skillRoot, "../.."),
  });
}

function sampleReview(overrides: Record<string, unknown> = {}) {
  return {
    findings: [],
    ...overrides,
  };
}

describe("originality-authority scripts", () => {
  it("count --help prints usage and exit codes", () => {
    const result = runScript("count.mjs", ["--help"]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Usage:");
    expect(result.stderr).toContain("Exit codes:");
  });

  it("count without --inventory exits 2", () => {
    const result = runScript("count.mjs", []);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--inventory is required");
  });

  it("validate-review --help prints usage", () => {
    const result = runScript("validate-review.mjs", ["--help"]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Usage:");
  });

  it("buildCountResult counts posts and entities", () => {
    const result = buildCountResult({
      pages: [
        { id: 1, type: "post", title: "A", url: "https://example.com/a", status: "publish" },
        { id: 2, type: "service-area", title: "B", url: "https://example.com/b", status: "future" },
      ],
    });
    expect(result.postCount).toBe(1);
    expect(result.entityCount).toBe(1);
    expect(result.pageCount).toBe(2);
    expect(result.goalMet).toBe(false);
  });

  it("buildCountResult marks empty inventory as goalMet", () => {
    const result = buildCountResult({ pages: [] });
    expect(result.pageCount).toBe(0);
    expect(result.goalMet).toBe(true);
  });

  it("validateReviewDoc accepts a complete review", () => {
    const result = validateReviewDoc(sampleReview());
    expect(result.ok).toBe(true);
  });

  it("validateReviewDoc rejects a finding with no recommendation", () => {
    const result = validateReviewDoc(
      sampleReview({
        findings: [
          {
            quote: "We are industry leaders.",
            replacement: " ",
          },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("replacement"))).toBe(true);
    }
  });

  it("validate-review script exits 5 on bad review", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "originality-authority-"));
    const reviewPath = path.join(dir, "review.json");
    fs.writeFileSync(reviewPath, JSON.stringify({ findings: [{ quote: "x" }] }));
    const result = runScript("validate-review.mjs", ["--review", reviewPath]);
    expect(result.status).toBe(5);
  });
});
