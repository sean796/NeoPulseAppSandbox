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

describe("site archive hub modules", () => {
  it("loads site-archive and archive-tools classes", () => {
    const loader = readPhp("includes/class-neo-pulse-app-loader.php");
    expect(loader).toContain("class-site-archive-diff.php");
    expect(loader).toContain("class-site-archive-pull.php");
    expect(loader).toContain("class-site-archive-write-hook.php");
    expect(loader).toContain("class-site-archive-endpoint.php");
    expect(loader).toContain("class-platform-data-archive-tools.php");
  });

  it("exposes sync-key site-archive/pull endpoint", () => {
    const endpoint = readPhp("includes/site-archive/class-site-archive-endpoint.php");
    expect(endpoint).toContain("require_sync_key");
    expect(endpoint).toContain("handle_pull");
    expect(endpoint).toContain("Neo_Pulse_App_Site_Archive_Pull::pull");

    const dispatcher = readPhp("includes/router/class-api-dispatcher.php");
    expect(dispatcher).toContain("site-archive");
  });

  it("provides atomic Git Data API commit_files helper", () => {
    const github = readPhp("includes/storage/class-neo-pulse-github-seo-data.php");
    expect(github).toContain("function commit_files");
    expect(github).toContain("git/trees");
    expect(github).toContain("git/commits");
  });

  it("wires write hooks into Pulse CRUD, meta, fields, bulk SEO, and URL change", () => {
    const crud = readPhp("includes/wordpress/class-wp-post-crud.php");
    expect(crud).toContain("Neo_Pulse_App_Site_Archive_Write_Hook");
    expect(crud).toContain("capture_before");
    expect(crud).toContain("after_write");

    const meta = readPhp("includes/wordpress/class-wp-meta.php");
    expect(meta).toContain("Neo_Pulse_App_Site_Archive_Write_Hook");

    const fields = readPhp("includes/wordpress/class-wp-post-fields.php");
    expect(fields).toContain("Neo_Pulse_App_Site_Archive_Write_Hook");

    const bulk = readPhp("includes/wordpress/class-wp-bulk-overview-seo.php");
    expect(bulk).toContain("Neo_Pulse_App_Site_Archive_Write_Hook");

    const url = readPhp("includes/wordpress/class-wp-change-post-url.php");
    expect(url).toContain("Neo_Pulse_App_Site_Archive_Write_Hook");
  });

  it("keeps Pulse-only schema with zero ACF in diff/pull", () => {
    const diff = readPhp("includes/site-archive/class-site-archive-diff.php");
    expect(diff).toContain("PULSE_SEO_KEYS");
    expect(diff).toContain("neo_pulse_seo_title");
    expect(diff).toContain("function normalize_item");
    expect(diff).toContain("function diff_items");
    expect(diff).toContain("blob_rel_path");
    expect(diff.toLowerCase()).not.toMatch(/\$acf\b/);

    const pull = readPhp("includes/site-archive/class-site-archive-pull.php");
    expect(pull).toContain("pulseSeo");
    expect(pull).toContain("neo-mcp_php");
    expect(pull).not.toContain("'acf'");
  });

  it("registers three Wayback archive agent tools", () => {
    const archive = readPhp("includes/platform-data/class-platform-data-archive-tools.php");
    expect(archive).toContain("tool_seo_repo_site_changes");
    expect(archive).toContain("tool_seo_repo_url_revisions");
    expect(archive).toContain("tool_seo_repo_wayback_diff");
    expect(archive).toContain("changes.jsonl");
    expect(archive).toContain("revisions/");
    expect(archive).toContain("blobs/");

    const tools = readPhp("includes/platform-data/class-platform-data-tools.php");
    expect(tools).toContain("seo_repo_site_changes");
    expect(tools).toContain("seo_repo_url_revisions");
    expect(tools).toContain("seo_repo_wayback_diff");
    expect(tools).toContain("Neo_Pulse_App_Platform_Data_Archive_Tools");
  });
});
