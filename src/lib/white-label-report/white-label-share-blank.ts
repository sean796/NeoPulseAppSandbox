import type {
  WhiteLabelClientReport,
  WhiteLabelGa4Payload,
  WhiteLabelGbpPayload,
  WhiteLabelGscPayload,
  WhiteLabelLocalGridPayload,
  WhiteLabelNdusLeadsPayload,
  WhiteLabelPpcPayload,
  WhiteLabelPromptwatchPayload,
  WhiteLabelReportTab,
} from "@/lib/white-label-report/white-label-report-types";

export const WHITE_LABEL_CLIENT_SHARE_TABS: { id: WhiteLabelReportTab; label: string }[] = [
  { id: "ai", label: "AI" },
  { id: "seo", label: "SEO" },
  { id: "local-grid", label: "Local Grid" },
  { id: "ppc", label: "PPC" },
];

function hasNumber(value: number | null | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function hasRows(rows: unknown[] | undefined): boolean {
  return Array.isArray(rows) && rows.length > 0;
}

/** PromptWatch visibility block has real metrics, not a skipped or empty payload. */
export function shareAiVisibilityHasData(promptwatch?: WhiteLabelPromptwatchPayload | null): boolean {
  if (!promptwatch || promptwatch.skipped) return false;
  return (
    hasRows(promptwatch.visibilitySeries) ||
    hasRows(promptwatch.topBrands) ||
    hasRows(promptwatch.brandSeries) ||
    hasRows(promptwatch.sentimentSeries) ||
    hasRows(promptwatch.sentimentByPromptType) ||
    hasNumber(promptwatch.latestVisibilityPct) ||
    hasNumber(promptwatch.visibilityPct) ||
    hasNumber(promptwatch.shareOfVoicePct) ||
    hasNumber(promptwatch.avgPosition) ||
    hasNumber(promptwatch.totalMentions)
  );
}

export function shareAiCitationsHasData(promptwatch?: WhiteLabelPromptwatchPayload | null): boolean {
  if (!promptwatch || promptwatch.skipped) return false;
  return hasRows(promptwatch.citedUrls);
}

export function shareAiPromptsHasData(promptwatch?: WhiteLabelPromptwatchPayload | null): boolean {
  if (!promptwatch || promptwatch.skipped) return false;
  return hasRows(promptwatch.trackedPrompts);
}

export function shareLeadsHasData(leads?: WhiteLabelNdusLeadsPayload | null): boolean {
  if (!leads || leads.skipped) return false;
  return Boolean(leads.primary) || leads.success === true;
}

export function shareGa4HasData(ga4?: WhiteLabelGa4Payload | null): boolean {
  if (!ga4 || ga4.skipped) return false;
  return Boolean(ga4.totals) || hasRows(ga4.daily) || ga4.success === true;
}

export function shareGscHasData(gsc?: WhiteLabelGscPayload | null): boolean {
  if (!gsc || gsc.skipped || gsc.success === false) return false;
  return Boolean(gsc.stats) || hasRows(gsc.timeseries) || gsc.success === true;
}

export function shareGbpHasData(gbp?: WhiteLabelGbpPayload | null): boolean {
  if (!gbp || gbp.skipped) return false;
  return Boolean(gbp.totals);
}

export function shareLocalGridHasData(localGrid?: WhiteLabelLocalGridPayload | null): boolean {
  if (!localGrid || localGrid.skipped) return false;
  if (Array.isArray(localGrid.scans) && localGrid.scans.some((scan) => (scan.points?.length ?? 0) > 0)) {
    return true;
  }
  return Boolean(localGrid.scan && (localGrid.scan.points?.length ?? 0) > 0);
}

export function sharePpcHasData(ppc?: WhiteLabelPpcPayload | null): boolean {
  if (!ppc || ppc.skipped) return false;
  if (ppc.error && ppc.success !== true) return false;
  return Boolean(ppc.account) || hasRows(ppc.campaigns) || ppc.success === true;
}

export function shareClientTabHasData(
  report: WhiteLabelClientReport,
  tab: WhiteLabelReportTab,
): boolean {
  if (tab === "ai") {
    return (
      shareAiVisibilityHasData(report.promptwatch) ||
      shareAiCitationsHasData(report.promptwatch) ||
      shareAiPromptsHasData(report.promptwatch)
    );
  }
  if (tab === "seo") {
    return (
      shareLeadsHasData(report.ndusLeads) ||
      shareGa4HasData(report.ga4) ||
      shareGscHasData(report.gsc) ||
      shareGbpHasData(report.gbp)
    );
  }
  if (tab === "local-grid") return shareLocalGridHasData(report.localGrid);
  if (tab === "ppc") return sharePpcHasData(report.ppc);
  return true;
}

/**
 * Share-link tabs that have data. If every tab is blank, keep the original
 * tabs so the report is not an empty header.
 */
export function shareClientVisibleTabs(
  report: WhiteLabelClientReport | null,
): { id: WhiteLabelReportTab; label: string }[] {
  if (!report) return [];
  const withData = WHITE_LABEL_CLIENT_SHARE_TABS.filter((tab) => shareClientTabHasData(report, tab.id));
  return withData.length > 0 ? withData : WHITE_LABEL_CLIENT_SHARE_TABS;
}
