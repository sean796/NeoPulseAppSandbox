#!/usr/bin/env node
/**
 * Rebuild the Canada and US Hunter Douglas catalogs and the Web Compressed photo index
 * from the private neodigitalca/hunter-douglas repo.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  HD_REPO,
  buildPhotoIndex,
  guideExtractionMessages,
  listSpecGuides,
  validateGuideFacts,
} from "./lib/catalog-builder.mjs";
import { EXIT, EXIT_HELP, parseArgs, printErr, printJson } from "./lib/cli.mjs";

const require = createRequire(import.meta.url);
const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(SKILL_DIR, "../..");

const USAGE = `Usage:
  node skills/hunter-douglas-sitemap-optimizer/scripts/sync-catalog.mjs [--work-dir <clone>] [--model <id>]

Options:
  --work-dir  Sparse clone of ${HD_REPO} (default: %TEMP%/neo-hunter-douglas, cloned when missing)
  --model     OpenRouter model for guide fact extraction (default: research model)
  --help      Show help

Writes assets/catalog-ca.json, assets/catalog-us.json, and assets/photo-index.json (the hub reads them in place).

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}

const workDir = typeof flags["work-dir"] === "string"
  ? path.resolve(flags["work-dir"])
  : path.join(os.tmpdir(), "neo-hunter-douglas");
const { openRouterKey } = require(path.join(ROOT, "scripts/load-root-openrouter-env.cjs"));
const model = typeof flags.model === "string"
  ? flags.model
  : process.env.NEO_PULSE_AGENT_RESEARCH_MODEL?.trim() || "google/gemini-3.8-flash";

if (!openRouterKey) {
  printErr("Error: OPENROUTER_API_KEY is missing from .env or the environment.");
  process.exit(EXIT.WORKER);
}

function git(args) {
  return execFileSync("git", ["-C", workDir, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function ensureClone() {
  if (!fs.existsSync(path.join(workDir, ".git"))) {
    execFileSync(
      "gh",
      ["repo", "clone", HD_REPO, workDir, "--", "--depth", "1", "--filter=blob:none", "--sparse"],
      { stdio: "inherit" },
    );
  }
  git(["sparse-checkout", "set", "HD Product Guides"]);
}

async function pdfText(filePath) {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(fs.readFileSync(filePath)) });
  try {
    const result = await parser.getText();
    return String(result.text ?? "");
  } finally {
    await parser.destroy();
  }
}

async function extractFacts(guide) {
  const text = await pdfText(path.join(workDir, guide.path));
  if (text.trim().length < 200) throw new Error(`${guide.file}: PDF text is empty`);
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openRouterKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://neodigital.ca/neo-pulse/",
      "X-Title": "NEO Pulse Hunter Douglas catalog sync",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: guideExtractionMessages(guide, text),
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${guide.file}: OpenRouter ${res.status} ${body.slice(0, 300)}`);
  const content = JSON.parse(body)?.choices?.[0]?.message?.content;
  const raw = typeof content === "string" ? JSON.parse(content) : content;
  return validateGuideFacts(raw, guide);
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
      printErr(`  ${items[index].id} ${items[index].file}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return out;
}

function writeJson(name, value) {
  fs.writeFileSync(path.join(SKILL_DIR, "assets", name), `${JSON.stringify(value, null, 2)}\n`);
}

try {
  ensureClone();
  const ref = git(["rev-parse", "HEAD"]).trim();
  const paths = git(["ls-tree", "-r", "--name-only", "HEAD"]).split(/\r?\n/).filter(Boolean);
  const photoIndex = buildPhotoIndex(paths, { ref });
  const guides = listSpecGuides(paths);
  if (!photoIndex.photoCount || !guides.length) {
    printErr(`Error: repo tree has ${photoIndex.photoCount} photos and ${guides.length} spec guides`);
    process.exit(EXIT.COUNTS);
  }
  printErr(`Extracting ${guides.length} spec guides with ${model}`);
  const facts = await mapLimit(guides, 4, extractFacts);
  const generatedAt = new Date().toISOString();
  for (const region of ["CA", "US"]) {
    const regionGuides = guides
      .map((guide, index) => ({ ...guide, ...facts[index] }))
      .filter((guide) => guide.region === region);
    writeJson(`catalog-${region.toLowerCase()}.json`, {
      repo: HD_REPO,
      ref,
      region,
      generatedAt,
      model,
      guideCount: regionGuides.length,
      guides: regionGuides,
    });
  }
  writeJson("photo-index.json", { ...photoIndex, generatedAt });
  printJson({
    ok: true,
    ref,
    guides: guides.length,
    photos: photoIndex.photoCount,
    caPhotos: photoIndex.photos.filter((p) => p.region === "CA").length,
    usPhotos: photoIndex.photos.filter((p) => p.region === "US").length,
    videos: photoIndex.videoCount,
  });
  process.exit(EXIT.OK);
} catch (err) {
  printErr(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(EXIT.WORKER);
}
