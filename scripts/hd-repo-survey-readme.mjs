/**
 * Survey neodigitalca/hunter-douglas, write asset manifest, optionally push README.md.
 *
 * Usage:
 *   node scripts/hd-repo-survey-readme.mjs
 *   node scripts/hd-repo-survey-readme.mjs --push
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "test-output");
const OWNER = "neodigitalca";
const REPO = "hunter-douglas";
const BRANCH = "main";
const PUSH = process.argv.includes("--push");

function ghApi(path) {
  const out = execFileSync("gh", ["api", path], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out);
}

function guideType(fileName) {
  if (/Price_Guide/i.test(fileName)) return "Price Guide";
  if (/Reference_Guide/i.test(fileName)) return "Reference Guide";
  if (/Product_Specifications_Guide/i.test(fileName)) return "Product Specifications Guide";
  return "Guide";
}

function humanProductFromFile(name) {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSurvey(tree) {
  const blobs = tree.filter((t) => t.type === "blob");
  const pdfs = [];
  const videos = [];
  const csvs = [];
  const photos = [];

  for (const b of blobs) {
    const path = b.path;
    const size = Number(b.size || 0);
    if (path.endsWith(".DS_Store")) continue;
    if (path.startsWith("HD Product Guides/") && path.toLowerCase().endsWith(".pdf")) {
      const file = path.split("/").pop();
      const region =
        path.includes("/Canada/") || /_CA_/i.test(file)
          ? "Canada"
          : path.includes("/USA/") || /_US_/i.test(file)
            ? "USA"
            : "Shared";
      pdfs.push({
        path,
        file,
        size,
        region,
        type: guideType(file),
        label: humanProductFromFile(file)
          .replace(/ - Product Specifications Guide (?:CA|US) - .*/i, "")
          .replace(/ - Reference Guide(?: (?:CA|SU|US))? - .*/i, "")
          .replace(/ - Price Guide (?:CA|US) - .*/i, "")
          .replace(/ Hunter Douglas - Price Guide (?:CA|US) - .*/i, "Hunter Douglas"),
      });
      continue;
    }
    if (path.startsWith("Hunter Douglas Photography/Videos/") && path.toLowerCase().endsWith(".mp4")) {
      videos.push({ path, file: path.split("/").pop(), size });
      continue;
    }
    if (path.toLowerCase().endsWith(".csv")) {
      csvs.push({ path, file: path.split("/").pop(), size });
      continue;
    }
    if (
      path.startsWith("Hunter Douglas Photography/") &&
      (path.toLowerCase().endsWith(".jpg") || path.toLowerCase().endsWith(".mp4"))
    ) {
      const parts = path.split("/");
      const region = parts[1] || "";
      const isWeb = parts.includes("Web Compressed");
      const category = isWeb ? parts[3] || "" : parts[2] || "";
      const subcategory = isWeb ? parts[4] || "" : parts[3] || "";
      const product = isWeb ? parts[5] || "" : parts[4] || "";
      photos.push({
        path,
        file: parts[parts.length - 1],
        size,
        region,
        webCompressed: isWeb,
        category,
        subcategory,
        product,
        ext: path.toLowerCase().endsWith(".mp4") ? "mp4" : "jpg",
      });
    }
  }

  pdfs.sort((a, b) => a.file.localeCompare(b.file));
  videos.sort((a, b) => a.file.localeCompare(b.file));
  csvs.sort((a, b) => a.path.localeCompare(b.path));
  photos.sort((a, b) => a.path.localeCompare(b.path));

  const caWeb = photos.filter(
    (p) => p.region === "Hunter Douglas Photography - Canada" && p.webCompressed && p.ext === "jpg",
  );
  const usWeb = photos.filter(
    (p) => p.region === "Hunter Douglas Photography - USA" && p.webCompressed && p.ext === "jpg",
  );
  const caFull = photos.filter(
    (p) => p.region === "Hunter Douglas Photography - Canada" && !p.webCompressed && p.ext === "jpg",
  );
  const usFull = photos.filter(
    (p) => p.region === "Hunter Douglas Photography - USA" && !p.webCompressed && p.ext === "jpg",
  );

  const caProducts = new Map();
  for (const p of caFull) {
    const key = [p.category, p.subcategory, p.product].filter(Boolean).join(" / ");
    if (!key) continue;
    caProducts.set(key, (caProducts.get(key) || 0) + 1);
  }
  const usProducts = new Map();
  for (const p of usFull) {
    const key = [p.category, p.subcategory, p.product].filter(Boolean).join(" / ");
    if (!key) continue;
    usProducts.set(key, (usProducts.get(key) || 0) + 1);
  }

  const usaOnlyLines = [...usProducts.keys()].filter((k) => !caProducts.has(k)).sort();

  const toCatalog = (list, prefix) => {
    let seq = 1;
    return list.map((p) => ({
      id: `${prefix}${String(seq++).padStart(3, "0")}`,
      path: p.path,
      file: p.file,
      region: p.region.includes("Canada") ? "Canada" : "USA",
      category: p.category,
      subcategory: p.subcategory,
      product: p.product,
      label: p.file.replace(/\.jpg$/i, "").replace(/-/g, " "),
    }));
  };
  const photoCatalogCa = toCatalog(caWeb, "C");
  const photoCatalogUsa = toCatalog(usWeb, "U");
  /** CA dealers: CA Web Compressed + USA-only product lines. */
  const photoCatalog = [
    ...photoCatalogCa,
    ...photoCatalogUsa.filter((p) => {
      const key = [p.category, p.subcategory, p.product].filter(Boolean).join(" / ");
      return usaOnlyLines.includes(key);
    }),
  ].map((p, i) => ({ ...p, id: `P${String(i + 1).padStart(3, "0")}` }));

  const toGuideCatalog = (list, prefix) =>
    list.map((g, i) => ({
      id: `${prefix}${String(i + 1).padStart(2, "0")}`,
      path: g.path,
      file: g.file,
      region: g.region,
      type: g.type,
      label: g.label,
      size: g.size,
    }));
  const guideCatalogCa = toGuideCatalog(
    pdfs.filter((g) => g.region === "Canada" || g.region === "Shared"),
    "G",
  );
  const guideCatalogUsa = toGuideCatalog(
    pdfs.filter((g) => g.region === "USA" || g.region === "Shared"),
    "U",
  );
  /** Legacy flat id catalog (CA-first) for older match scripts. */
  const guideCatalog = guideCatalogCa;

  return {
    surveyedAt: new Date().toISOString(),
    repo: `${OWNER}/${REPO}`,
    branch: BRANCH,
    totals: {
      blobs: blobs.length,
      trees: tree.filter((t) => t.type === "tree").length,
      pdfs: pdfs.length,
      jpg: photos.filter((p) => p.ext === "jpg").length,
      mp4: photos.filter((p) => p.ext === "mp4").length + videos.length,
      csv: csvs.length,
    },
    guides: guideCatalog,
    videos,
    csvs,
    photography: {
      canada: {
        fullJpg: caFull.length,
        webJpg: caWeb.length,
        productLines: [...caProducts.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([line, count]) => ({ line, count })),
      },
      usa: {
        fullJpg: usFull.length,
        webJpg: usWeb.length,
        productLines: [...usProducts.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([line, count]) => ({ line, count })),
        usaOnlyLines,
      },
      standaloneVideos: videos,
    },
    photoCatalog,
    photoCatalogCa,
    photoCatalogUsa,
    guideCatalog,
    guideCatalogCa,
    guideCatalogUsa,
  };
}

