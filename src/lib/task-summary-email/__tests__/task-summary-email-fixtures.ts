import type {
  SummaryWindow,
  WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";

const weekly: SummaryWindow = {
  startDate: "2026-11-30",
  endDate: "2026-12-06",
  priorStartDate: "2026-11-23",
  priorEndDate: "2026-11-29",
  gsc: {
    current: { clicks: 118, impressions: 5400, avgPosition: 14.2 },
    prior: { clicks: 100, impressions: 5000, avgPosition: 15.1 },
  },
  ga4: { current: { sessions: 480, keyEvents: 12 }, prior: { sessions: 500, keyEvents: 10 } },
  gbp: null,
  ai: { visibilityPct: 34, visibilityDelta: -3, shareOfVoicePct: 12, sentimentScore: 71 },
  leads: { current: { total: 9, organic: 6, gbp: 3 }, prior: null },
};

const monthly: SummaryWindow = {
  ...weekly,
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  priorStartDate: "2026-10-01",
  priorEndDate: "2026-10-31",
  gsc: {
    current: { clicks: 420, impressions: 21000, avgPosition: 14.8 },
    prior: { clicks: 400, impressions: 20000, avgPosition: 15 },
  },
  ga4: { current: { sessions: 1050, keyEvents: 28 }, prior: { sessions: 1000, keyEvents: 25 } },
  ai: null,
  leads: null,
};

/** Two clients: one with mixed channel data, one with nothing synced. */
export const METRICS_FIXTURE: WeeklySummaryMetrics = {
  ok: true,
  endDate: "2026-12-06",
  fetchedAt: "2026-12-07T00:00:00Z",
  clients: [
    { site: { id: "site-bm", name: "Blind Magic" }, weekly, monthly },
    {
      site: { id: "site-bs", name: "Blind Spot" },
      weekly: { ...weekly, gsc: null, ga4: null, gbp: null, ai: null, leads: null },
      monthly: { ...monthly, gsc: null, ga4: null },
    },
  ],
};
