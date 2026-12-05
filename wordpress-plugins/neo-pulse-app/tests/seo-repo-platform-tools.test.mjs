import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function readPhp(relativePath) {
  const content = readFileSync(join(root, relativePath), "utf8");
  const dir = dirname(join(root, relativePath));
  const slug = relativePath
    .split("/")
    .pop()
    .replace(/^class-/, "")
    .replace(/\.php$/, "");
  const traitFiles = readdirSync(dir)
    .filter((name) => name.startsWith(`trait-${slug}-`) && name.endsWith(".php"))
    .sort();
  if (traitFiles.length === 0) {
    return content;
  }
  const traits = traitFiles.map((name) => readFileSync(join(dir, name), "utf8"));
  return [content, ...traits].join("\n");
}

describe("seo repo platform tools", () => {
  it("loads Seo Repo tools in the app loader", () => {
    const loader = readPhp("includes/class-neo-pulse-app-loader.php");
    expect(loader).toContain("class-platform-data-seo-repo-tools.php");

    const seoRepo = readPhp("includes/platform-data/class-platform-data-seo-repo-tools.php");
    expect(seoRepo).toContain("trait-platform-data-seo-repo-tools-resolve.php");
    expect(seoRepo).toContain("Neo_Pulse_App_Platform_Data_Seo_Repo_Tools_Trait_Resolve");
    expect(seoRepo).toContain("tool_seo_repo_summary");
    expect(seoRepo).toContain("function resolve_site");
    expect(seoRepo).toContain("function is_configured");
  });

  it("registers repo-backed analytics tools", () => {
    const tools = readPhp("includes/platform-data/class-platform-data-tools.php");
    expect(tools).toContain("seo_repo_summary");
    expect(tools).toContain("seo_repo_gbp_summary");
    expect(tools).toContain("seo_repo_promptwatch");
    expect(tools).toContain("seo_repo_ndus_leads");
    expect(tools).toContain("seo_repo_local_grid");
    expect(tools).toContain("seo_repo_semrush");
    expect(tools).toContain("seo_repo_portfolio");
    expect(tools).toContain("seo_repo_site_changes");
    expect(tools).toContain("seo_repo_url_revisions");
    expect(tools).toContain("seo_repo_wayback_diff");
    expect(tools).toContain("Neo_Pulse_App_Platform_Data_Seo_Repo_Tools");
    expect(tools).toContain("Neo_Pulse_App_Platform_Data_Archive_Tools");
    expect(tools).toContain("seo_repo_configured");
    expect(tools).not.toContain("Neo_Pulse_App_Ga_Api::report_data");
  });

  it("rewires GSC tools onto neo-pulse-seo-data", () => {
    const gsc = readPhp("includes/platform-data/class-platform-data-gsc-tools.php");
    expect(gsc).toContain("Neo_Pulse_App_White_Label_Store::gsc_payload");
    expect(gsc).toContain("Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site");
    expect(gsc).toContain("per-page query breakdowns");
    expect(gsc).not.toContain("Neo_Pulse_App_Gsc_Queries::");
    expect(gsc).not.toContain("Neo_Pulse_App_Gsc_Performance::");
    expect(gsc).not.toContain("Neo_Pulse_App_Gsc_Performance_Batch::");
    expect(gsc).not.toContain("Neo_Pulse_App_Gsc_Service_Account::");

    const reporting = readPhp("includes/platform-data/class-platform-data-gsc-reporting-tools.php");
    expect(reporting).toContain("Neo_Pulse_App_White_Label_Store::gsc_payload");
    expect(reporting).not.toContain("Neo_Pulse_App_Gsc_Reporting_Bundle::");
  });

  it("wires orchestrator analytics slices and route prompts", () => {
    const orchestrator = readPhp("includes/platform-data/class-platform-data-orchestrator.php");
    expect(orchestrator).toContain("Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::is_configured");
    expect(orchestrator).toContain("seo_summary");
    expect(orchestrator).toContain("promptwatch");
    expect(orchestrator).toContain("portfolio");
    expect(orchestrator).toContain("site_changes");
    expect(orchestrator).toContain("url_revisions");
    expect(orchestrator).toContain("wayback_diff");
    expect(orchestrator).toContain("analytics_slice_for_tool");

    const checklist = readPhp("includes/platform-data/class-platform-data-intent-checklist.php");
    expect(checklist).toContain("'seo_summary'");
    expect(checklist).toContain("'promptwatch'");
    expect(checklist).toContain("seo_repo_portfolio");
    expect(checklist).toContain("'site_changes'");
    expect(checklist).toContain("seo_repo_wayback_diff");

    const route = readPhp("includes/pulse-assist/class-pulse-assist-route-decision.php");
    expect(route).toContain("PromptWatch");
    expect(route).toContain("Local Grid");
    expect(route).toContain("portfolio performance");

    const grounding = readPhp("includes/platform-data/class-data-tool-grounding.php");
    expect(grounding).toContain("neo-pulse-seo-data");
    expect(grounding).toContain("wayback_diff");
  });
});
