import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/reporting/reporting-overview-share-api", () => ({
  persistReportingOverviewBrief: async () => ({ ok: true }),
}));
import {
  computeReportingMetricsFingerprint,
  readCachedReportingOverviewBrief,
  readCustomPriorityFixesBySite,
  readPriorityFixTitleOverrides,
  writeCustomPriorityFixesBySite,
  writePriorityFixTitleOverrides,
  refreshSitePriorityFixes,
  OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT,
  ReportingOverviewBriefSchema,
  SitePriorityFixesSchema,
  dismissOnePriorityFixTitle,
  takeUndismissedPriorityFixes,
  updateCachedSitePriorityFixes,
  writeCachedReportingOverviewBrief,
  type PriorityFix,
  type ReportingOverviewBrief,
} from "@/lib/reporting/reporting-overview-brief";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function sampleMetrics(sessions = 1200): WeeklySummaryMetrics {
  return {
    ok: true,
    endDate: "2026-12-08",
    fetchedAt: "2026-12-09T12:00:00.000Z",
    clients: [
      {
        site: {
          id: "site-1",
          name: "Blind Magic",
          siteUrl: "https://blindmagic.com",
          slug: "blind-magic",
        },
        warmingPhase: false,
        weekly: {
          startDate: "2026-12-02",
          endDate: "2026-12-08",
          priorStartDate: "2026-11-25",
          priorEndDate: "2026-12-01",
          gsc: { current: { clicks: 200, impressions: 5000, avgPosition: 8.2 }, prior: null },
          ga4: { current: { sessions: 300, keyEvents: 12 }, prior: null },
          gbp: null,
          ai: { visibilityPct: 42.5, visibilityDelta: 3.2, shareOfVoicePct: 28.0 },
          leads: null,
        },
        monthly: {
          startDate: "2026-11-01",
          endDate: "2026-11-30",
          priorStartDate: "2026-10-01",
          priorEndDate: "2026-10-31",
          comparison: "mom",
          gsc: { current: { clicks: 800, impressions: 20000, avgPosition: 8.5 }, prior: null },
          ga4: {
            current: { sessions, keyEvents: 45 },
            prior: { sessions: 1000, keyEvents: 38 },
          },
          gbp: null,
          ai: { visibilityPct: 42.5, visibilityDelta: 3.2, shareOfVoicePct: 28.0 },
          leads: null,
        },
      },
    ],
  };
}

const SAMPLE_BRIEF: ReportingOverviewBrief = {
  headline: "Portfolio organic sessions and AI visibility trended up this period.",
  notes: [
    "Portfolio organic sessions and AI visibility trended up this period.",
    "Blind Magic climbed 20% MoM to 1,200 sessions with 42.5% AI visibility.",
    "Align leads on expanding commercial blind pages and tracking warming accounts.",
  ],
  highlights: ["Blind Magic: Monthly GA4 sessions climbed 20% to 1,200."],
  warnings: [],
  immediateActions: ["Blind Magic: Expand top-performing commercial blind pages."],
  recommendations: ["Prioritize AI visibility tracking on warming accounts."],
  siteCallouts: [
    {
      siteId: "site-1",
      fixes: [
        {
          title: "Rewrite title and meta on top impression pages",
          route: "neo_mcp",
        },
        {
          title: "Expand local service-area pages with FAQ blocks",
          route: "creator_studio",
        },
      ],
    },
  ],
};

