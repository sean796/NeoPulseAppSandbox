import type { LocalGridScanDocument } from "@/lib/local-grid-studio/local-grid-types";

export type WhiteLabelSiteMeta = {
  id: string;
  name: string;
  siteUrl: string;
  slug: string;
  clientLogoUrl: string | null;
  /** Square site icon. Absent on older payloads. */
  clientIconUrl?: string | null;
  /** manual and upload always win over the icon on the report. */
  clientLogoSource?: string | null;
};

export type WhiteLabelPeriod = {
  startDate: string;
  endDate: string;
};

export type WhiteLabelReportTab = "ai" | "seo" | "local-grid" | "ranked" | "ppc" | "spend" | "tasks" | "archive" | "all";

/** Repo metric bound to a task, resolved against the selected report period. */
export type WhiteLabelTaskStat = {
  source: string;
  target: string;
  targets?: string[] | null;
  metric: string;
  label: string;
  goalText: string;
  perDay: boolean;
  lowerIsBetter: boolean;
  baseline: {
    value: number;
    days: number;
    windowStart: string;
    windowEnd: string;
    recordedAt: string;
  };
  current: { value: number; raw: number; details: string } | null;
  inWindow: boolean;
  window: { startDate: string; endDate: string; days: number };
  daysElapsed: number;
  sparkline?: number[];
  /** GSC search metrics for a gsc_page target. inSearch=false means no rows in the window. */
  pageMetrics?: {
    clicks: number;
    impressions: number;
    avgPosition: number | null;
    ctr: number;
    inSearch: boolean;
  } | null;
};

export type WhiteLabelClientTask = {
  id: number;
  title: string;
  status: string;
  dueDate?: string;
  updatedAt?: string;
  docUrl?: string | null;
  links?: Array<{ url: string; label?: string }>;
  stat?: WhiteLabelTaskStat;
};

export type WhiteLabelSpendPayload = {
  configured: boolean;
  keyHint?: string;
  usageDailyUsd: number | null;
  usageWeeklyUsd: number | null;
  usageMonthlyUsd: number | null;
  usageLifetimeUsd: number | null;
  limitUsd: number | null;
  limitRemainingUsd: number | null;
  limitReset: string | null;
  /** Spend on the client key inside the requested date range (from repo daily snapshots). */
  periodUsd?: number | null;
  /** First date the period figure covers (later than startDate when snapshots begin mid-range). */
  periodCoverageStart?: string | null;
  fetchedAt: string;
  error?: string;
};

export type WhiteLabelPpcMetrics = {
  impressions: number;
  clicks: number;
  costMicros: number;
  ctr: number;
  averageCpc: number;
  conversions: number;
  conversionsValue: number;
};

export type WhiteLabelPpcDailyPoint = {
  date: string;
  costMicros: number;
  clicks: number;
  conversions: number;
};

export type WhiteLabelPpcCampaignRow = WhiteLabelPpcMetrics & {
  id: string;
  name: string;
  status: string;
};

export type WhiteLabelPpcBudgetPacing = {
  budgetMicros: number;
  spendMicros: number;
  periodStart: string;
  periodEnd: string;
};

export type WhiteLabelPpcPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  customerId?: string;
  currencyCode?: string;
  account?: WhiteLabelPpcMetrics;
  compareAccount?: WhiteLabelPpcMetrics;
  dailySeries?: WhiteLabelPpcDailyPoint[];
  campaigns?: WhiteLabelPpcCampaignRow[];
  budgetPacing?: WhiteLabelPpcBudgetPacing;
};

export type WhiteLabelRankedMetrics = {
  organicKeywords: number;
  organicTraffic: number;
  trafficCost: number;
};

export type WhiteLabelRankedIntent = "commercial" | "informational" | "navigational" | "transactional";

export type WhiteLabelRankedPosition = {
  keyword: string;
  position: number | null;
  previousPosition: number | null;
  volume: number | null;
  url: string;
  trafficPct: number | null;
  traffic: number;
  kd: number | null;
  intents: WhiteLabelRankedIntent[];
};

export type WhiteLabelRankedPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  domain?: string;
  database?: string;
  metrics?: WhiteLabelRankedMetrics;
  compareMetrics?: WhiteLabelRankedMetrics | null;
  compareDate?: string | null;
  trafficSeries?: { date: string; traffic: number }[];
  historyError?: string | null;
  positions?: WhiteLabelRankedPosition[];
  displayLimit?: number;
  fetchedAt?: string;
};

