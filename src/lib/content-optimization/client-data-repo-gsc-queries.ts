/**
 * GSC query rows for Posts / SAP keyword work, read from the neo-pulse-seo-data
 * Data Repo (via the White Label client report) instead of the live GSC API.
 */
import type { WordPressSite } from "@/components/integrations/types";
import type { FetchCompetitorGscQueriesResult } from "@/lib/competitor-research/competitor-gsc-queries";
import { getGscSixMonthCompetitorDateRange } from "@/lib/competitor-research/competitor-gsc-queries";
import type { GscSiteQueryRow } from "@/lib/competitor-research/types";
import {
  isWhiteLabelOk,
  loadWhiteLabelClientReport,
} from "@/lib/white-label-report/white-label-report-api";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";
import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";

export function dataRepoGscQueriesFromReport(report: WhiteLabelClientReport): GscSiteQueryRow[] {
  const rows = report.gsc?.stats?.topKeywords ?? [];
  return rows
    .filter((row) => row.query?.trim())
    .map((row) => {
      const clicks = Number(row.currentClicks) || 0;
      const impressions = Number(row.currentImpressions) || 0;
      return {
        query: row.query.trim(),
        clicks,
        impressions,
        ctr: impressions > 0 ? clicks / impressions : 0,
        position: Number(row.currentRanking) || 0,
      };
    });
}

/** Same result shape as `fetchCompetitorGscQueries`, sourced from the Data Repo. */
export async function fetchClientDataRepoGscQueries(args: {
  site: Pick<WordPressSite, "id" | "name">;
  startDate?: string;
  endDate?: string;
}): Promise<FetchCompetitorGscQueriesResult> {
  const dateRange =
    args.startDate && args.endDate
      ? { startDate: args.startDate, endDate: args.endDate }
      : getGscSixMonthCompetitorDateRange();
  const siteId = args.site.id?.trim() ?? "";
  const siteName = args.site.name?.trim() ?? "";
  const clientSlug = siteName ? clientReportSitePathSegmentFromDisplayName(siteName) : "";
  if (!siteId || !clientSlug) {
    return { ok: false, error: "Data Repo requires the site id and name.", dateRange };
  }
  try {
    const report = await loadWhiteLabelClientReport({
      siteId,
      clientSlug,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      tab: "seo",
    });
    if (!isWhiteLabelOk(report)) {
      return {
        ok: false,
        error: `Data Repo unavailable for ${siteName}: ${report.error || "ok:false"}`,
        dateRange,
      };
    }
    const gsc = report.gsc;
    if (!gsc || gsc.skipped || gsc.error) {
      return {
        ok: false,
        error: `Data Repo has no GSC data for ${siteName}${gsc?.error || gsc?.reason ? `: ${gsc.error || gsc.reason}` : ""}`,
        dateRange,
      };
    }
    return { ok: true, queries: dataRepoGscQueriesFromReport(report), dateRange };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg || "Data Repo fetch failed", dateRange };
  }
}
