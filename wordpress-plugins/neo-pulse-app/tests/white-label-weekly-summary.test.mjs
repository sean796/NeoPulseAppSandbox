import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const summaryPath = join(
  __dirname,
  "../includes/organic-dashboard/class-organic-dashboard-white-label-summary.php",
);
const trendWindowsPath = join(
  __dirname,
  "../includes/organic-dashboard/class-white-label-summary-trend-windows.php",
);
const batchPath = join(
  __dirname,
  "../includes/storage/trait-neo-pulse-github-seo-data-batch.php",
);
const dockerfilePath = join(__dirname, "../../../hosting/docker/wordpress/Dockerfile");

const summary = readFileSync(summaryPath, "utf8");
const trendWindows = readFileSync(trendWindowsPath, "utf8");
const batch = readFileSync(batchPath, "utf8");
const dockerfile = readFileSync(dockerfilePath, "utf8");

describe("weekly-summary GitHub batching", () => {
  it("chunks curl_multi into waves of 12 and exposes release_mem", () => {
    expect(batch).toContain("$max_parallel_fetches = 12");
    expect(batch).toContain("array_chunk");
    expect(batch).toContain("function prefetch_wave");
    expect(batch).toContain("function release_mem");
    expect(batch).toContain("unset( self::$mem[ $path ] )");
  });
});

describe("weekly-summary prefetch and response cache", () => {
  it("caches successful responses for 300 seconds keyed by end date and site ids", () => {
    expect(summary).toContain("RESPONSE_CACHE_TTL  = 300");
    expect(summary).toContain("npsd_wl_wsum_");
    expect(summary).toContain("trend-v2:");
    expect(summary).toContain("set_transient( $cache_key, $body, self::RESPONSE_CACHE_TTL )");
    expect(summary).toContain("get_transient( $cache_key )");
  });

  it("attaches lag-aligned trendWindows and uses matched GBP/GSC weekly pairs", () => {
    expect(summary).toContain("trendWindows");
    expect(summary).toContain("Neo_Pulse_App_White_Label_Summary_Trend_Windows::build");
    expect(summary).toContain("weekly_channel_pair");
    expect(trendWindows).toContain("function lag_aligned_pair");
    expect(trendWindows).toContain("function four_week_buckets");
    expect(trendWindows).toContain("MAX_LAG_DAYS = 10");
    expect(trendWindows).toContain("MIN_D7");
    expect(trendWindows).toContain("'d7'");
    expect(trendWindows).toContain("'d14'");
    expect(trendWindows).toContain("'d28'");
    expect(trendWindows).toContain("'weeklyBuckets'");
  });

  it("prefeches period snapshots and skips multi-MB unused files", () => {
    expect(summary).toContain("snapshot_path_for_period");
    expect(summary).toContain("timeseries']['promptwatch']");
    expect(summary).toContain("gbp-daily.csv");
    expect(summary).toContain("ga-daily.csv");
    expect(summary).toContain("function parse_ga_csv");
    expect(summary).not.toContain("$p['promptwatchSnapshot']");
    expect(summary).not.toContain("$p['monthly']['summary']");
  });

  it("shows a short Search Console month instead of hiding it", () => {
    expect(summary).toContain("gsc_day_count");
    expect(summary).toContain("gsc_from_days( $gsc_days, $month['start'], $month['end'], 1 )");
    expect(summary).toContain("self::MIN_MONTHLY_DAYS");
  });

  it("parses GBP and PromptWatch once per client with in-memory window sums", () => {
    expect(summary).toContain("function gbp_days");
    expect(summary).toContain("function gbp_from_days");
    expect(summary).toContain("function promptwatch_days");
    expect(summary).toContain("function ai_from_days");
    expect(summary).toContain("release_mem( $release )");
    expect(summary).not.toContain("promptwatch_payload");
    expect(summary).not.toContain("gbp_payload");
  });
});

describe("weekly-summary container headroom", () => {
  it("sets PHP memory_limit to 256M", () => {
    expect(dockerfile).toContain("memory_limit=256M");
    expect(dockerfile).toContain("neo-pulse.ini");
  });
});