describe("reporting-overview-brief", () => {
  beforeEach(() => {
    const mem = createMemoryLocalStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = mem;
    (globalThis as unknown as { window: unknown }).window = { localStorage: mem };
  });

  it("produces a stable fingerprint for identical metrics and changes when metrics change", () => {
    const fp1 = computeReportingMetricsFingerprint(sampleMetrics(1200));
    const fp2 = computeReportingMetricsFingerprint(sampleMetrics(1200));
    const fp3 = computeReportingMetricsFingerprint(sampleMetrics(1350));
    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fp3);
  });

  it("returns cached brief only when the fingerprint matches", () => {
    const fp = computeReportingMetricsFingerprint(sampleMetrics(1200));
    writeCachedReportingOverviewBrief({
      version: 10,
      fingerprint: fp,
      generatedAt: "2026-12-09T12:05:00.000Z",
      brief: SAMPLE_BRIEF,
    });

    const hit = readCachedReportingOverviewBrief(fp);
    expect(hit?.brief.headline).toBe(SAMPLE_BRIEF.headline);

    const miss = readCachedReportingOverviewBrief(
      computeReportingMetricsFingerprint(sampleMetrics(1500)),
    );
    expect(miss).toBeNull();
  });

  it("asks the decision model to judge every optimization action recommendation", () => {
    expect(OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT).toContain("every immediateActions line");
    expect(OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT).toContain("every recommendations line");
    expect(OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT).toContain("every Priority Fix title");
    expect(OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT).toContain("worth acting on and meaningful");
  });

  it("validates brief shape with ReportingOverviewBriefSchema", () => {
    expect(ReportingOverviewBriefSchema.safeParse(SAMPLE_BRIEF).success).toBe(true);
    expect(ReportingOverviewBriefSchema.safeParse({ headline: "" }).success).toBe(false);
  });

  it("validates single-site fixes with SitePriorityFixesSchema", () => {
    expect(
      SitePriorityFixesSchema.safeParse({
        fixes: [
          { title: "Add FAQ schema to motorized shades pages", route: "neo_mcp" },
          { title: "Publish roller vs cellular shade guide", route: "creator_studio" },
        ],
      }).success,
    ).toBe(true);
    expect(
      SitePriorityFixesSchema.safeParse({
        fixes: [{ title: "Only one fix", route: "neo_mcp" }],
      }).success,
    ).toBe(false);
  });

  it("updates only the target site fixes in the cached brief", () => {
    const metrics = sampleMetrics(1200);
    const fp = computeReportingMetricsFingerprint(metrics);
    const otherFixes: PriorityFix[] = [
      { title: "Keep other site fix one", route: "neo_mcp" },
      { title: "Keep other site fix two", route: "creator_studio" },
    ];
    writeCachedReportingOverviewBrief({
      version: 10,
      fingerprint: fp,
      generatedAt: "2026-12-09T12:05:00.000Z",
      brief: {
        ...SAMPLE_BRIEF,
        siteCallouts: [...SAMPLE_BRIEF.siteCallouts, { siteId: "site-2", fixes: otherFixes }],
      },
    });

    const freshFixes: PriorityFix[] = [
      { title: "Add Product schema to shutter product pages", route: "neo_mcp" },
      { title: "Publish Calgary consultation buying guide", route: "creator_studio" },
      { title: "Tighten H1 tags on commercial blinds pages", route: "neo_mcp" },
    ];
    updateCachedSitePriorityFixes(metrics, "site-1", freshFixes, "2026-12-09T13:00:00.000Z");

    const updated = readCachedReportingOverviewBrief(fp);
    expect(updated?.generatedAt).toBe("2026-12-09T13:00:00.000Z");
    expect(updated?.brief.siteCallouts.find((c) => c.siteId === "site-1")?.fixes).toEqual(freshFixes);
    expect(updated?.brief.siteCallouts.find((c) => c.siteId === "site-2")?.fixes).toEqual(otherFixes);
  });

  it("stores custom priority fixes without generating a plan", () => {
    writeCustomPriorityFixesBySite({
      "site-1": [{ title: "Rewrite Cochrane page for local map clicks", route: "neo_mcp" }],
    });
    expect(readCustomPriorityFixesBySite()["site-1"]).toEqual([
      { title: "Rewrite Cochrane page for local map clicks", route: "neo_mcp" },
    ]);
  });

  it("keeps a renamed generated fix title keyed to the original brief title", () => {
    writePriorityFixTitleOverrides({
      "site-1": [
        {
          from: "Rewrite title and meta on top impression pages",
          title: "Rewrite titles on Blinds Repair pages for CTR",
        },
      ],
    });
    expect(readPriorityFixTitleOverrides()["site-1"]).toEqual([
      {
        from: "Rewrite title and meta on top impression pages",
        title: "Rewrite titles on Blinds Repair pages for CTR",
      },
    ]);
  });

  it("hides one duplicate priority fix and leaves the other copy", () => {
    const title = "Add comparison tables to Duette and Silhouette pages for AI share";
    const fixes = [{ title }, { title }, { title: "Rewrite the homepage title to lift CTR" }];
    const afterOneDelete = takeUndismissedPriorityFixes(
      fixes,
      dismissOnePriorityFixTitle([], title),
      (fix) => fix.title,
    );
    expect(afterOneDelete.map((fix) => fix.title)).toEqual([
      title,
      "Rewrite the homepage title to lift CTR",
    ]);
    const afterBothDeletes = takeUndismissedPriorityFixes(
      fixes,
      dismissOnePriorityFixTitle(dismissOnePriorityFixTitle([], title), title),
      (fix) => fix.title,
    );
    expect(afterBothDeletes.map((fix) => fix.title)).toEqual([
      "Rewrite the homepage title to lift CTR",
    ]);
  });

  it("fails fast when refreshSitePriorityFixes is called with an unknown siteId", async () => {
    await expect(
      refreshSitePriorityFixes({
        metrics: sampleMetrics(1200),
        siteId: "missing-site",
      }),
    ).rejects.toThrow("Site missing-site not found in reporting metrics.");
  });
});
