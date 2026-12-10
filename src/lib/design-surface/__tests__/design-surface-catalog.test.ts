import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DESIGN_COLOR_KEYS,
  DESIGN_FONT_KEYS,
  DESIGN_FONT_STACKS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  DESIGN_TAB_KEYS,
  factoryAgencyBrandDesign,
  factoryUserDesign,
  isDesignColor,
} from "@/lib/design-surface/design-surface-catalog";
import {
  DEFAULT_WHITE_LABEL_THEME,
  EMBEDDED_PULSE_THEME,
} from "@/components/white-label-report/white-label-report-theme";
import { designToWhiteLabelTheme, visibleReportTabs } from "@/lib/design-surface/design-surface-theme";

const PLUGIN_DESIGN_DIR = join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/design-surface");
const CATALOG_PHP = join(PLUGIN_DESIGN_DIR, "class-design-surface-catalog.php");
const FACTORY_JSON = join(PLUGIN_DESIGN_DIR, "design-surface-factory.json");

function readPhpArray(source: string, constName: string): string[] {
  const match = source.match(new RegExp(`${constName} = array\\(([\\s\\S]*?)\\);`));
  if (!match || match[1] === undefined) throw new Error(`${constName} not found`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

/** Runs the real PHP catalog with the CLI. Returns the patch results keyed by case name. */
function runPhpPatchCases(cases: Record<string, unknown>): Record<string, { ok: boolean; error?: string; doc?: unknown }> {
  const script = [
    "define('ABSPATH', '/');",
    "require getenv('CATALOG_FILE');",
    "$cls = 'Neo_Pulse_App_Design_Surface_Catalog';",
    "$out = array();",
    "foreach ( json_decode( getenv('CASES'), true ) as $name => $patch ) {",
    "  $out[ $name ] = $cls::apply_patch( $cls::factory_user(), $patch );",
    "}",
    "echo json_encode( $out );",
  ].join("\n");
  const raw = execFileSync("php", ["-r", script], {
    env: { ...process.env, CATALOG_FILE: CATALOG_PHP, CASES: JSON.stringify(cases) },
    encoding: "utf8",
  });
  return JSON.parse(raw) as Record<string, { ok: boolean; error?: string; doc?: unknown }>;
}

describe("design surface catalog sync (TypeScript vs PHP vs factory JSON)", () => {
  const phpSource = readFileSync(CATALOG_PHP, "utf8");
  const factory = JSON.parse(readFileSync(FACTORY_JSON, "utf8")) as {
    user: unknown;
    agency: unknown;
  };

  it("PHP color keys match the TypeScript catalog in the same order", () => {
    expect(readPhpArray(phpSource, "COLOR_KEYS")).toEqual([...DESIGN_COLOR_KEYS]);
  });

  it("PHP tab keys match the TypeScript catalog", () => {
    expect(readPhpArray(phpSource, "TAB_KEYS")).toEqual([...DESIGN_TAB_KEYS]);
  });

  it("PHP font keys match the TypeScript catalog", () => {
    expect(readPhpArray(phpSource, "FONT_KEYS")).toEqual([...DESIGN_FONT_KEYS]);
  });

  it("PHP radius bounds match the TypeScript bounds", () => {
    expect(phpSource).toContain(`RADIUS_MIN = ${DESIGN_RADIUS_MIN};`);
    expect(phpSource).toContain(`RADIUS_MAX = ${DESIGN_RADIUS_MAX};`);
  });

  it("the TypeScript factory user design equals the factory JSON user entry", () => {
    expect(factoryUserDesign()).toEqual(factory.user);
  });

  it("the TypeScript factory agency design equals the factory JSON agency entry", () => {
    expect(factoryAgencyBrandDesign()).toEqual(factory.agency);
  });

  it("the factory user design renders the same colours as the embedded Pulse theme", () => {
    const themed = designToWhiteLabelTheme(factoryUserDesign(), EMBEDDED_PULSE_THEME);
    expect(themed.colors).toEqual(EMBEDDED_PULSE_THEME.colors);
    expect(themed.radius).toBe(EMBEDDED_PULSE_THEME.radius);
  });

  it("the factory agency design renders the same colours as the default white-label theme", () => {
    const themed = designToWhiteLabelTheme(factoryAgencyBrandDesign(), DEFAULT_WHITE_LABEL_THEME);
    expect(themed.colors).toEqual(DEFAULT_WHITE_LABEL_THEME.colors);
    expect(themed.radius).toBe(DEFAULT_WHITE_LABEL_THEME.radius);
  });

  it("PHP has the design surface public routes and the MCP endpoint", () => {
    const dispatcher = readFileSync(
      join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/router/class-api-dispatcher.php"),
      "utf8",
    );
    expect(dispatcher).toContain("array( 'GET', 'design-surface/share' )");
    expect(dispatcher).toContain("array( 'POST', 'design-surface/mcp' )");
  });

  it("the MCP exposes the planned tool names", () => {
    const mcp = readFileSync(join(PLUGIN_DESIGN_DIR, "class-design-surface-mcp.php"), "utf8");
    const tools = [...mcp.matchAll(/self::tool\(\s*'([a-z_]+)'/g)].map((m) => m[1]);
    expect(tools).toEqual([
      "list_design_controls",
      "validate_design_patch",
      "get_design_diff",
      "list_design_presets",
      "apply_design_preset",
      "clone_design",
      "list_design_history",
      "restore_design_revision",
      "get_my_design",
      "patch_my_design",
      "reset_my_design",
      "list_my_tokens",
      "list_design_users",
      "get_user_design",
      "list_brand_designs",
      "get_brand_design",
      "create_brand_design",
      "patch_brand_design",
      "rename_brand_design",
      "delete_brand_design",
      "reset_brand_design",
      "list_brand_assignments",
      "assign_brand_design",
      "unassign_brand_design",
      "bulk_assign_brand_design",
    ]);
  });
});

describe("design to theme mapping", () => {
  it("maps positive/negative to status colours, radius to px, and the chosen font, keeping the brand from the base", () => {
    const design = factoryAgencyBrandDesign();
    design.color.positive = "#00ff00";
    design.shape.radius = 12;
    design.type.fontFamily = "poppins";
    const themed = designToWhiteLabelTheme(design, DEFAULT_WHITE_LABEL_THEME);
    expect(themed.colors.statusPositive).toBe("#00ff00");
    expect(themed.radius).toBe("12px");
    expect(themed.brand).toEqual(DEFAULT_WHITE_LABEL_THEME.brand);
    expect(themed.fontFamily).toBe(DESIGN_FONT_STACKS.poppins);
  });

  it("hides tabs the design turns off and keeps tabs that are not design controls", () => {
    const design = factoryUserDesign();
    design.visibility.ppc = false;
    const shown = visibleReportTabs(["ai", "seo", "ppc", "all"] as const, design);
    expect(shown).toEqual(["ai", "seo", "all"]);
  });

  it("keeps a tab visible when its key is missing from the saved visibility", () => {
    const design = factoryUserDesign();
    delete (design.visibility as Partial<typeof design.visibility>).spend;
    expect(visibleReportTabs(["spend"] as const, design)).toEqual(["spend"]);
  });
});

describe("isDesignColor", () => {
  it("accepts hex and rgb/rgba colours", () => {
    expect(isDesignColor("#fff")).toBe(true);
    expect(isDesignColor("#AABBCC")).toBe(true);
    expect(isDesignColor("rgb(0, 0, 0)")).toBe(true);
    expect(isDesignColor("rgba(10,20,30,0.5)")).toBe(true);
  });

  it("rejects names, bad hex, and script-like values", () => {
    expect(isDesignColor("red")).toBe(false);
    expect(isDesignColor("#ggg")).toBe(false);
    expect(isDesignColor("#12345")).toBe(false);
    expect(isDesignColor("javascript:alert(1)")).toBe(false);
    expect(isDesignColor("")).toBe(false);
  });
});

describe("PHP patch rules (run through the real PHP catalog)", () => {
  const validColor = "#112233";

  it("applies a valid patch on top of the factory document", () => {
    const out = runPhpPatchCases({
      valid: { color: { accentPrimary: validColor }, shape: { radius: 8 }, visibility: { ppc: false } },
    });
    expect(out.valid?.ok).toBe(true);
    const doc = out.valid?.doc as { color: Record<string, string>; shape: { radius: number }; visibility: Record<string, boolean> };
    expect(doc.color.accentPrimary).toBe(validColor);
    expect(doc.shape.radius).toBe(8);
    expect(doc.visibility.ppc).toBe(false);
    expect(doc.visibility.ai).toBe(true);
  });

  it("rejects an empty patch, unknown groups and keys, bad colours, bad radius, and non-boolean visibility", () => {
    const out = runPhpPatchCases({
      empty: {},
      unknownGroup: { font: { family: "x" } },
      badFont: { type: { fontFamily: "comic sans" } },
      unknownColor: { color: { nope: validColor } },
      badColor: { color: { cardBg: "red" } },
      radiusTooBig: { shape: { radius: 30 } },
      radiusFloat: { shape: { radius: 2.5 } },
      visibilityString: { visibility: { ai: "no" } },
    });
    for (const name of Object.keys(out)) {
      expect(out[name]?.ok, name).toBe(false);
    }
  });

  it("accepts a Poppins font patch and stores it on the document", () => {
    const out = runPhpPatchCases({ poppins: { type: { fontFamily: "poppins" } } });
    expect(out.poppins?.ok).toBe(true);
    const doc = out.poppins?.doc as { type: { fontFamily: string } };
    expect(doc.type.fontFamily).toBe("poppins");
  });

  it("rejects a patch that would hide every report tab", () => {
    const hideAll = Object.fromEntries(DESIGN_TAB_KEYS.map((k) => [k, false]));
    const out = runPhpPatchCases({ hideAll: { visibility: hideAll } });
    expect(out.hideAll?.ok).toBe(false);
    expect(out.hideAll?.error).toContain("At least one report tab");
  });

  it("agrees with the TypeScript colour rule on the same sample values", () => {
    const samples = ["#fff", "#AABBCC", "rgb(0, 0, 0)", "rgba(10,20,30,0.5)", "red", "#ggg", "#12345", "javascript:alert(1)"];
    const cases: Record<string, unknown> = {};
    samples.forEach((value, i) => {
      cases[`s${i}`] = { color: { cardBg: value } };
    });
    const out = runPhpPatchCases(cases);
    samples.forEach((value, i) => {
      expect(out[`s${i}`]?.ok, value).toBe(isDesignColor(value));
    });
  });
});
