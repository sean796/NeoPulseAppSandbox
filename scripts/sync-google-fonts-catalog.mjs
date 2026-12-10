/**
 * Regenerates the Google Fonts catalog used by the design surface.
 * Writes wordpress-plugins/neo-pulse-app/includes/design-surface/google-fonts-catalog.json,
 * which both the PHP server (validation, MCP list_google_fonts) and the Vite app read.
 *
 * Usage: node scripts/sync-google-fonts-catalog.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = "https://fonts.google.com/metadata/fonts";
const OUT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "wordpress-plugins",
  "neo-pulse-app",
  "includes",
  "design-surface",
  "google-fonts-catalog.json",
);
/** Weights the design surface can use. Only those a family actually ships are requested from Google. */
const WEIGHTS = [400, 500, 600, 700, 800];

/** System font that is not on Google Fonts. Kept so the first design release's Segoe look still resolves. */
const SYSTEM_FONTS = [{ family: "Segoe UI", category: "System", spec: null }];

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`Google Fonts metadata request failed (${res.status})`);
const data = await res.json();
if (!Array.isArray(data.familyMetadataList)) throw new Error("Google Fonts metadata has no familyMetadataList");

const families = [...data.familyMetadataList].sort(
  (a, b) => (a.popularity ?? Number.MAX_SAFE_INTEGER) - (b.popularity ?? Number.MAX_SAFE_INTEGER),
);

const fonts = families.map((f) => {
  const numericWeights = Object.keys(f.fonts ?? {})
    .filter((k) => /^\d+$/.test(k))
    .map(Number);
  const chosen = WEIGHTS.filter((w) => numericWeights.includes(w));
  const name = f.family.replace(/ /g, "+");
  const spec = chosen.length > 0 ? `${name}:wght@${chosen.join(";")}` : name;
  return { family: f.family, category: f.category, spec };
});

const catalog = {
  source: SOURCE,
  count: fonts.length + SYSTEM_FONTS.length,
  fonts: [...SYSTEM_FONTS, ...fonts],
};

writeFileSync(OUT, `${JSON.stringify(catalog)}\n`, "utf8");
console.log(`Wrote ${catalog.count} font families to ${OUT}`);
