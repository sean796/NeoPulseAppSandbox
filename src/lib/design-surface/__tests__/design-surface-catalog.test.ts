import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DESIGN_COLOR_KEYS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  DESIGN_TAB_KEYS,
  factoryAgencyBrandDesign,
  factoryUserDesign,
  isDesignColor,
} from "@/lib/design-surface/design-surface-catalog";
import { DESIGN_SURFACE_IDS, DESIGN_WIDGET_IDS } from "@/lib/design-surface/design-surface-widgets";
import {
  DEFAULT_WHITE_LABEL_THEME,
  EMBEDDED_PULSE_THEME,
} from "@/components/white-label-report/white-label-report-theme";
import {
  designGoogleFontHref,
  designToWhiteLabelTheme,
  visibleReportTabs,
} from "@/lib/design-surface/design-surface-theme";
import { DESIGN_FONTS, designFontStack, searchDesignFonts } from "@/lib/design-surface/design-surface-fonts";

const PLUGIN_DESIGN_DIR = join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/design-surface");
const CATALOG_PHP = join(PLUGIN_DESIGN_DIR, "class-design-surface-catalog.php");
const FONTS_PHP = join(PLUGIN_DESIGN_DIR, "class-design-surface-fonts.php");
const FACTORY_JSON = join(PLUGIN_DESIGN_DIR, "design-surface-factory.json");

function readPhpArray(source: string, constName: string): string[] {
  const match = source.match(new RegExp(`${constName} = array\\(([\\s\\S]*?)\\);`));
  if (!match || match[1] === undefined) throw new Error(`${constName} not found`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string);
}

/** Evaluates one PHP expression against the real catalog and font classes. Returns the JSON-decoded result. */
function runPhpExpression(expression: string): unknown {
  const script = [
    "define('ABSPATH', '/');",
    "require getenv('FONTS_FILE');",
    "require getenv('CATALOG_FILE');",
    `echo json_encode( ${expression} );`,
  ].join("\n");
  const raw = execFileSync("php", ["-r", script], {
    env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP },
    encoding: "utf8",
  });
  return JSON.parse(raw);
}

