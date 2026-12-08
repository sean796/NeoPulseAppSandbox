import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCount } from "../lib/build-count.mjs";
import { buildPhotoIndex, listSpecGuides, validateGuideFacts } from "../lib/catalog-builder.mjs";
import { applyPlanEdits, validatePlan } from "../lib/validate-plan.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const scripts = "skills/hunter-douglas-sitemap-optimizer/scripts";

function runNode(script: string, args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8" });
  return {
    status: result.status ?? 1,
    output: String(result.stdout ?? "") + String(result.stderr ?? ""),
  };
}

const html = "<h2>Cellular shades for Calgary homes</h2><p>Our duette shades come with PowerView Motorization.</p>";
const ctx = {
  region: "CA" as const,
  photoIds: new Set(["CA001", "US001"]),
  videoIds: new Set(["CAV01", "USV01"]),
};

describe("hunter-douglas-sitemap-optimizer scripts", () => {
  for (const name of ["count", "validate-plan", "execute", "sync-catalog"]) {
    it(`${name} --help prints usage`, () => {
      const result = runNode(`${scripts}/${name}.mjs`, ["--help"]);
      expect(result.status).toBe(0);
      expect(result.output).toContain("Usage:");
      expect(result.output).toContain("Exit codes:");
    });
  }

  it("count without --inventory exits 2", () => {
    expect(runNode(`${scripts}/count.mjs`, []).status).toBe(2);
  });

  it("validate-plan without --region exits 2", () => {
    expect(runNode(`${scripts}/validate-plan.mjs`, ["--plan", "x.json"]).status).toBe(2);
  });

  it("execute requires --dry-run or --confirm", () => {
    const result = runNode(`${scripts}/execute.mjs`, ["--plan", "p.json", "--html", "h.html", "--region", "US"]);
    expect(result.status).toBe(2);
  });
});

describe("buildCount", () => {
  it("splits blog and service-area pages", () => {
    const count = buildCount({
      siteId: "s1",
      region: "US",
      pages: [{ postType: "post" }, { postType: "service-area" }, { postType: "post" }],
    });
    expect(count).toMatchObject({ pageCount: 3, blogCount: 2, serviceAreaCount: 1, goalMet: false });
  });

  it("rejects a missing region", () => {
    expect(() => buildCount({ pages: [] })).toThrow(/region/);
  });
});

describe("validatePlan", () => {
  const good = {
    edits: [
      { find: "duette shades", replace: "Duette® Honeycomb Shades", ruleId: "TM2", reason: "brand name" },
      { find: "PowerView Motorization", replace: "PowerView® Automation", ruleId: "TM3", reason: "feature name" },
    ],
    photoPlacements: [
      {
        photoId: "CA001",
        placement: "after_h2",
        targetHeading: "Cellular shades for Calgary homes",
        altText: "Duette® Honeycomb Shades in a living room",
        caption: "",
      },
    ],
    videoPlacements: [{ videoId: "CAV01", targetHeading: "Cellular shades for Calgary homes", caption: "" }],
    summary: "Fixed trademarks.",
  };

  it("accepts a valid plan and applies edits", () => {
    expect(validatePlan(good, ctx)).toEqual({ ok: true, errors: [] });
    expect(applyPlanEdits(html, good.edits)).toContain("Duette® Honeycomb Shades come with PowerView® Automation");
  });

  it("leaves the HTML alone for a find that is not present", () => {
    expect(applyPlanEdits(html, [{ ...good.edits[0], find: "Silhouette" }])).toBe(html);
  });

  it("rejects a photo from the other region", () => {
    const plan = { ...good, photoPlacements: [{ ...good.photoPlacements[0], photoId: "US001" }] };
    expect(validatePlan(plan, ctx).errors.join(" ")).toContain("not a CA photo");
  });

  it("rejects a video from the other region", () => {
    const plan = { ...good, videoPlacements: [{ ...good.videoPlacements[0], videoId: "USV01" }] };
    expect(validatePlan(plan, ctx).errors.join(" ")).toContain("not a CA video");
  });

  it("rejects any pdfLinks entry", () => {
    const plan = {
      ...good,
      pdfLinks: [{ guideId: "CA-G01", targetHeading: "Cellular shades for Calgary homes", linkText: "Duette® specifications (PDF)" }],
    };
    expect(validatePlan(plan, ctx).ok).toBe(false);
    expect(validatePlan(plan, ctx).errors.join(" ")).toContain("pdfLinks are forbidden");
  });

  it("rejects edits that introduce a PDF link or Product Specifications Guide reference", () => {
    const pdfEdit = {
      ...good,
      edits: [
        {
          find: "duette shades",
          replace: '<a href="/wp-content/uploads/Duette.pdf">Duette® Honeycomb Shades</a>',
          ruleId: "SP1",
          reason: "pdf",
        },
      ],
    };
    expect(validatePlan(pdfEdit, ctx).ok).toBe(false);
    expect(validatePlan(pdfEdit, ctx).errors.join(" ")).toContain("must not link or reference Hunter Douglas PDFs");

    const guideEdit = {
      ...good,
      edits: [
        {
          find: "duette shades",
          replace: "Duette® Honeycomb Shades (see the Product Specifications Guide)",
          ruleId: "SP2",
          reason: "guide",
        },
      ],
    };
    expect(validatePlan(guideEdit, ctx).ok).toBe(false);
  });

});

