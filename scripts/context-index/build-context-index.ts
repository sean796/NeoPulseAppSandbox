#!/usr/bin/env tsx
/**
 * Generate the Neo Pulse context index (markdown + plugin JSON catalog)
 * from PULSE_AGENT_REGISTRY and skills/*\/SKILL.md frontmatter.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PULSE_AGENT_REGISTRY } from "../../src/lib/agent-pipeline/pulse-agent-registry";
import {
  buildContextIndexEntries,
  parseSkillFrontmatterEntry,
  renderContextIndexJson,
  renderContextIndexMarkdown,
  type ContextIndexEntry,
} from "../../src/lib/context-index/build-context-index";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");

const SKILLS_DIR = path.join(REPO_ROOT, "skills");
const MARKDOWN_OUT = path.join(REPO_ROOT, "docs", "api", "pulse-engine", "context-index.md");
const JSON_OUT = path.join(
  REPO_ROOT,
  "wordpress-plugins",
  "neo-pulse-app",
  "includes",
  "context-index",
  "context-index.json",
);

function readSkillEntries(): ContextIndexEntry[] {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  const dirs = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const entries: ContextIndexEntry[] = [];
  for (const dir of dirs) {
    const skillPath = path.join(SKILLS_DIR, dir, "SKILL.md");
    if (!fs.existsSync(skillPath)) continue;
    const raw = fs.readFileSync(skillPath, "utf8");
    const relPath = `skills/${dir}/SKILL.md`;
    const parsed = parseSkillFrontmatterEntry(raw, relPath);
    if (parsed) {
      entries.push(parsed);
    }
  }
  return entries;
}

const entries = buildContextIndexEntries(PULSE_AGENT_REGISTRY, readSkillEntries());

fs.mkdirSync(path.dirname(MARKDOWN_OUT), { recursive: true });
fs.mkdirSync(path.dirname(JSON_OUT), { recursive: true });

fs.writeFileSync(MARKDOWN_OUT, renderContextIndexMarkdown(entries), "utf8");
fs.writeFileSync(JSON_OUT, renderContextIndexJson(entries), "utf8");

console.log(
  `Wrote ${entries.length} context index entries to:\n  - ${path.relative(REPO_ROOT, MARKDOWN_OUT)}\n  - ${path.relative(REPO_ROOT, JSON_OUT)}`,
);
