import { beforeEach, describe, expect, it } from "vitest";
import {
  GA4_GSC_CHANNEL_SOURCE_PROMPT,
  HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT,
  readLatestCachedReportingOverviewBrief,
  updateCachedSiteMeetingNotes,
  writeCachedReportingOverviewBrief,
  type ClientMeetingNotes,
  type ReportingOverviewBrief,
} from "@/lib/reporting/reporting-overview-brief";
import {
  buildSiteHighlightsCategoryFocusPrompt,
  buildSiteHighlightsMetricsJson,
  HighlightRowNotesSchema,
  highlightRefreshParseError,
  keepPinnedHighlightLines,
  mergePinnedMeetingNotes,
  normalizeHighlightCategoryFocus,
  refreshSiteHighlights,
  toggleHighlightCategoryFocus,
} from "@/lib/reporting/reporting-site-highlights";
import { baselineClientCards } from "@/lib/task-summary-email/task-summary-email-metrics";
import { z } from "zod";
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

const SAMPLE_BRIEF: ReportingOverviewBrief = {
  headline: "Portfolio organic sessions and AI visibility trended up this period.",
  notes: [
    "Portfolio organic sessions and AI visibility trended up this period.",
    "Blind Magic climbed this period.",
    "Align leads on expanding commercial blind pages.",
  ],
  highlights: ["Blind Magic: Monthly GA4 sessions climbed."],
  warnings: [],
  immediateActions: ["Blind Magic: Expand top-performing commercial blind pages."],
  recommendations: ["Prioritize AI visibility on warming accounts."],
  siteCallouts: [
    {
      siteId: "site-1",
      fixes: [
        { title: "Rewrite title and meta on top impression pages", route: "neo_mcp" },
        { title: "Expand local service-area pages with FAQ blocks", route: "creator_studio" },
      ],
      meetingNotes: {
        executiveSummary: "Blind Magic sessions held this month.",
        siteHighlights: [
          "Last 7 days, search clicks rose from 180 to 200.",
          "Monthly sessions stayed ahead of the prior month.",
          "AI visibility stayed at 42.5 percent.",
        ],
        workAndTasks: ["Rewrote titles on the commercial pages.", "Added FAQ blocks on the service pages."],
        nextMonthFocus: ["Refresh the homepage title.", "Expand the commercial blinds page."],
      },
    },
  ],
};

const NEXT_NOTES: ClientMeetingNotes = {
  executiveSummary: "Blind Magic search clicks moved while sessions held.",
  siteHighlights: [
    "Last 7 days, search clicks rose from 180 to 200.",
    "Organic impressions carried the monthly click gain.",
    "Business Profile calls stayed the local lead signal.",
  ],
  workAndTasks: ["Rewrote titles on the commercial pages.", "Added FAQ blocks on the service pages."],
  nextMonthFocus: ["Tighten the product page titles.", "Add internal links into the homepage."],
};

