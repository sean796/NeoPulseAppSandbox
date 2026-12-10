import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PULSE_AGENT_REGISTRY } from "@/lib/agent-pipeline/pulse-agent-registry";
import {
  buildContextIndexEntries,
  filterPickedContextIds,
  parseSkillFrontmatterEntry,
  renderContextIndexJson,
  renderContextIndexMarkdown,
  type ContextIndexEntry,
} from "@/lib/context-index/build-context-index";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const SKILLS_DIR = path.join(REPO_ROOT, "skills");
const MARKDOWN_PATH = path.join(REPO_ROOT, "docs", "api", "pulse-engine", "context-index.md");
const JSON_PATH = path.join(
  REPO_ROOT,
  "wordpress-plugins",
  "neo-pulse-app",
  "includes",
  "context-index",
  "context-index.json",
);

function loadSkillEntries(): ContextIndexEntry[] {
  const dirs = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const out: ContextIndexEntry[] = [];
  for (const dir of dirs) {
    const file = path.join(SKILLS_DIR, dir, "SKILL.md");
    if (!fs.existsSync(file)) continue;
    const parsed = parseSkillFrontmatterEntry(fs.readFileSync(file, "utf8"), `skills/${dir}/SKILL.md`);
    if (parsed) out.push(parsed);
  }
  return out;
}

describe("context index builder", () => {
  const entries = buildContextIndexEntries(PULSE_AGENT_REGISTRY, loadSkillEntries());

  it("includes every PULSE_AGENT_REGISTRY id and skills omitted from registry", () => {
    const ids = new Set(entries.map((e) => e.id));
    for (const reg of PULSE_AGENT_REGISTRY) {
      expect(ids.has(reg.id)).toBe(true);
    }
    expect(ids.has("content.scenario.without-persona")).toBe(true);
  });

  it("matches committed markdown and plugin JSON catalog", () => {
    const committedMd = fs.readFileSync(MARKDOWN_PATH, "utf8");
    const committedJson = fs.readFileSync(JSON_PATH, "utf8");

    expect(committedMd).toBe(renderContextIndexMarkdown(entries));
    expect(committedJson).toBe(renderContextIndexJson(entries));
  });
});

describe("filterPickedContextIds", () => {
  const sample: ContextIndexEntry[] = [
    { id: "a.one", description: "First", path: "skills/a/SKILL.md" },
    { id: "b.two", description: "Second", path: "skills/b/SKILL.md" },
    { id: "c.three", description: "Third", path: "skills/c/SKILL.md" },
    { id: "d.four", description: "Fourth", path: "skills/d/SKILL.md" },
  ];

  it("drops unknown ids, preserves order, and caps at 3", () => {
    const raw = JSON.stringify({
      ids: ["unknown.id", "c.three", "a.one", "c.three", "d.four", "b.two"],
    });
    const picked = filterPickedContextIds(raw, sample);
    expect(picked.map((e) => e.id)).toEqual(["c.three", "a.one", "d.four"]);
  });

  it("returns empty array when model returns only unknown ids", () => {
    const picked = filterPickedContextIds(JSON.stringify({ ids: ["nope.1", "nope.2"] }), sample);
    expect(picked).toEqual([]);
  });

  it("throws on invalid JSON or missing ids array", () => {
    expect(() => filterPickedContextIds("not json", sample)).toThrow();
    expect(() => filterPickedContextIds(JSON.stringify({ matches: [] }), sample)).toThrow();
  });
});
