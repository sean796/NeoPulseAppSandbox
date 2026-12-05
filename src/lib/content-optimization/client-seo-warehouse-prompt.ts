/**
 * Load and compress neo-pulse-seo-data warehouse (via White Label client API)
 * into a ground-truth harness prompt block for Opt / Auto SEO / Creator rewrites.
 */

import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";
import {
  isWhiteLabelOk,
  loadWhiteLabelClientReport,
} from "@/lib/white-label-report/white-label-report-api";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";

export const CLIENT_SEO_WAREHOUSE_RULE =
  "CLIENT SEO WAREHOUSE RULE: Treat metrics in the CLIENT SEO WAREHOUSE block as ground truth. Prioritize weak AI-visibility prompts and strong GSC queries when shaping content. Do not invent clicks, impressions, visibility %, or lead counts that are not listed.";

const TOP_KEYWORDS_CAP = 15;
const TOP_PAGES_CAP = 10;
const TRACKED_PROMPTS_CAP = 12;
const CITED_URLS_CAP = 10;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** UTC YYYY-MM-DD. */
export function formatUtcYmd(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Rolling last 30 UTC calendar days ending today (inclusive). */
export function last30UtcDateRange(now = new Date()): { startDate: string; endDate: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);
  return { startDate: formatUtcYmd(start), endDate: formatUtcYmd(end) };
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return `${Math.round(v * 10) / 10}%`;
}

function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return String(Math.round(v * 100) / 100);
}

/**
 * Deterministic compress of a White Label client report into a bounded prompt block.
 * Sparse sources still emit an explicit empty line (never omit the section header).
 */