function sampleMetrics(): WeeklySummaryMetrics {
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
            current: { sessions: 1200, keyEvents: 45 },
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

describe("reporting site highlights", () => {
  beforeEach(() => {
    const mem = createMemoryLocalStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = mem;
    (globalThis as unknown as { window: unknown }).window = { localStorage: mem };
    writeCachedReportingOverviewBrief({
      version: 10,
      fingerprint: "v10-test",
      generatedAt: "2026-12-09T12:00:00.000Z",
      brief: SAMPLE_BRIEF,
    });
  });

  it("asks the decision model to judge every highlight and focus line", () => {
    expect(HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT).toContain("every siteHighlights line");
    expect(HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT).toContain("every nextMonthFocus line");
    expect(HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT).toContain("worth showing and meaningful");
    expect(GA4_GSC_CHANNEL_SOURCE_PROMPT).toContain("GA4 sessions");
    expect(GA4_GSC_CHANNEL_SOURCE_PROMPT).toContain("GSC clicks");
    expect(GA4_GSC_CHANNEL_SOURCE_PROMPT).toContain("Never write a bare clicks");
  });

  it("requires category focus on every highlight and focus line when categories are selected", () => {
    expect(normalizeHighlightCategoryFocus([])).toEqual(["all"]);
    expect(toggleHighlightCategoryFocus(["all"], "gsc")).toEqual(["gsc"]);
    expect(toggleHighlightCategoryFocus(["gsc"], "all")).toEqual(["all"]);
    expect(toggleHighlightCategoryFocus(["gsc"], "ai")).toEqual(["ai", "gsc"]);
    const allPrompt = buildSiteHighlightsCategoryFocusPrompt(["all"]);
    expect(allPrompt).toContain("Category focus: All");
    expect(allPrompt).toContain("mixed strongest-evidence rule");
    expect(allPrompt).toContain("multimedia");
    expect(allPrompt).toContain("schema");
    const selectedPrompt = buildSiteHighlightsCategoryFocusPrompt(["gsc", "ai"]);
    expect(selectedPrompt).toContain("Category focus: AI, GSC");
    expect(selectedPrompt).toContain("Every siteHighlights and nextMonthFocus line must stay on these categories only");
    expect(selectedPrompt).toContain("EVIDENCE WORTH");
    expect(selectedPrompt).toContain("CHANNEL SOURCE");
    expect(selectedPrompt).toContain("GA4 sessions vs GSC clicks");
    expect(selectedPrompt).toContain("CATEGORY GOAL: think why");
    expect(selectedPrompt).toContain("Matching a label to a number is not enough");
    expect(selectedPrompt).toContain("Do not hardcode a general insight");
    expect(selectedPrompt).toContain("Write the specific observation from this packet");
    const workPrompt = buildSiteHighlightsCategoryFocusPrompt(["schema", "multimedia"]);
    expect(workPrompt).toContain("Category focus: Multimedia, Schema");
    expect(workPrompt).toContain("this client's own on-site videos");
    expect(workPrompt).toContain("FAQ, Product, Article, HowTo, or VideoObject");
    expect(workPrompt).toContain("Never invent video views");
    expect(workPrompt).toContain("Never invent schema coverage");
    expect(workPrompt).toContain("this listed media fact, on this listed page");
    expect(workPrompt).toContain("this listed schema type on this listed page");
    expect(workPrompt).toContain("Do not write sitewide last-7-days clicks, GBP calls, AI visibility, or total GA4 sessions");
    expect(workPrompt).toContain("The client metrics JSON is identity and period only");
    expect(workPrompt).toContain("Keep every line at most 96 characters");
    expect(workPrompt).toContain("this listed schema type on this listed page produced this listed GSC or GA4 result");
    expect(workPrompt).toContain("Matching FAQPage or VideoObject to a click count is not enough");
    expect(workPrompt).toContain("do not recommend a schema type the packet did not already show on that page");
    expect(workPrompt).toContain("this listed media fact, on this listed page, produced this listed GSC or GA4 result");
    expect(workPrompt).toContain("Matching a video or gallery label to a traffic number is not enough");
  });

  it("sends identity metrics only when Schema or Multimedia is selected", () => {
    const metrics = sampleMetrics();
    const card = baselineClientCards(metrics)[0]!;
    const raw = metrics.clients[0];
    const schemaPacket = JSON.parse(buildSiteHighlightsMetricsJson(card, raw, ["schema"])) as Record<
      string,
      unknown
    >;
    expect(schemaPacket).toEqual({
      siteId: "site-1",
      name: "Blind Magic",
      season: card.metrics.seasonLabel,
      month: card.metrics.monthLabel,
      priorMonth: card.metrics.priorMonthLabel,
    });
    expect(schemaPacket.gsc).toBeUndefined();
    expect(schemaPacket.gbp).toBeUndefined();
    expect(schemaPacket.ai).toBeUndefined();
    const allPacket = JSON.parse(buildSiteHighlightsMetricsJson(card, raw, ["all"])) as Record<string, unknown>;
    expect(allPacket.gsc).toBeTruthy();
  });

  it("turns a 96 character schema failure into a clear highlight error", () => {
    const parsed = HighlightRowNotesSchema.safeParse({
      ...NEXT_NOTES,
      siteHighlights: [
        NEXT_NOTES.siteHighlights[0],
        "Monitor post-rollout search performance following the November 2026 core update and ranking shifts.",
        NEXT_NOTES.siteHighlights[2],
      ],
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(highlightRefreshParseError(parsed.error).message).toBe(
      "A highlight line was longer than 96 characters.",
    );
    expect(highlightRefreshParseError(new z.ZodError([])).message).toBe(
      "Highlight refresh returned notes that did not match the required shape.",
    );
  });

  it("fails fast when refreshSiteHighlights is called with an unknown siteId", async () => {
    await expect(
      refreshSiteHighlights({
        metrics: sampleMetrics(),
        siteId: "missing-site",
      }),
    ).rejects.toThrow("Site missing-site not found in reporting metrics.");
  });

  it("writes new meeting notes into the cached brief the client report reads", () => {
    updateCachedSiteMeetingNotes("site-1", NEXT_NOTES, "2026-12-12T12:00:00.000Z");
    const cached = readLatestCachedReportingOverviewBrief();
    expect(cached?.generatedAt).toBe("2026-12-12T12:00:00.000Z");
    expect(cached?.brief.siteCallouts[0]?.meetingNotes).toEqual(NEXT_NOTES);
  });

  it("caches site highlights when no portfolio brief is stored yet", () => {
    localStorage.clear();
    updateCachedSiteMeetingNotes("site-1", NEXT_NOTES, "2026-12-12T12:00:00.000Z", {
      siteName: "Blind Magic",
      fingerprint: "v10-site-only",
    });
    const cached = readLatestCachedReportingOverviewBrief();
    expect(cached?.fingerprint).toBe("v10-site-only");
    expect(cached?.brief.headline).toBe("Blind Magic highlights");
    expect(cached?.brief.siteCallouts).toHaveLength(1);
    expect(cached?.brief.siteCallouts[0]?.fixes).toEqual([]);
    expect(cached?.brief.siteCallouts[0]?.meetingNotes).toEqual(NEXT_NOTES);
  });

  it("keeps a pinned highlight in front of the refreshed lines", () => {
    const merged = keepPinnedHighlightLines(
      ["Monthly sessions stayed ahead of the prior month.", "AI visibility stayed at 42.5 percent."],
      ["Organic impressions carried the monthly click gain.", "Business Profile calls stayed the local lead signal."],
      ["AI visibility stayed at 42.5 percent."],
      2,
      3,
    );
    expect(merged[0]).toBe("AI visibility stayed at 42.5 percent.");
    expect(merged).toContain("Organic impressions carried the monthly click gain.");
    expect(merged).not.toContain("Monthly sessions stayed ahead of the prior month.");
  });

  it("rejects a refreshed highlight line that would clip the row", () => {
    const longLine = "Monitor post-rollout search performance following the November 2026 core update and ranking shifts.";
    expect(longLine.length).toBeGreaterThan(96);
    const parsed = HighlightRowNotesSchema.safeParse({
      ...NEXT_NOTES,
      siteHighlights: [NEXT_NOTES.siteHighlights[0], longLine, NEXT_NOTES.siteHighlights[2]],
    });
    expect(parsed.success).toBe(false);
    expect(HighlightRowNotesSchema.safeParse(NEXT_NOTES).success).toBe(true);
  });

  it("writes pinned meeting-note lines back into the refreshed brief", () => {
    const merged = mergePinnedMeetingNotes(
      SAMPLE_BRIEF.siteCallouts[0]!.meetingNotes!,
      NEXT_NOTES,
      ["AI visibility stayed at 42.5 percent.", "Refresh the homepage title."],
    );
    expect(merged.siteHighlights[0]).toBe("AI visibility stayed at 42.5 percent.");
    expect(merged.nextMonthFocus[0]).toBe("Refresh the homepage title.");
  });
});