/** Runs the real PHP catalog with the CLI. Returns the patch results keyed by case name. */
function runPhpPatchCases(cases: Record<string, unknown>): Record<string, { ok: boolean; error?: string; doc?: unknown }> {
  const script = [
    "define('ABSPATH', '/');",
    "require getenv('FONTS_FILE');",
    "require getenv('CATALOG_FILE');",
    "$cls = 'Neo_Pulse_App_Design_Surface_Catalog';",
    "$out = array();",
    "foreach ( json_decode( getenv('CASES'), true ) as $name => $patch ) {",
    "  $out[ $name ] = $cls::apply_patch( $cls::factory_user(), $patch );",
    "}",
    "echo json_encode( $out );",
  ].join("\n");
  const raw = execFileSync("php", ["-r", script], {
    env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP, CASES: JSON.stringify(cases) },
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

  it("PHP and TypeScript read the same Google Fonts catalog", () => {
    const out = runPhpExpression(`count( Neo_Pulse_App_Design_Surface_Fonts::all() )`);
    expect(out).toBe(DESIGN_FONTS.length);
    expect(readFileSync(FONTS_PHP, "utf8")).toContain("google-fonts-catalog.json");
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
      "list_google_fonts",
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
      "issue_design_token",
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
      "get_agent_design_guide",
      "get_layout_map",
      "list_widget_surfaces",
      "list_widget_catalog",
      "get_surface_layout",
      "set_surface_layout",
      "batch_widget_ops",
      "move_widget",
      "update_widget",
      "add_widget",
      "remove_widget",
      "manage_surface_section",
      "reset_surface_layout",
      "clone_surface_layout",
      "list_layout_presets",
      "apply_layout_preset",
      "list_custom_widgets",
      "create_custom_widget",
      "update_custom_widget",
      "delete_custom_widget",
      "combine_widgets",
      "split_widget",
    ]);
  });

  it("PHP widget validator validates factory layouts and rejects >12-column row overflows with hints", () => {
    const widgetsPhp = join(PLUGIN_DESIGN_DIR, "class-design-surface-widgets.php");
    const script = [
      "define('ABSPATH', '/');",
      "require getenv('FONTS_FILE');",
      "require getenv('CATALOG_FILE');",
      "require_once getenv('WIDGETS_FILE');",
      "$factory = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'reporting.seo' );",
      "$valid = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'reporting.seo', $factory );",
      "$overflow = $factory;",
      "$overflow['sections'][0]['rows'][0]['columns'][] = array( 'id' => 'extra_1', 'widgetId' => 'core.note', 'colSpan' => 12 );",
      "$bad = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'reporting.seo', $overflow );",
      "echo json_encode( array( 'valid' => $valid['ok'], 'badOk' => $bad['ok'], 'hasHint' => isset( $bad['hint']['maxSpanRemaining'] ) ) );",
    ].join("\n");
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP, WIDGETS_FILE: widgetsPhp },
        encoding: "utf8",
      }),
    ) as { valid: boolean; badOk: boolean; hasHint: boolean };
    expect(out.valid).toBe(true);
    expect(out.badOk).toBe(false);
    expect(out.hasHint).toBe(true);
  });

  it("TS and PHP widget catalogs share the exact same surfaces and widget IDs and reject invalid app.shell nav settings", () => {
    const widgetsPhp = join(PLUGIN_DESIGN_DIR, "class-design-surface-widgets.php");
    const script = [
      "define('ABSPATH', '/');",
      "require getenv('FONTS_FILE');",
      "require getenv('CATALOG_FILE');",
      "require_once getenv('WIDGETS_FILE');",
      "$surfaces = Neo_Pulse_App_Design_Surface_Widgets::surface_ids();",
      "$widgets = array_keys( Neo_Pulse_App_Design_Surface_Widgets::catalog()['widgets'] );",
      "$badTab = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'app.shell', array( 'sections' => array(), 'shell' => array( 'navOrder' => array( 'not-a-real-tab' ) ) ) );",
      "$allTabs = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'app.shell' )['shell']['navOrder'];",
      "$hideAll = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'app.shell', array( 'sections' => array(), 'shell' => array( 'hiddenTabs' => $allTabs ) ) );",
      "echo json_encode( array( 'surfaces' => $surfaces, 'widgets' => $widgets, 'badTabOk' => $badTab['ok'], 'hideAllOk' => $hideAll['ok'] ) );",
    ].join("\n");
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP, WIDGETS_FILE: widgetsPhp },
        encoding: "utf8",
      }),
    ) as { surfaces: string[]; widgets: string[]; badTabOk: boolean; hideAllOk: boolean };
    expect(out.surfaces).toEqual([...DESIGN_SURFACE_IDS]);
    expect(out.widgets).toEqual([...DESIGN_WIDGET_IDS]);
    expect(out.badTabOk).toBe(false);
    expect(out.hideAllOk).toBe(false);
    expect(DESIGN_SURFACE_IDS).toContain("sites.overview");
    expect(DESIGN_SURFACE_IDS).toContain("api.docs");
    expect(DESIGN_SURFACE_IDS).toHaveLength(20);
    expect(factoryUserDesign().customWidgets).toEqual({});
    expect(DESIGN_WIDGET_IDS).toEqual(expect.arrayContaining([
      "sites.client_header",
      "sites.client_metrics",
      "sites.client_kpis",
      "sites.client_highlights",
      "sites.client_priority",
      "sites.overview_news",
      "sites.overview_clients",
      "sites.overview_highlights",
      "sites.overview_actions",
      "sites.overview_changelog",
      "chat.workspace",
      "studio.blog.workspace",
      "hosting.details_pane",
      "tasks.workspace.main",
      "studio.optimizer.main",
      "settings.dashboard.main",
      "api.docs.workspace",
    ]));
  });

  it("accepts factory profile and overview layouts and rejects size tokens outside the new bounds", () => {
    const widgetsPhp = join(PLUGIN_DESIGN_DIR, "class-design-surface-widgets.php");
    const script = [
      "define('ABSPATH', '/');",
      "require getenv('FONTS_FILE');",
      "require getenv('CATALOG_FILE');",
      "require_once getenv('WIDGETS_FILE');",
      "$profile = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'sites.property' );",
      "$overview = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( 'sites.overview' );",
      "$limits = Neo_Pulse_App_Design_Surface_Widgets::catalog()['limits'];",
      "$okProfile = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'sites.property', $profile );",
      "$okOverview = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( 'sites.overview', $overview );",
      "$badRow = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'rowHeight' => 20 ), $limits );",
      "$badRows = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'visibleRows' => 9 ), $limits );",
      "$badTile = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'tileHeight' => 70 ), $limits );",
      "$badFill = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'fill' => 'yes' ), $limits );",
      "$badTabPad = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'tabPaddingX' => 99 ), $limits );",
      "$badTabFill = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'tabInactiveFill' => 'grey' ), $limits );",
      "$badTabLayout = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'tabLayout' => 'grid' ), $limits );",
      "$badHero = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'heroStyle' => 'banner' ), $limits );",
      "$badList = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'listStyle' => 'table' ), $limits );",
      "$good = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( array( 'rowHeight' => 44, 'visibleRows' => 5, 'tileHeight' => 112, 'fill' => true, 'tabPaddingX' => 24, 'tabInactiveFill' => 'card', 'tabLayout' => 'cards', 'heroStyle' => 'spotlight', 'listStyle' => 'rows' ), $limits );",
      "echo json_encode( array(",
      "  'profile' => $okProfile['ok'],",
      "  'overview' => $okOverview['ok'],",
      "  'badRow' => $badRow['ok'],",
      "  'badRows' => $badRows['ok'],",
      "  'badTile' => $badTile['ok'],",
      "  'badFill' => $badFill['ok'],",
      "  'badTabPad' => $badTabPad['ok'],",
      "  'badTabFill' => $badTabFill['ok'],",
      "  'badTabLayout' => $badTabLayout['ok'],",
      "  'badHero' => $badHero['ok'],",
      "  'badList' => $badList['ok'],",
      "  'good' => $good['ok'],",
      "  'rowHeight' => $profile['sections'][0]['rows'][3]['columns'][0]['style']['rowHeight'],",
      "  'visibleRows' => $profile['sections'][0]['rows'][3]['columns'][0]['style']['visibleRows'],",
      "  'metricTile' => $profile['sections'][0]['rows'][1]['columns'][0]['style']['tileHeight'],",
      "  'kpiTile' => $profile['sections'][0]['rows'][2]['columns'][0]['style']['tileHeight'],",
      ") );",
    ].join("\n");
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP, WIDGETS_FILE: widgetsPhp },
        encoding: "utf8",
      }),
    ) as Record<string, boolean | number>;
    expect(out.profile).toBe(true);
    expect(out.overview).toBe(true);
    expect(out.badRow).toBe(false);
    expect(out.badRows).toBe(false);
    expect(out.badTile).toBe(false);
    expect(out.badFill).toBe(false);
    expect(out.badTabPad).toBe(false);
    expect(out.badTabFill).toBe(false);
    expect(out.badTabLayout).toBe(false);
    expect(out.badHero).toBe(false);
    expect(out.badList).toBe(false);
    expect(out.good).toBe(true);
    expect(out.rowHeight).toBe(44);
    expect(out.visibleRows).toBe(5);
    expect(out.metricTile).toBe(112);
    expect(out.kpiTile).toBe(116);
  });

  it("all 10 layout presets in design-surface-layout-presets.json pass PHP widget tree validation", () => {
    const widgetsPhp = join(PLUGIN_DESIGN_DIR, "class-design-surface-widgets.php");
    const presetsPhp = join(PLUGIN_DESIGN_DIR, "class-design-surface-layout-presets.php");
    const script = [
      "define('ABSPATH', '/');",
      "require getenv('FONTS_FILE');",
      "require getenv('CATALOG_FILE');",
      "require_once getenv('WIDGETS_FILE');",
      "require getenv('PRESETS_FILE');",
      "$all = Neo_Pulse_App_Design_Surface_Layout_Presets::all();",
      "$errors = array();",
      "foreach ( $all as $p ) {",
      "  foreach ( $p['surfaces'] ?? array() as $sid => $layout ) {",
      "    $res = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( (string) $sid, $layout );",
      "    if ( ! $res['ok'] ) { $errors[] = $p['id'] . ':' . $sid . ':' . $res['error']; }",
      "  }",
      "}",
      "echo json_encode( array( 'count' => count( $all ), 'errors' => $errors ) );",
    ].join("\n");
    const out = JSON.parse(
      execFileSync("php", ["-r", script], {
        env: { ...process.env, FONTS_FILE: FONTS_PHP, CATALOG_FILE: CATALOG_PHP, WIDGETS_FILE: widgetsPhp, PRESETS_FILE: presetsPhp },
        encoding: "utf8",
      }),
    ) as { count: number; errors: string[] };
    expect(out.count).toBe(10);
    expect(out.errors).toEqual([]);
  });
});

