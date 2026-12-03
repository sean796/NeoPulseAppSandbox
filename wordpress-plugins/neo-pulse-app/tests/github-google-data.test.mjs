import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const googleDataPath = join(
  __dirname,
  "../includes/storage/class-neo-pulse-github-google-data.php",
);
const source = readFileSync(googleDataPath, "utf8");

describe("Neo_Pulse_App_Github_Google_Data", () => {
  it("exposes domain CSV and monthly JSON readers", () => {
    expect(source).toContain("class Neo_Pulse_App_Github_Google_Data");
    expect(source).toContain("function gsc_payload_for_site");
    expect(source).toContain("function ga4_payload_for_site");
    expect(source).toContain("function gbp_payload_for_site");
    expect(source).toContain("function calendar_bounds_for_site");
    expect(source).toContain("gsc-daily.csv");
    expect(source).toContain("ga-daily.csv");
    expect(source).toContain("gbp-daily.csv");
    expect(source).toContain("sites.json");
    expect(source).toContain("monthly/");
  });

  it("is required by the app loader", () => {
    const loader = readFileSync(
      join(__dirname, "../includes/class-neo-pulse-app-loader.php"),
      "utf8",
    );
    expect(loader).toContain("class-neo-pulse-github-google-data.php");
    expect(loader).not.toContain("class-organic-dashboard-bundle.php");
    expect(loader).not.toContain("class-organic-dashboard-reporting-highlights.php");
    expect(loader).not.toContain("class-organic-dashboard-client-report-share.php");
    expect(loader).not.toContain("class-organic-dashboard-semrush.php");
  });
});
