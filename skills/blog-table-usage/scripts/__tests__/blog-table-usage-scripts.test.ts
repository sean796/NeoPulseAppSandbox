import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const skillRoot = path.resolve(__dirname, "../..");
const scriptsRoot = path.join(skillRoot, "scripts");

function runScript(script: string, args: string[] = []) {
  return spawnSync(process.execPath, [path.join(scriptsRoot, script), ...args], {
    encoding: "utf8",
    cwd: path.resolve(skillRoot, "../.."),
  });
}

describe("blog-table-usage scripts", () => {
  it("show-prompt --help prints usage and exit codes", () => {
    const result = runScript("show-prompt.mjs", ["--help"]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Usage:");
    expect(result.stderr).toContain("Exit codes:");
  });

  it("show-prompt prints standing prompt JSON", () => {
    const result = runScript("show-prompt.mjs");
    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.ok).toBe(true);
    expect(payload.skillId).toBe("content.blog.table-usage");
    expect(payload.livePrompt).toContain("Not every post needs a table.");
    expect(payload.livePrompt).toContain("Product comparisons: yes.");
    expect(payload.livePrompt).toContain("Troubleshooting articles: usually no table.");
    expect(payload.livePrompt).not.toContain("\u2014");
  });
});
