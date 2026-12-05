import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const includes = join(__dirname, "../includes");

function read(rel) {
  return readFileSync(join(includes, rel), "utf8");
}

describe("white-label spend tab", () => {
  it("allows tab=spend and maps it to the spend section only", () => {
    const schema = read("organic-dashboard/class-organic-dashboard-white-label-schema.php");
    expect(schema).toContain("'spend'");
    expect(schema).toMatch(/if \(\s*\$tab === 'spend'\s*\)/);
  });

  it("strips spend from share-token requests", () => {
    const wl = read("organic-dashboard/class-organic-dashboard-white-label.php");
    expect(wl).toContain("array_diff( $sections, array( 'spend' ) )");
    expect(wl).toContain("Spend is not available on share links.");
  });

  it("fetches OpenRouter /api/v1/key with the site key and never returns apiKey", () => {
    const spend = read("openrouter/class-openrouter-site-spend.php");
    expect(spend).toContain("https://openrouter.ai/api/v1/key");
    expect(spend).toContain("api_key_for_site_id");
    expect(spend).toContain("keyHint");
    expect(spend).toContain("No per-site OpenRouter key configured.");
    expect(spend).not.toMatch(/'apiKey'\s*=>/);
  });

  it("attaches spend only when the spend section is requested, read from the repo archive", () => {
    const wl = read("organic-dashboard/class-organic-dashboard-white-label.php");
    expect(wl).toContain("Neo_Pulse_App_White_Label_Store::spend_payload");
    expect(wl).not.toContain("Neo_Pulse_App_Openrouter_Site_Spend::for_site");
    expect(wl).toContain("$want_spend");
    const archive = read("openrouter/class-openrouter-spend-archive.php");
    expect(archive).toContain("/openrouter/spend.jsonl");
    expect(archive).toContain("Neo_Pulse_App_Openrouter_Site_Spend::for_site");
    expect(wl).toContain("resolve_tab");
  });

  it("registers MCP get_client_spend_tab", () => {
    const mcp = read("organic-dashboard/class-organic-dashboard-white-label-mcp.php");
    expect(mcp).toContain("get_client_spend_tab");
    expect(mcp).toContain("array( 'spend' )");
  });
});
