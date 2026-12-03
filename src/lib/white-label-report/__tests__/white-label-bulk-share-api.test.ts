import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("issueWhiteLabelBulkShareSheet", () => {
  it("posts siteIds to the bulk-share-sheet Pulse route", () => {
    const api = readFileSync(
      join(process.cwd(), "src/lib/white-label-report/white-label-report-api.ts"),
      "utf8",
    );
    expect(api).toContain("export async function issueWhiteLabelBulkShareSheet");
    expect(api).toContain('/organic-dashboard/white-label/bulk-share-sheet');
    expect(api).toContain("siteIds");
    expect(api).toContain('error: "siteIds is required."');
  });

  it("registers the PHP route and bulk share class", () => {
    const registry = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/router/class-api-route-registry.php",
      ),
      "utf8",
    );
    expect(registry).toContain("organic-dashboard/white-label/bulk-share-sheet");

    const handlers = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-route-handlers.php",
      ),
      "utf8",
    );
    expect(handlers).toContain("white-label/bulk-share-sheet");
    expect(handlers).toContain("White_Label_Bulk_Share::bulk_share_sheet");

    const bulk = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-bulk-share.php",
      ),
      "utf8",
    );
    expect(bulk).toContain("resolve_neo_pulse_workspace_folder");
    expect(bulk).toContain("convertToGoogleSheet");
    expect(bulk).toContain("White Label Report Share Links");
  });
});