describe("design to theme mapping", () => {
  it("maps positive/negative to status colours, radius to px, and the chosen font, keeping the brand from the base", () => {
    const design = factoryAgencyBrandDesign();
    design.color.positive = "#00ff00";
    design.shape.radius = 12;
    design.type.fontFamily = "Poppins";
    const themed = designToWhiteLabelTheme(design, DEFAULT_WHITE_LABEL_THEME);
    expect(themed.colors.statusPositive).toBe("#00ff00");
    expect(themed.radius).toBe("12px");
    expect(themed.brand).toEqual(DEFAULT_WHITE_LABEL_THEME.brand);
    expect(themed.fontFamily).toBe('"Poppins", sans-serif');
  });

  it("uses a serif stack for serif families and builds a Google href only for loadable families", () => {
    const design = factoryUserDesign();
    design.type.fontFamily = "Playfair Display";
    design.type.headingFontFamily = "Segoe UI";
    expect(designFontStack("Playfair Display")).toBe('"Playfair Display", serif');
    expect(designGoogleFontHref(design)).toMatch(/^https:\/\/fonts\.googleapis\.com\/css2\?family=Playfair\+Display:wght@/);
    expect(designGoogleFontHref(design)).not.toContain("Segoe");
    design.type.fontFamily = "Segoe UI";
    expect(designGoogleFontHref(design)).toBeNull();
  });

  it("searches the full family list by name, case-insensitively, and reports the total", () => {
    const hits = searchDesignFonts("POPPINS", 5);
    expect(hits.fonts.map((f) => f.family)).toContain("Poppins");
    expect(hits.total).toBeGreaterThanOrEqual(hits.fonts.length);
    expect(searchDesignFonts("", 3).fonts).toHaveLength(3);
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

  it("accepts any Google Font family name and stores it on the document", () => {
    const out = runPhpPatchCases({
      inter: { type: { fontFamily: "Inter" } },
      serif: { type: { fontFamily: "Playfair Display", headingFontFamily: "Playfair Display" } },
    });
    expect(out.inter?.ok).toBe(true);
    expect((out.inter?.doc as { type: { fontFamily: string } }).type.fontFamily).toBe("Inter");
    expect(out.serif?.ok).toBe(true);
  });

  it("rejects a font name that is not in the Google Fonts list and the old lowercase keys", () => {
    const out = runPhpPatchCases({
      unknownFamily: { type: { fontFamily: "Comic Sans MS" } },
      oldKey: { type: { fontFamily: "poppins" } },
      badHeading: { type: { headingFontFamily: "Comic Sans MS" } },
    });
    expect(out.unknownFamily?.ok).toBe(false);
    expect(out.oldKey?.ok).toBe(false);
    expect(out.badHeading?.ok).toBe(false);
  });

  it("converts saved first-release font keys to family names when a stored document is read", () => {
    const type = runPhpExpression(
      `Neo_Pulse_App_Design_Surface_Catalog::complete_stored_document( array( 'type' => array( 'fontFamily' => 'poppins', 'headingFontFamily' => 'dm-sans' ) ) )['type']`,
    ) as { fontFamily: string; headingFontFamily: string };
    expect(type.fontFamily).toBe("Poppins");
    expect(type.headingFontFamily).toBe("DM Sans");
  });

  it("searches Google Fonts through the PHP catalog with the same result as TypeScript", () => {
    const php = runPhpExpression(`Neo_Pulse_App_Design_Surface_Fonts::search( 'poppins', '', 5, 0 )`) as {
      total: number;
      fonts: { family: string }[];
    };
    const ts = searchDesignFonts("poppins", 5);
    expect(php.total).toBe(ts.total);
    expect(php.fonts.map((f) => f.family)).toEqual(ts.fonts.map((f) => f.family));
  });

  it("accepts the optional report spacing and accent controls and rejects values outside their bounds", () => {
    const out = runPhpPatchCases({
      ok: {
        brand: { shareLinkDesign: "brand", clientLogoPrefer: "icon" },
        shape: { kpiAccentLength: "stub" },
        layout: { cardGap: 16, cardPadding: 20, panelPadding: 24 },
        charts: { ppcKpiAccents: "design" },
      },
      badShare: { brand: { shareLinkDesign: "me" } },
      badLogo: { brand: { clientLogoPrefer: "favicon" } },
      badAccent: { shape: { kpiAccentLength: "short" } },
      badGap: { layout: { cardGap: 7 } },
      badPad: { layout: { cardPadding: 33 } },
      badPanel: { layout: { panelPadding: 41 } },
      badPpc: { charts: { ppcKpiAccents: "theme" } },
    });
    expect(out.ok?.ok).toBe(true);
    const doc = out.ok?.doc as {
      brand: { shareLinkDesign: string; clientLogoPrefer: string };
      shape: { kpiAccentLength: string };
      layout: { cardGap: number; cardPadding: number; panelPadding: number };
      charts: { ppcKpiAccents: string };
    };
    expect(doc.brand.shareLinkDesign).toBe("brand");
    expect(doc.brand.clientLogoPrefer).toBe("icon");
    expect(doc.shape.kpiAccentLength).toBe("stub");
    expect(doc.layout.cardGap).toBe(16);
    expect(doc.layout.cardPadding).toBe(20);
    expect(doc.layout.panelPadding).toBe(24);
    expect(doc.charts.ppcKpiAccents).toBe("design");
    expect(out.badShare?.ok).toBe(false);
    expect(out.badLogo?.ok).toBe(false);
    expect(out.badAccent?.ok).toBe(false);
    expect(out.badGap?.ok).toBe(false);
    expect(out.badPad?.ok).toBe(false);
    expect(out.badPanel?.ok).toBe(false);
    expect(out.badPpc?.ok).toBe(false);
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