export type WhiteLabelCalendarMonth = {
  key: string;
  year: number;
  monthIndex: number;
  label: string;
  monthStart: string;
  monthEnd: string;
  coveredStart: string;
  coveredEnd: string;
  coveredDays: number;
  totalDays: number;
  isPartial: boolean;
  completionPct: number;
};

export type WhiteLabelCalendarMeta = {
  preset: string;
  startDate: string;
  endDate: string;
  comparePeriod: WhiteLabelPeriod;
  minDate: string | null;
  maxDate: string | null;
  bySource: Record<string, { minDate: string | null; maxDate: string | null }>;
  spansMultipleMonths: boolean;
  coveredMonths: WhiteLabelCalendarMonth[];
  timezone: "UTC";
};

export type WhiteLabelSeriesPoint = {
  date: string;
  value: number;
};

export type WhiteLabelBrandRow = {
  name: string;
  domain?: string;
  color?: string;
  relation?: string;
  visibilityPct: number;
  shareOfVoice: number;
  avgPosition?: number | null;
  mentions?: number;
  isSelf: boolean;
  delta: number | null;
  visibilityDelta?: number | null;
  shareOfVoiceDelta?: number | null;
  positionDelta?: number | null;
};

export type WhiteLabelBrandDayMetric = {
  visibility: number;
  shareOfVoice: number;
  position: number | null;
  mentions: number;
};

export type WhiteLabelBrandSeriesPoint = {
  date: string;
  brands: Record<string, WhiteLabelBrandDayMetric>;
};

export type WhiteLabelSentimentByType = {
  type: string;
  label: string;
  score: number | null;
};

export type WhiteLabelCitedUrl = {
  url: string;
  title: string;
  sourceType: string;
  citations: number;
  sharePct: number;
  avgPosition: number | null;
  domainRank: number | null;
  bestRank: number | null;
  worstRank: number | null;
};

export type WhiteLabelTrackedPrompt = {
  prompt: string;
  visibility: number;
  visibilityDelta7d: number | null;
  type: string;
  intent: string;
};

export type WhiteLabelPromptwatchPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  projectId?: string;
  projectName?: string;
  latestVisibilityPct?: number | null;
  latestVisibilityDelta?: number | null;
  visibilityPct?: number | null;
  visibilityDelta?: number | null;
  shareOfVoicePct?: number | null;
  shareOfVoiceDelta?: number | null;
  avgPosition?: number | null;
  avgPositionDelta?: number | null;
  totalMentions?: number;
  visibilitySeries?: WhiteLabelSeriesPoint[];
  topBrands?: WhiteLabelBrandRow[];
  brandSeries?: WhiteLabelBrandSeriesPoint[];
  sentimentScore?: number | null;
  sentimentByPromptType?: WhiteLabelSentimentByType[];
  sentimentSeries?: WhiteLabelSeriesPoint[];
  citedUrls?: WhiteLabelCitedUrl[];
  trackedPrompts?: WhiteLabelTrackedPrompt[];
};

export type WhiteLabelGscTimeseriesPoint = {
  date: string;
  clicks: number;
  impressions: number;
  avgPosition: number;
};

export type WhiteLabelGscMonthRow = WhiteLabelCalendarMonth & {
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
};

export type WhiteLabelGscPayload = {
  success?: boolean;
  skipped?: true;
  reason?: string;
  error?: string;
  property?: string;
  timeseries?: WhiteLabelGscTimeseriesPoint[];
  monthly?: WhiteLabelGscMonthRow[];
  topPages?: WhiteLabelGscTopPageRow[];
  stats?: {
    currentPeriod: {
      startDate: string;
      endDate: string;
      clicks: number;
      impressions: number;
      ctr: number;
      avgPosition: number;
    };
    topKeywords?: Array<{
      query: string;
      currentRanking: number;
      previousRanking: number;
      rankingChange: number;
      currentClicks: number;
      previousClicks: number;
      clicksChange: number;
      currentImpressions: number;
      previousImpressions: number;
      impressionsChange: number;
    }>;
  };
};

export type WhiteLabelNdusLeadsPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  primary?: {
    leads: number;
    spam: number;
    by_source: Record<string, number>;
    by_form: Record<string, number>;
  };
  labels?: Record<string, string>;
};

export type WhiteLabelGa4OrganicMetrics = {
  sessions: number;
  engagedSessions: number;
  engagementRate: number;
  averageSessionDurationSec: number;
  eventsPerSession?: number;
  eventCount?: number;
  keyEvents?: number;
  activeUsers?: number;
  newUsers?: number;
  screenPageViews?: number;
};

