import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildCountResult } from "../lib/build-count.mjs";
import {
  earlierSectionUntouched,
  validateEditsDoc,
} from "../lib/validate-edits.mjs";

const skillRoot = path.resolve(__dirname, "../..");
const scriptsRoot = path.join(skillRoot, "scripts");

function runScript(script: string, args: string[]) {
  return spawnSync(process.execPath, [path.join(scriptsRoot, script), ...args], {
    encoding: "utf8",
    cwd: path.resolve(skillRoot, "../.."),
  });
}

describe("html-proof scripts", () => {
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

  it("validate-edits --help prints usage", () => {
    const result = runScript("validate-edits.mjs", ["--help"]);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("Usage:");
  });

  it("validate-edits without --edits exits 2", () => {
    const result = runScript("validate-edits.mjs", []);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--edits is required");
  });

  it("buildCountResult counts posts and other types", () => {
    const result = buildCountResult({
      pages: [
        { id: 1, type: "post", title: "A", url: "https://example.com/a", status: "publish" },
        { id: 2, type: "page", title: "B", url: "https://example.com/b", status: "publish" },
        { id: 3, type: "service-area", title: "C", url: "https://example.com/c", status: "publish" },
      ],
    });
    expect(result.postCount).toBe(1);
    expect(result.otherCount).toBe(2);
    expect(result.pageCount).toBe(3);
    expect(result.goalMet).toBe(false);
  });

  it("buildCountResult marks empty inventory as goalMet", () => {
    const result = buildCountResult({ pages: [] });
    expect(result.pageCount).toBe(0);
    expect(result.goalMet).toBe(true);
  });

  it("validateEditsDoc accepts empty arrays", () => {
    const result = validateEditsDoc({
      pageId: 12,
      gapEdits: [],
      sectionRewrites: [],
    });
    expect(result.ok).toBe(true);
  });

  it("validateEditsDoc accepts the unified edits array", () => {
    const result = validateEditsDoc({
      pageId: 12,
      edits: [
        {
          quote: "<td></td>",
          replacement: "<td>Filled from the page.</td>",
          before: "Empty description cell",
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("validateEditsDoc rejects an empty description cell left blank", () => {
    const result = validateEditsDoc({
      pageId: 12,
      edits: [
        {
          quote: "<tr><td>Customizable Roman shades</td><td></td></tr>",
          replacement: "<tr><td>Customizable Roman shades</td><td></td></tr>",
          before: "Empty description cell: Customizable Roman shades",
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("empty description cell"))).toBe(true);
    }
  });

  it("snap-issue clips only the blank FAQ row and fails", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "html-proof-snap-"));
    const html = path.join(dir, "faq.html");
    const outBlank = path.join(dir, "blank.png");
    const outFilled = path.join(dir, "filled.png");
    fs.writeFileSync(
      html,
      `<!doctype html><html><body><table>
<tr><th>Question</th><th>Answer</th></tr>
<tr><td>Which blinds handle shower splash?</td><td></td></tr>
<tr><td>Should real wood go in a wet ensuite?</td><td>Use EverWood faux wood in humid bathrooms.</td></tr>
</table></body></html>`,
    );
    const blank = runScript("snap-issue.mjs", [
      "--file",
      html,
      "--label",
      "Which blinds handle shower splash?",
      "--out",
      outBlank,
    ]);
    expect(blank.status).toBe(1);
    const blankJson = JSON.parse(String(blank.stdout || "").trim());
    expect(blankJson.ok).toBe(false);
    expect(blankJson.cellText).toBe("");
    expect(fs.existsSync(outBlank)).toBe(true);

    const filled = runScript("snap-issue.mjs", [
      "--file",
      html,
      "--label",
      "Should real wood go in a wet ensuite?",
      "--out",
      outFilled,
    ]);
    expect(filled.status).toBe(0);
    const filledJson = JSON.parse(String(filled.stdout || "").trim());
    expect(filledJson.ok).toBe(true);
    expect(filledJson.cellText).toContain("EverWood");
    expect(fs.existsSync(outFilled)).toBe(true);
  });

  it("validateEditsDoc rejects a bad gap edit", () => {
    const result = validateEditsDoc({
      pageId: 12,
      gapEdits: [{ quote: "", replacement: "ok" }],
      sectionRewrites: [],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("quote"))).toBe(true);
    }
  });

  it("validateEditsDoc rejects a rewrite that marks the earlier section", () => {
    const result = validateEditsDoc({
      pageId: 12,
      gapEdits: [],
      sectionRewrites: [
        {
          earlierHeading: "Heat loss",
          laterHeading: "More heat loss",
          replacementHtml: '<h2>More</h2><div data-html-proof-earlier="Heat loss"></div>',
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes("earlier section"))).toBe(true);
    }
  });

  it("earlierSectionUntouched fails when the first section is gone", () => {
    const earlier = "<h2>First</h2><p>Keep me.</p>";
    expect(earlierSectionUntouched(earlier, earlier + "<h2>Second</h2><p>New.</p>")).toBe(true);
    expect(earlierSectionUntouched(earlier, "<h2>Second</h2><p>New.</p>")).toBe(false);
  });

  it("validate-edits script accepts a good file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "html-proof-"));
    const file = path.join(dir, "edits.json");
    fs.writeFileSync(
      file,
      JSON.stringify({
        pageId: 1,
        gapEdits: [],
        sectionRewrites: [
          {
            earlierHeading: "First",
            laterHeading: "Second",
            replacementHtml: "<h2 id=\"second\">Second job</h2><p>Own thing.</p>",
          },
        ],
      }),
    );
    const result = runScript("validate-edits.mjs", ["--edits", file]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('"ok":true');
  });
});