describe("catalog builder", () => {
  const paths = [
    "Hunter Douglas Photography/Hunter Douglas Photography - Canada/Web Compressed/Shades/Cellular/Duette Honeycomb Shades/Duette - Living Room.jpg",
    "Hunter Douglas Photography/Hunter Douglas Photography - Canada/Web Compressed/Shades/Cellular/Duette Honeycomb Shades/Duette - Clip.mp4",
    "Hunter Douglas Photography/Hunter Douglas Photography - USA/Web Compressed/Blinds/Horizontal/Metal Blinds/Metal - Kitchen.png",
    "Hunter Douglas Photography/Hunter Douglas Photography - USA/Full Resolution/Blinds/Metal - Kitchen.png",
    "HD Product Guides/Canada/Duette_Honeycomb_Shades_-_Product_Specifications_Guide_CA_-_NOV_2026.pdf",
    "HD Product Guides/Canada/Hunter_Douglas_-_Price_Guide_CA_-_OCT_2026.pdf",
    "HD Product Guides/USA/Metal_Blinds_-_Product_Specifications_Guide_US_-_OCT_2026.pdf",
  ];

  it("indexes Web Compressed images only, per region", () => {
    const index = buildPhotoIndex(paths, { ref: "abc" });
    expect(index.photos.map((p) => p.id)).toEqual(["CA001", "US001"]);
    expect(index.photos[0]).toMatchObject({ product: "Duette Honeycomb Shades", label: "Duette - Living Room" });
  });

  it("indexes region videos plus shared videos for both regions", () => {
    const index = buildPhotoIndex([...paths, "Hunter Douglas Photography/Videos/Aura Shades.mp4"], { ref: "abc" });
    expect(index.videos.map((v) => [v.id, v.label])).toEqual([
      ["CAV01", "Duette - Clip"],
      ["CAV02", "Aura Shades"],
      ["USV01", "Aura Shades"],
    ]);
  });

  it("lists spec guides and skips price guides", () => {
    const guides = listSpecGuides(paths);
    expect(guides.map((g) => [g.id, g.product])).toEqual([
      ["CA-G01", "Duette Honeycomb Shades"],
      ["US-G01", "Metal Blinds"],
    ]);
  });

  it("rejects facts without arrays", () => {
    expect(() => validateGuideFacts({ productName: "Duette®" }, { file: "x.pdf" })).toThrow(/array/);
  });
});