export type WhiteLabelGscTopPageRow = {
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type WhiteLabelGa4TopPageRow = {
  page: string;
  views: number;
  users: number;
};

export type WhiteLabelGbpTotals = {
  searchImpressions: number;
  mapsImpressions: number;
  callClicks: number;
  websiteClicks: number;
  directionRequests: number;
  conversations: number;
  bookings: number;
};

export type WhiteLabelGbpDailyPoint = WhiteLabelGbpTotals & {
  date: string;
};

export type WhiteLabelGbpLocationRow = WhiteLabelGbpTotals & {
  locationId: string;
  locationTitle: string;
};

export type WhiteLabelGbpPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  totals?: WhiteLabelGbpTotals;
  daily?: WhiteLabelGbpDailyPoint[];
  locations?: WhiteLabelGbpLocationRow[];
};

export type WhiteLabelGa4DailyPoint = WhiteLabelGa4OrganicMetrics & {
  date: string;
};

export type WhiteLabelGa4MonthRow = WhiteLabelCalendarMonth & {
  sessions: number;
  engagedSessions: number;
  engagementRate: number;
  averageSessionDurationSec: number;
};

export type WhiteLabelGa4Payload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  propertyId?: string;
  channel?: string;
  totals?: WhiteLabelGa4OrganicMetrics;
  daily?: WhiteLabelGa4DailyPoint[];
  monthly?: WhiteLabelGa4MonthRow[];
  topPages?: WhiteLabelGa4TopPageRow[];
};

export type WhiteLabelLocalGridLocationSlot = {
  id: string;
  address?: string;
  label?: string;
  scanId: string;
};

export type WhiteLabelLocalGridPayload = {
  success?: true;
  skipped?: true;
  reason?: string;
  error?: string;
  /** Newest scan (legacy). */
  scan?: LocalGridScanDocument;
  /** Every saved scan, newest first (share / report Local Grid tab). */
  scans?: LocalGridScanDocument[];
  /** One share tab per workspace map (falls back to one tab per scan when absent). */
  locations?: WhiteLabelLocalGridLocationSlot[];
};

export type WhiteLabelClientReport = {
  ok: true;
  site: WhiteLabelSiteMeta;
  period: WhiteLabelPeriod;
  tab?: WhiteLabelReportTab;
  calendar?: WhiteLabelCalendarMeta;
  promptwatch?: WhiteLabelPromptwatchPayload;
  gsc?: WhiteLabelGscPayload;
  ndusLeads?: WhiteLabelNdusLeadsPayload;
  ga4?: WhiteLabelGa4Payload;
  gbp?: WhiteLabelGbpPayload;
  spend?: WhiteLabelSpendPayload;
  ppc?: WhiteLabelPpcPayload;
  ranked?: WhiteLabelRankedPayload;
  localGrid?: WhiteLabelLocalGridPayload;
  tasks?: WhiteLabelClientTask[];
  sources: {
    promptwatch?: string;
    gsc?: string;
    ndusLeads?: string;
    ga4?: string;
    gbp?: string;
    spend?: string;
    ppc?: string;
    ranked?: string;
    localGrid?: string;
  };
  fetchedAt: string;
  agencyUrl?: string;
};

export type WhiteLabelAccountCard = {
  site: WhiteLabelSiteMeta;
  visibilityPct: number | null;
  visibilityDelta: number | null;
  shareOfVoicePct: number | null;
  sentimentScore: number | null;
  organicLeads: number;
  gbpLeads: number;
  sparkline: WhiteLabelSeriesPoint[];
  clientToken: string;
  clientUrl: string;
};

export type WhiteLabelAccountsOverview = {
  ok: true;
  period: WhiteLabelPeriod;
  calendar?: WhiteLabelCalendarMeta;
  summary: {
    accountCount: number;
    avgVisibilityPct: number | null;
    totalOrganicLeads: number;
  };
  accounts: WhiteLabelAccountCard[];
  fetchedAt: string;
};

export type WhiteLabelIssueLinkResult = {
  ok: true;
  shareUrl: string;
  accountsUrl: string;
  clientSlug: string;
  siteId: string;
  siteName: string;
  siteUrl?: string;
  token: string;
  agencyToken: string;
  adsUrl: string | null;
};

export type WhiteLabelBulkShareSheetResult = {
  ok: true;
  webViewLink: string;
  fileId: string;
  rowCount: number;
  folderId?: string;
};

export type WhiteLabelApiError = {
  ok: false;
  error: string;
};
