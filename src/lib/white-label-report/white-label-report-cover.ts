import type {
  WhiteLabelClientReport,
  WhiteLabelReportTab,
} from "@/lib/white-label-report/white-label-report-types";

export type WhiteLabelReportRequestIdentity = {
  siteId?: string;
  clientSlug?: string;
};

/** True when the report belongs to the current site request (id preferred, else slug). */
export function clientReportMatchesRequest(
  report: WhiteLabelClientReport | null,
  identity: WhiteLabelReportRequestIdentity,
): boolean {
  if (!report) return false;
  const siteId = (identity.siteId || "").trim();
  const slug = (identity.clientSlug || "").trim().toLowerCase();
  if (siteId) return report.site.id === siteId;
  if (slug) return report.site.slug.trim().toLowerCase() === slug;
  return true;
}

export function clientReportCoversTab(
  report: WhiteLabelClientReport | null,
  tab: WhiteLabelReportTab,
): boolean {
  if (!report) return false;
  if (tab === "ai") return Boolean(report.promptwatch);
  if (tab === "ranked") return report.ranked !== undefined;
  if (tab === "local-grid") return report.localGrid !== undefined;
  if (tab === "ppc") return report.ppc !== undefined;
  if (tab === "spend") return report.spend !== undefined;
  if (tab === "tasks") return report.tasks !== undefined;
  if (tab === "archive") return true;
  return Boolean(report.ndusLeads && report.ga4 && report.gsc);
}

/** Shape + identity: stale other-site reports never cover. */
export function clientReportCoversRequest(
  report: WhiteLabelClientReport | null,
  tab: WhiteLabelReportTab,
  identity: WhiteLabelReportRequestIdentity,
): boolean {
  return clientReportMatchesRequest(report, identity) && clientReportCoversTab(report, tab);
}

export function reportingSplashVisible(args: {
  loading: boolean;
  isAccounts: boolean;
  accountsOverview: unknown | null;
  clientReport: WhiteLabelClientReport | null;
  activeTab: WhiteLabelReportTab;
  identity: WhiteLabelReportRequestIdentity;
}): boolean {
  if (!args.loading) return false;
  if (args.isAccounts) return args.accountsOverview == null;
  return !clientReportCoversRequest(args.clientReport, args.activeTab, args.identity);
}
