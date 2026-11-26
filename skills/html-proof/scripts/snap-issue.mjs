#!/usr/bin/env node
/**
 * Clip one table row that matches a label and confirm the second cell has a real answer.
 *
 * Usage:
 *   node skills/html-proof/scripts/snap-issue.mjs --url URL --label "Question text" --out clip.png
 *   node skills/html-proof/scripts/snap-issue.mjs --file fixture.html --label "Question text" --out clip.png
 *
 * Prints JSON: { ok, cellText, label, out }
 * Exit 1 when the second cell is blank or equals the label.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import { EXIT, failUsage, parseArgs, printErr, printJson } from "./lib/cli.mjs";

const USAGE = `Usage:
  node skills/html-proof/scripts/snap-issue.mjs --url URL --label TEXT --out clip.png
  node skills/html-proof/scripts/snap-issue.mjs --file PATH --label TEXT --out clip.png

Exit codes:
  0  second cell has a real answer (not blank, not the label)
  1  blank cell, label-only cell, or row not found
  2  invalid arguments`;

function normalizeText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function textsMatch(a, b) {
  const left = normalizeText(a).toLowerCase();
  const right = normalizeText(b).toLowerCase();
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (flags.help === true) {
    printErr(USAGE);
    process.exit(EXIT.OK);
  }

  const label = typeof flags.label === "string" ? flags.label.trim() : "";
  const out = typeof flags.out === "string" ? flags.out.trim() : "";
  const urlFlag = typeof flags.url === "string" ? flags.url.trim() : "";
  const fileFlag = typeof flags.file === "string" ? flags.file.trim() : "";

  if (!label) failUsage("--label is required", USAGE);
  if (!out) failUsage("--out is required", USAGE);
  if (!urlFlag && !fileFlag) failUsage("--url or --file is required", USAGE);
  if (urlFlag && fileFlag) failUsage("pass only one of --url or --file", USAGE);

  let targetUrl = urlFlag;
  if (fileFlag) {
    const abs = path.resolve(fileFlag);
    if (!fs.existsSync(abs)) failUsage(`file not found: ${abs}`, USAGE);
    targetUrl = pathToFileURL(abs).href;
  }

  const outAbs = path.resolve(out);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60000 });

    const match = await page.evaluate((wanted) => {
      const normalize = (value) =>
        String(value ?? "")
          .replace(/\u00a0/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const wantedNorm = normalize(wanted).toLowerCase();
      const rows = Array.from(document.querySelectorAll("table tr"));
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const cells = Array.from(row.querySelectorAll("td, th"));
        if (cells.length < 2) continue;
        const first = normalize(cells[0].innerText);
        const second = normalize(cells[1].innerText);
        const firstNorm = first.toLowerCase();
        if (
          firstNorm === wantedNorm ||
          firstNorm.includes(wantedNorm) ||
          wantedNorm.includes(firstNorm)
        ) {
          return { index: i, first, second };
        }
      }
      return null;
    }, label);

    if (!match) {
      printJson({
        ok: false,
        cellText: "",
        label,
        out: outAbs,
        error: "row not found",
      });
      process.exit(1);
    }

    const handles = await page.$$("table tr");
    const rowHandle = handles[match.index];
    if (!rowHandle) {
      printJson({
        ok: false,
        cellText: "",
        label,
        out: outAbs,
        error: "row handle missing",
      });
      process.exit(1);
    }

    await rowHandle.screenshot({ path: outAbs, type: "png" });

    const cellText = normalizeText(match.second);
    const labelText = normalizeText(match.first || label);
    const ok =
      cellText !== "" &&
      !textsMatch(cellText, labelText) &&
      cellText.toLowerCase() !== normalizeText(label).toLowerCase();

    printJson({
      ok,
      cellText,
      label: labelText,
      out: outAbs,
    });
    process.exit(ok ? EXIT.OK : 1);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
