import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const includes = join(__dirname, "../includes");

function read(rel) {
  return readFileSync(join(includes, rel), "utf8");
}

describe("per-site OpenRouter keys", () => {
  it("stores keys on a private data path", () => {
    const paths = read("storage/class-neo-pulse-data-paths.php");
    expect(paths).toContain("function site_openrouter_keys_path");
    expect(paths).toContain("site-openrouter-keys.json");
  });

  it("masks keys and never exposes plaintext in the site-keys route GET contract", () => {
    const store = read("config/class-site-openrouter-keys.php");
    const route = read("openrouter/class-openrouter-site-keys-route.php");
    expect(store).toContain("function mask");
    expect(store).toContain("keyHint");
    expect(store).toContain("verify_openrouter_api_key");
    expect(route).toContain("keyHint");
    expect(route).not.toMatch(/'apiKey'\s*=>\s*\$status/);
  });

  it("resolves the scoped site key before the workspace key", () => {
    const secrets = read("config/class-secrets-loader.php");
    expect(secrets).toContain("api_key_for_site");
    expect(secrets).toContain("workspace_openrouter_api_key");
    const siteKeyIdx = secrets.indexOf("api_key_for_site");
    const workspaceIdx = secrets.indexOf("function workspace_openrouter_api_key");
    expect(siteKeyIdx).toBeGreaterThan(-1);
    expect(workspaceIdx).toBeGreaterThan(siteKeyIdx);
  });

  it("sanitizes Pulse - Client Name headers and attaches external user", () => {
    const attr = read("config/class-openrouter-attribution.php");
    expect(attr).toContain("Pulse - ");
    expect(attr).toContain("ascii_header_value");
    expect(attr).toContain("X-OpenRouter-Title");
    expect(attr).toContain("external_user_id");
    expect(attr).toContain("with_site");
    expect(attr).toContain("…");
  });

  it("strips openRouterApiKey from public site mirrors and allowlists hub sync", () => {
    const sync = read("integrations/class-sites-sync.php");
    const hub = read("integrations/class-hub-data-sync.php");
    expect(sync).toContain("'openRouterApiKey'");
    expect(hub).toContain("'site-openrouter-keys'");
    expect(hub).toContain("'sites-secrets'");
  });

  it("wires the dispatcher site stack and site-keys route", () => {
    const dispatcher = read("router/class-api-dispatcher.php");
    const chatRoute = read("openrouter/class-openrouter-chat-completion-route.php");
    expect(dispatcher).toContain("resolve_site_from_request");
    expect(dispatcher).toContain("push_site");
    expect(dispatcher).toContain("pop_site");
    expect(chatRoute).toContain("site-keys");
    expect(chatRoute).toContain("with_external_user");
  });
});