export function buildClientSeoWarehousePromptBlock(report: WhiteLabelClientReport): string {
  const lines: string[] = [
    "=== CLIENT SEO WAREHOUSE (neo-pulse-seo-data) ===",
    `Site: ${report.site.name} (${report.site.siteUrl})`,
    `Slug: ${report.site.slug}`,
    `Period: ${report.period.startDate} → ${report.period.endDate}`,
    CLIENT_SEO_WAREHOUSE_RULE,
  ];

  const ga4 = report.ga4;
  lines.push("GA4 organic:");
  if (!ga4 || ga4.skipped || ga4.error || !ga4.totals) {
    lines.push(
      `  (empty${ga4?.reason ? `: ${ga4.reason}` : ""}${ga4?.error ? `: ${ga4.error}` : ""})`,
    );
  } else {
    const t = ga4.totals;
    lines.push(
      `  sessions=${fmtNum(t.sessions)}; engagedSessions=${fmtNum(t.engagedSessions)}; engagementRate=${fmtPct(t.engagementRate * 100)}; activeUsers=${fmtNum(t.activeUsers ?? null)}; screenPageViews=${fmtNum(t.screenPageViews ?? null)}`,
    );
  }

  const gsc = report.gsc;
  lines.push("GSC:");
  if (!gsc || gsc.skipped || gsc.error) {
    lines.push(
      `  (empty${gsc?.reason ? `: ${gsc.reason}` : ""}${gsc?.error ? `: ${gsc.error}` : ""})`,
    );
  } else {
    const cur = gsc.stats?.currentPeriod;
    if (cur) {
      lines.push(
        `  totals: clicks=${fmtNum(cur.clicks)}; impressions=${fmtNum(cur.impressions)}; ctr=${fmtPct(cur.ctr * 100)}; avgPosition=${fmtNum(cur.avgPosition)}`,
      );
    } else {
      lines.push("  totals: (empty)");
    }
    const kws = (gsc.stats?.topKeywords ?? []).slice(0, TOP_KEYWORDS_CAP);
    if (kws.length === 0) {
      lines.push("  topQueries: (empty)");
    } else {
      lines.push("  topQueries:");
      for (const k of kws) {
        lines.push(
          `    - "${k.query}" pos=${fmtNum(k.currentRanking)} clicks=${fmtNum(k.currentClicks)} impressions=${fmtNum(k.currentImpressions)}`,
        );
      }
    }
    const pages = (gsc.topPages ?? []).slice(0, TOP_PAGES_CAP);
    if (pages.length === 0) {
      lines.push("  topPages: (empty)");
    } else {
      lines.push("  topPages:");
      for (const p of pages) {
        lines.push(
          `    - ${p.page} clicks=${fmtNum(p.clicks)} impressions=${fmtNum(p.impressions)} pos=${fmtNum(p.position)}`,
        );
      }
    }
  }

  const pw = report.promptwatch;
  lines.push("PromptWatch:");
  if (!pw || pw.skipped || pw.error) {
    lines.push(
      `  (empty${pw?.reason ? `: ${pw.reason}` : ""}${pw?.error ? `: ${pw.error}` : ""})`,
    );
  } else {
    const vis = num(pw.visibilityPct ?? pw.latestVisibilityPct ?? null);
    const delta = num(pw.visibilityDelta ?? pw.latestVisibilityDelta ?? null);
    const sov = num(pw.shareOfVoicePct ?? null);
    lines.push(
      `  visibility=${fmtPct(vis)}; visibilityDelta=${delta == null ? "n/a" : fmtNum(delta)}; shareOfVoice=${fmtPct(sov)}; avgPosition=${fmtNum(pw.avgPosition ?? null)}; mentions=${fmtNum(pw.totalMentions ?? null)}`,
    );
    const prompts = (pw.trackedPrompts ?? []).slice(0, TRACKED_PROMPTS_CAP);
    if (prompts.length === 0) {
      lines.push("  trackedPrompts: (empty)");
    } else {
      lines.push("  trackedPrompts:");
      for (const p of prompts) {
        lines.push(
          `    - "${p.prompt}" visibility=${fmtPct(p.visibility)} type=${p.type || "n/a"} intent=${p.intent || "n/a"}`,
        );
      }
    }
    const cites = (pw.citedUrls ?? []).slice(0, CITED_URLS_CAP);
    if (cites.length === 0) {
      lines.push("  citedUrls: (empty)");
    } else {
      lines.push("  citedUrls:");
      for (const c of cites) {
        lines.push(
          `    - ${c.url} citations=${fmtNum(c.citations)} share=${fmtPct(c.sharePct)}`,
        );
      }
    }
  }

  const ndus = report.ndusLeads;
  lines.push("NDUS leads:");
  if (!ndus || ndus.skipped || ndus.error || !ndus.primary) {
    lines.push(
      `  (empty${ndus?.reason ? `: ${ndus.reason}` : ""}${ndus?.error ? `: ${ndus.error}` : ""})`,
    );
  } else {
    const by = ndus.primary.by_source ?? {};
    const organic = num(by.organic ?? by.Organic ?? null);
    const gbp = num(
      by.gbp ?? by.GBP ?? by.google_business ?? by.googleBusiness ?? by["Google Business"] ?? null,
    );
    lines.push(
      `  total=${fmtNum(ndus.primary.leads)}; spam=${fmtNum(ndus.primary.spam)}; organic=${organic == null ? "n/a" : fmtNum(organic)}; gbp=${gbp == null ? "n/a" : fmtNum(gbp)}`,
    );
  }

  const src = report.sources;
  lines.push(
    `Sources: gsc=${src.gsc ?? "n/a"}; ga4=${src.ga4 ?? "n/a"}; promptwatch=${src.promptwatch ?? "n/a"}; ndus=${src.ndusLeads ?? "n/a"}`,
  );
  lines.push("=== END CLIENT SEO WAREHOUSE ===");
  return lines.join("\n");
}

export type LoadClientSeoWarehouseArgs = {
  siteId: string;
  siteName: string;
};

/**
 * Mandatory warehouse load for rewrite prep. Throws if site identity or hub client is missing.
 */
export async function loadClientSeoWarehousePromptBlock(
  args: LoadClientSeoWarehouseArgs,
): Promise<string> {
  const siteId = args.siteId?.trim() ?? "";
  const siteName = args.siteName?.trim() ?? "";
  if (!siteId) {
    throw new Error("Client SEO warehouse requires Integrations siteId before Opt rewrite");
  }
  if (!siteName) {
    throw new Error("Client SEO warehouse requires site display name before Opt rewrite");
  }
  const clientSlug = clientReportSitePathSegmentFromDisplayName(siteName);
  if (!clientSlug) {
    throw new Error(
      `Client SEO warehouse could not derive clientSlug from site name "${siteName}"`,
    );
  }
  const { startDate, endDate } = last30UtcDateRange();
  const report = await loadWhiteLabelClientReport({
    siteId,
    clientSlug,
    startDate,
    endDate,
    tab: "all",
  });
  if (!isWhiteLabelOk(report)) {
    throw new Error(
      `Client SEO warehouse unavailable for ${siteName} (${clientSlug}): ${report.error || "ok:false"}`,
    );
  }
  return buildClientSeoWarehousePromptBlock(report);
}
