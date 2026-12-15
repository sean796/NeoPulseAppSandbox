import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const DESIGN_DIR = join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/design-surface");

function read(file: string): string {
  return readFileSync(join(DESIGN_DIR, file), "utf8");
}

/** Body of one public static PHP function, from its signature up to the next function. */
function functionBody(source: string, name: string): string {
  const start = source.indexOf(`public static function ${name}(`);
  if (start < 0) throw new Error(`${name} not found`);
  const next = source.indexOf("public static function ", start + 1);
  return source.slice(start, next < 0 ? undefined : next);
}

describe("design surface server guards (source-level)", () => {
  const service = read("class-design-surface-service.php");
  const handlers = read("class-design-surface-route-handlers.php");
  const mcp = read("class-design-surface-mcp.php");

  it("a user's own design reset needs confirm: true and never touches brand rows", () => {
    const body = functionBody(service, "reset_my_design");
    expect(body).toContain("true !== $confirm");
    expect(body).not.toContain("brand");
  });

  it("every signed-in user can manage brands and see the user list", () => {
    const store = read("class-design-surface-store.php");
    expect(functionBody(store, "is_owner_or_admin")).toContain("return $user_id > 0");
    expect(functionBody(store, "viewer_can_see_user")).toContain("return $viewer_id > 0 && $target_id > 0");
    const listed = functionBody(store, "list_users_visible_to");
    expect(listed).toContain("m.status = %s");
    expect(listed).not.toContain("access_role");
    for (const name of ["list_users", "create_brand", "patch_brand", "reset_brand", "assign_brand"]) {
      expect(functionBody(service, name), name).toContain("is_owner_or_admin");
    }
  });

  it("reading another user's design goes through the viewer check", () => {
    expect(functionBody(service, "read_user_design")).toContain("viewer_can_see_user");
  });

  it("the user design patch and reset write only the signed-in user's row", () => {
    expect(functionBody(service, "patch_my_design")).not.toMatch(/target|other_user/);
    expect(functionBody(service, "reset_my_design")).toContain("save_user_design( $user_id");
  });

  it("route handlers take identity from the session, not from the request body", () => {
    expect(handlers).toContain("Neo_Pulse_App_Auth_Session::require_user()");
    expect(handlers).not.toMatch(/\$body\[\s*'userId'\s*\]|\$body\[\s*'user_id'\s*\]/);
  });

  it("a share issued from a login uses that login's saved design unless the brand says brand", () => {
    const share = functionBody(service, "share_brand_for_client");
    expect(share).toContain("shareLinkDesign");
    expect(share).toContain("share_design_user_id");
    expect(share).toContain("read_saved_user_design");
    expect(share.indexOf("shareLinkDesign")).toBeLessThan(share.indexOf("read_saved_user_design"));
    expect(share).toContain("'brand' !== $share_link_design");
    const store = read("class-design-surface-store.php");
    expect(store).toContain("function set_share_design_user");
    const issuer = readFileSync(
      join(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label.php"),
      "utf8",
    );
    expect(issuer).toContain("set_share_design_user( $slug, (int) $user['id'] )");
  });

  it("the share lookup is public and handled before the session check", () => {
    const share = handlers.indexOf("$sub === 'share'");
    const session = handlers.indexOf("Neo_Pulse_App_Auth_Session::require_user()");
    expect(share).toBeGreaterThan(-1);
    expect(share).toBeLessThan(session);
  });

  it("the MCP resolves identity from the bearer token and rejects missing or revoked tokens", () => {
    expect(mcp).toContain("user_id_for_token");
    expect(mcp).toContain("Missing or revoked design token.");
    expect(mcp).toContain("'isError' => $result['status'] >= 400");
  });

  it("the store seeds the Agency brand as the default and returns the factory when a user has no row", () => {
    const store = read("class-design-surface-store.php");
    expect(store).toContain("'agency'");
    expect(store).toContain("factory_user()");
    expect(store).toContain("factory_agency()");
  });

  it("multi-token storage migrates legacy hashes, appends without revoking, and revokes scoped to the user", () => {
    const store = read("class-design-surface-store.php");
    expect(store).toContain("neo_pulse_design_tokens");
    expect(store).toContain("INSERT IGNORE INTO");
    const issue = functionBody(store, "issue_token");
    expect(issue).toContain("self::tokens_table()");
    expect(issue).not.toContain("->update(");
    const revokeById = functionBody(store, "revoke_token_by_id");
    expect(revokeById).toContain("'id'      => $token_id");
    expect(revokeById).toContain("'user_id' => $user_id");
    expect(handlers).toContain("tokens/(\\d+)");
  });

  it("REST routes accept persistent dsn_ bearer tokens and widget ops enforce user isolation and confirm checks", () => {
    expect(handlers).toContain("resolve_viewer_id");
    expect(handlers).toContain("user_id_for_token");
    expect(handlers).toContain("dsn_\\S+");
    expect(handlers).not.toContain("Bearer\\s+(\\S+)");
    const ops = read("class-design-surface-widget-ops.php");
    expect(ops).toContain("Live_View::resolve_target");
    expect(functionBody(ops, "reset_surface")).toContain("true !== $confirm");
    const custom = read("class-design-surface-custom-widget-ops.php");
    expect(functionBody(custom, "delete_widget")).toContain("true !== $confirm");
  });

  it("Live View resolver owns target resolution and fail-closed expectedUserEmail", () => {
    const live = read("class-design-surface-live-view.php");
    expect(live).toContain("function assert_expected_owner");
    expect(live).toContain("function resolve_target");
    expect(live).toContain("function live_view_summary");
    expect(live).toContain("Other users Live Views are read-only");
    expect(functionBody(live, "assert_expected_owner")).toContain("403");
    expect(service).toContain("assert_expected_owner");
    expect(service).toContain("live_view_summary");
    expect(handlers).toContain("me/live-view");
    expect(handlers).toContain("expected_email_from_request");
    expect(handlers).toContain("HTTP_X_PULSE_EXPECTED_USER_EMAIL");
    expect(mcp).toContain("expectedUserEmail");
  });

  it("UI components never hardcode teammate email Live View branches", () => {
    const root = join(process.cwd(), "src");
    const files = [
      "components/manager/design/DesignMyPanel.tsx",
      "components/manager/design/DesignUsersPanel.tsx",
      "components/manager/design/DesignSettingsContent.tsx",
      "contexts/DesignSurfaceContext.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(root, rel), "utf8");
      expect(src, rel).not.toMatch(/matt@neodigital\.ca|sean@neodigital\.ca/);
      expect(src, rel).not.toMatch(/if\s*\(\s*(user|email|owner).*===.*@/);
    }
  });
});
