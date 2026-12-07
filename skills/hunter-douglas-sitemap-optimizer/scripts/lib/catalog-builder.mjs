/** Pure helpers that turn the neodigitalca/hunter-douglas tree into region catalogs. */

export const HD_REPO = "neodigitalca/hunter-douglas";

const PHOTO_ROOTS = {
  CA: "Hunter Douglas Photography/Hunter Douglas Photography - Canada/Web Compressed/",
  US: "Hunter Douglas Photography/Hunter Douglas Photography - USA/Web Compressed/",
};

const GUIDE_ROOTS = {
  CA: "HD Product Guides/Canada/",
  US: "HD Product Guides/USA/",
};

const VIDEO_ROOTS = {
  CA: "Hunter Douglas Photography/Hunter Douglas Photography - Canada/",
  US: "Hunter Douglas Photography/Hunter Douglas Photography - USA/",
};
const SHARED_VIDEO_ROOT = "Hunter Douglas Photography/Videos/";

const PHOTO_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const SPEC_GUIDE_MARKER = "_Product_Specifications_Guide";
const TEXT_LIMIT = 120000;

function lowerExt(path) {
  const dot = path.lastIndexOf(".");
  return dot === -1 ? "" : path.slice(dot).toLowerCase();
}

/** Web Compressed photos (CA001) and region plus shared videos (CAV01), grouped by region. */
export function buildPhotoIndex(paths, { ref }) {
  const photos = [];
  for (const region of ["CA", "US"]) {
    const root = PHOTO_ROOTS[region];
    const regionPaths = paths
      .filter((p) => p.startsWith(root) && PHOTO_EXTENSIONS.includes(lowerExt(p)))
      .sort();
    regionPaths.forEach((path, index) => {
      const segments = path.slice(root.length).split("/");
      const file = segments[segments.length - 1];
      photos.push({
        id: `${region}${String(index + 1).padStart(3, "0")}`,
        region,
        path,
        category: segments[0] ?? "",
        subcategory: segments.length > 3 ? segments[1] : "",
        product: segments.length > 2 ? segments[segments.length - 2] : "",
        label: file.slice(0, file.length - lowerExt(file).length).trim(),
      });
    });
  }
  const videos = [];
  for (const region of ["CA", "US"]) {
    paths
      .filter((p) => lowerExt(p) === ".mp4" && (p.startsWith(VIDEO_ROOTS[region]) || p.startsWith(SHARED_VIDEO_ROOT)))
      .sort()
      .forEach((path, index) => {
        const segments = path.split("/");
        const file = segments[segments.length - 1];
        videos.push({
          id: `${region}V${String(index + 1).padStart(2, "0")}`,
          region,
          path,
          product: path.startsWith(SHARED_VIDEO_ROOT) ? "" : segments[segments.length - 2],
          label: file.slice(0, file.length - 4).trim(),
        });
      });
  }
  return { repo: HD_REPO, ref, photoCount: photos.length, photos, videoCount: videos.length, videos };
}

/** Product Specifications Guides per region (price, bracket, drapery, and tax guides are excluded). */
export function listSpecGuides(paths) {
  const guides = [];
  for (const region of ["CA", "US"]) {
    const root = GUIDE_ROOTS[region];
    for (const path of paths) {
      if (!path.startsWith(root) || lowerExt(path) !== ".pdf") continue;
      const file = path.slice(root.length);
      const markerAt = file.indexOf(SPEC_GUIDE_MARKER);
      if (file.includes("/") || markerAt === -1) continue;
      const product = file.slice(0, markerAt).replace(/_-$/, "").replace(/_/g, " ").trim();
      guides.push({ id: "", region, path, file, product });
    }
  }
  guides.sort((a, b) => a.path.localeCompare(b.path));
  const counters = { CA: 0, US: 0 };
  for (const guide of guides) {
    counters[guide.region] += 1;
    guide.id = `${guide.region}-G${String(counters[guide.region]).padStart(2, "0")}`;
  }
  return guides;
}

export const GUIDE_FACTS_SCHEMA = {
  productName: "official Hunter Douglas name with its mark, e.g. Duette® Honeycomb Shades",
  websiteName: "consumer website name, e.g. Cellular Shades",
  operatingSystems: ["operating systems offered in this region, exact trademark spelling"],
  lightControl: ["opacities or light control options"],
  features: ["notable features with exact trademark spelling"],
  sizeLimits: ["short size or width/height limits as printed"],
  notAvailable: ["options this guide says are not offered in this region"],
  notes: ["other region-specific facts a dealer page could state"],
};

export function guideExtractionMessages(guide, text) {
  const regionName = guide.region === "CA" ? "Canada" : "United States";
  const system = `You extract product facts from an official Hunter Douglas ${regionName} Product Specifications Guide.
Return JSON only with exactly these keys:
${JSON.stringify(GUIDE_FACTS_SCHEMA, null, 2)}

Rules:
- Use only facts printed in the guide text. Never invent options, sizes, or features.
- Keep Hunter Douglas trademark marks (®, ™) exactly as printed.
- Each array has at most 12 short items. Use an empty array when the guide does not cover it.
- No prices, price grids, or dealer cost data.
- No em dashes.`;
  const user = `Guide file: ${guide.file}\nRegion: ${regionName}\n\nGuide text:\n${String(text).slice(0, TEXT_LIMIT)}\n\nReturn only the JSON object.`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

const FACT_ARRAY_KEYS = ["operatingSystems", "lightControl", "features", "sizeLimits", "notAvailable", "notes"];

export function validateGuideFacts(raw, guide) {
  if (!raw || typeof raw !== "object") throw new Error(`${guide.file}: facts must be an object`);
  const productName = String(raw.productName ?? "").trim();
  if (!productName) throw new Error(`${guide.file}: productName is empty`);
  const facts = { productName, websiteName: String(raw.websiteName ?? "").trim() };
  for (const key of FACT_ARRAY_KEYS) {
    if (!Array.isArray(raw[key])) throw new Error(`${guide.file}: ${key} must be an array`);
    facts[key] = raw[key].map((item) => String(item).trim()).filter(Boolean).slice(0, 12);
  }
  return facts;
}