function formatBytes(n) {
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

function buildReadme(survey) {
  const lines = [];
  lines.push("# Hunter Douglas asset library");
  lines.push("");
  lines.push(
    "Private Neo Digital media library for Hunter Douglas product photography, short videos, and Canadian Product Specifications / Reference / Price Guides. Used by dealer sites (for example Blind Magic) after assets are uploaded into each site's WordPress Media Library. This repo is private; do not hotlink raw GitHub URLs on live pages.",
  );
  lines.push("");
  lines.push(`Surveyed: \`${survey.surveyedAt}\` on branch \`${survey.branch}\`.`);
  lines.push("");
  lines.push("## Contents at a glance");
  lines.push("");
  lines.push("| Kind | Count |");
  lines.push("| --- | ---: |");
  lines.push(`| Total files (blobs) | ${survey.totals.blobs} |`);
  lines.push(`| JPG photos | ${survey.totals.jpg} |`);
  lines.push(`| MP4 videos | ${survey.totals.mp4} |`);
  lines.push(`| PDF guides | ${survey.totals.pdfs} |`);
  lines.push(`| CSV indexes | ${survey.totals.csv} |`);
  lines.push("");
  lines.push("## Folder layout");
  lines.push("");
  lines.push("```");
  lines.push("HD Product Guides/          # 30 CA PDF guides (specs, reference, price)");
  lines.push("Hunter Douglas Photography/");
  lines.push("  Hunter Douglas Photography - Canada/");
  lines.push("    Blinds|Motorization|Shades|Shutters/...  # full-res JPG + product MP4s");
  lines.push("    Web Compressed/...                       # web-ready JPG mirrors");
  lines.push("  Hunter Douglas Photography - USA/");
  lines.push("    ...same categories + Horizontal blinds + Alustra woven roman");
  lines.push("    Web Compressed/...");
  lines.push("  Videos/                    # 13 standalone MP4 clips");
  lines.push("  _Index - original HD file names.csv");
  lines.push("```");
  lines.push("");
  lines.push("## HD Product Guides (Canada)");
  lines.push("");
  lines.push("| Type | File | Size |");
  lines.push("| --- | --- | ---: |");
  for (const g of survey.guides) {
    lines.push(`| ${g.type} | \`${g.file}\` | ${formatBytes(g.size)} |`);
  }
  lines.push("");
  lines.push("### Guide types");
  lines.push("");
  lines.push(
    `- Product Specifications Guides: ${survey.guides.filter((g) => g.type === "Product Specifications Guide").length}`,
  );
  lines.push(
    `- Reference Guides: ${survey.guides.filter((g) => g.type === "Reference Guide").length}`,
  );
  lines.push(`- Price Guides: ${survey.guides.filter((g) => g.type === "Price Guide").length}`);
  lines.push("");
  lines.push("## Photography");
  lines.push("");
  lines.push("### Canada");
  lines.push("");
  lines.push(
    `- Full-res JPG: ${survey.photography.canada.fullJpg}; Web Compressed JPG: ${survey.photography.canada.webJpg}`,
  );
  lines.push(`- Product lines (${survey.photography.canada.productLines.length}):`);
  lines.push("");
  for (const row of survey.photography.canada.productLines) {
    lines.push(`- ${row.line} (${row.count})`);
  }
  lines.push("");
  lines.push("### USA");
  lines.push("");
  lines.push(
    `- Full-res JPG: ${survey.photography.usa.fullJpg}; Web Compressed JPG: ${survey.photography.usa.webJpg}`,
  );
  lines.push(`- Product lines (${survey.photography.usa.productLines.length}):`);
  lines.push("");
  for (const row of survey.photography.usa.productLines) {
    lines.push(`- ${row.line} (${row.count})`);
  }
  lines.push("");
  lines.push("USA-only product lines (not present under Canada full-res folders):");
  lines.push("");
  for (const line of survey.photography.usa.usaOnlyLines) {
    lines.push(`- ${line}`);
  }
  lines.push("");
  lines.push("Prefer **Web Compressed** JPGs for site uploads.");
  lines.push("");
  lines.push("## Standalone videos (`Hunter Douglas Photography/Videos/`)");
  lines.push("");
  for (const v of survey.videos) {
    lines.push(`- \`${v.file}\` (${formatBytes(v.size)})`);
  }
  lines.push("");
  lines.push("## CSV indexes");
  lines.push("");
  lines.push("Maps renamed JPG/MP4 files back to original Hunter Douglas filenames:");
  lines.push("");
  for (const c of survey.csvs) {
    lines.push(`- \`${c.path}\``);
  }
  lines.push("");
  lines.push("## Usage for dealer blogs");
  lines.push("");
  lines.push("1. Match post topic to a Web Compressed photo and 0 to 3 relevant PDF guides.");
  lines.push("2. Download only those files (do not clone the full ~1.9 GB tree for routine work).");
  lines.push("3. Upload into the dealer WordPress Media Library.");
  lines.push("4. Link the Media Library URLs in the post (never raw GitHub blob URLs).");
  lines.push("");
  lines.push("## Matching catalog sizes (for automation)");
  lines.push("");
  lines.push(
    `- Photo catalog (CA Web Compressed + USA-only Web Compressed lines): ${survey.photoCatalog.length}`,
  );
  lines.push(`- Guide catalog: ${survey.guideCatalog.length}`);
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function pushReadme(content) {
  let existingSha = "";
  try {
    const meta = ghApi(`repos/${OWNER}/${REPO}/contents/README.md?ref=${BRANCH}`);
    existingSha = meta.sha || "";
  } catch {
    existingSha = "";
  }
  const body = {
    message: "docs: survey Hunter Douglas asset library into README",
    content: Buffer.from(content, "utf8").toString("base64"),
    branch: BRANCH,
  };
  if (existingSha) body.sha = existingSha;
  const res = execFileSync(
    "gh",
    ["api", "-X", "PUT", `repos/${OWNER}/${REPO}/contents/README.md`, "--input", "-"],
    {
      encoding: "utf8",
      input: JSON.stringify(body),
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  return JSON.parse(res);
}

function main() {
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  const treePayload = ghApi(`repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`);
  if (!Array.isArray(treePayload.tree)) {
    throw new Error("GitHub tree response missing tree array");
  }
  if (treePayload.truncated) {
    throw new Error("GitHub tree was truncated; cannot build complete survey");
  }
  const survey = buildSurvey(treePayload.tree);
  const readme = buildReadme(survey);
  const manifestPath = join(OUT_DIR, "hd-asset-manifest.json");
  const readmePath = join(OUT_DIR, "hd-repo-README.md");
  writeFileSync(manifestPath, `${JSON.stringify(survey, null, 2)}\n`, "utf8");
  writeFileSync(readmePath, readme, "utf8");
  console.log(`Wrote ${manifestPath}`);
  console.log(`Wrote ${readmePath}`);
  console.log(
    `Photos catalog=${survey.photoCatalog.length} guides=${survey.guideCatalog.length} blobs=${survey.totals.blobs}`,
  );
  if (PUSH) {
    const result = pushReadme(readme);
    console.log(`Pushed README.md commit ${result.commit?.sha || result.content?.sha || "ok"}`);
  } else {
    console.log("Dry survey only. Re-run with --push to update GitHub README.md.");
  }
}

main();
