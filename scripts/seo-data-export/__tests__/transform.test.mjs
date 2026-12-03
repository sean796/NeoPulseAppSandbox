import { describe, expect, it } from "vitest";
import {
  assertNoSecretsInFiles,
  buildClientSummaryMd,
  clientSlugFromName,
  listMonthsInclusive,
  mergeMonthlySummaries,
  resolvePresetRange,
  rollupGa4Monthly,
  rollupGscMonthly,
  sanitizeProfile,
  stripDataImageUrls,
  stripFetchedAt,
  toJsonl,
} from "../transform.mjs";

describe("sanitizeProfile", () => {
  it("keeps allowlisted fields only and derives domain", () => {
    const profile = sanitizeProfile(
      {
        id: "abc",
        name: "Blind Magic",
        siteUrl: "https://www.blindmagic.com/",
        ga4PropertyId: "123",
        appPassword: "secret-should-drop",
        promptWatchApiKey: "pw-secret",
        enabled: true,
      },
      "blind-magic",
    );
    expect(profile.slug).toBe("blind-magic");
    expect(profile.domain).toBe("blindmagic.com");
    expect(profile.ga4PropertyId).toBe("123");
    expect(profile.appPassword).toBeUndefined();
    expect(profile.promptWatchApiKey).toBeUndefined();
  });
});

describe("stripFetchedAt", () => {
  it("removes volatile fetchedAt and keyHint recursively", () => {
    const out = stripFetchedAt({
      fetchedAt: "2026-01-01T00:00:00Z",
      ok: true,
      nested: { fetchedAt: "x", keep: 1 },
      list: [{ fetchedAt: "y", a: 1 }],
      spend: { configured: true, keyHint: "sk-or-v1-xxxx" },
    });
    expect(out).toEqual({
      ok: true,
      nested: { keep: 1 },
      list: [{ a: 1 }],
      spend: { configured: true },
    });
  });
});

describe("secret guard", () => {
  it("passes clean files", () => {
    expect(() =>
      assertNoSecretsInFiles(
        new Map([
          ["profile.json", '{"id":"1","name":"X"}'],
          ["SUMMARY.md", "# X\n"],
        ]),
      ),
    ).not.toThrow();
  });

  it("fails on forbidden key names in JSON values", () => {
    expect(() =>
      assertNoSecretsInFiles(new Map([["bad.json", '{"appPassword":"x"}']])),
    ).toThrow(/appPassword/);
  });

  it("ignores exporter source that names forbidden keys", () => {
    expect(() =>
      assertNoSecretsInFiles(
        new Map([[".sync/transform.mjs", 'export const FORBIDDEN = ["appPassword","gho_"]']]),
      ),
    ).not.toThrow();
  });

  it("fails on token prefixes in text files", () => {
    expect(() =>
      assertNoSecretsInFiles(new Map([["leak.txt", "token gho_abcdef123"]])),
    ).toThrow(/gho_/);
  });
});

describe("jsonl sorting", () => {
  it("sorts rows by key and emits trailing newline", () => {
    const text = toJsonl(
      [
        { date: "2026-02-02", sessions: 2 },
        { date: "2026-02-01", sessions: 1 },
      ],
      (r) => r.date,
    );
    expect(text).toBe(
      '{"date":"2026-02-01","sessions":1}\n{"date":"2026-02-02","sessions":2}\n',
    );
  });

  it("returns empty string for empty rows", () => {
    expect(toJsonl([], (r) => r.date)).toBe("");
  });
});

describe("monthly rollups", () => {
  it("rolls GA4 and GSC then merges with NDUS", () => {
    const ga4 = rollupGa4Monthly([
      {
        date: "2026-01-01",
        sessions: 10,
        engagedSessions: 5,
        engagementRate: 0.5,
        averageSessionDurationSec: 20,
        eventCount: 3,
        keyEvents: 1,
      },
      {
        date: "2026-01-02",
        sessions: 10,
        engagedSessions: 5,
        engagementRate: 0.5,
        averageSessionDurationSec: 40,
        eventCount: 7,
        keyEvents: 1,
      },
      {
        date: "2026-02-01",
        sessions: 5,
        engagedSessions: 2,
        engagementRate: 0.4,
        averageSessionDurationSec: 10,
        eventCount: 1,
        keyEvents: 0,
      },
    ]);
    const gsc = rollupGscMonthly([
      { date: "2026-01-01", clicks: 2, impressions: 100, avgPosition: 5 },
      { date: "2026-01-02", clicks: 3, impressions: 100, avgPosition: 7 },
    ]);
    const merged = mergeMonthlySummaries(ga4, gsc, [
      { month: "2026-01", ndus: { organicLeads: 4, gbpLeads: 1, spam: 0, leads: 5, byForm: {} } },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].month).toBe("2026-01");
    expect(merged[0].ga4.sessions).toBe(20);
    expect(merged[0].gsc.clicks).toBe(5);
    expect(merged[0].ndus.organicLeads).toBe(4);
    expect(merged[1].month).toBe("2026-02");
    expect(merged[1].ga4.sessions).toBe(5);
  });

  it("handles empty sources", () => {
    expect(rollupGa4Monthly([])).toEqual([]);
    expect(rollupGscMonthly(undefined)).toEqual([]);
    expect(mergeMonthlySummaries([], [], [])).toEqual([]);
  });
});

describe("resolvePresetRange", () => {
  it("resolves last_30 / last_90 / last_12_months against a fixed yesterday", () => {
    expect(resolvePresetRange("last_30", "2026-11-30")).toEqual({
      preset: "last_30",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    expect(resolvePresetRange("last_90", "2026-11-30")).toEqual({
      preset: "last_90",
      startDate: "2026-09-02",
      endDate: "2026-11-30",
    });
    expect(resolvePresetRange("last_12_months", "2026-11-30").startDate).toBe("2025-12-01");
  });
});

describe("listMonthsInclusive", () => {
  it("lists clipped calendar months", () => {
    const months = listMonthsInclusive("2026-01-15", "2026-03-10");
    expect(months.map((m) => m.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(months[0].startDate).toBe("2026-01-15");
    expect(months[0].endDate).toBe("2026-01-31");
    expect(months[2].endDate).toBe("2026-03-10");
  });

  it("returns empty when inverted", () => {
    expect(listMonthsInclusive("2026-03-01", "2026-01-01")).toEqual([]);
  });
});

describe("stripDataImageUrls", () => {
  it("nulls data-image strings", () => {
    expect(stripDataImageUrls({ map: "data:image/png;base64,abc", keep: "https://x" })).toEqual({
      map: null,
      keep: "https://x",
    });
  });
});

describe("clientSlugFromName", () => {
  it("slugifies names", () => {
    expect(clientSlugFromName("Blind Magic")).toBe("blind-magic");
    expect(clientSlugFromName("")).toBe("client");
  });
});

describe("buildClientSummaryMd", () => {
  it("renders empty warehouse and empty local grid without throwing", () => {
    const md = buildClientSummaryMd({
      profile: { name: "Test Co", slug: "test-co", siteUrl: "https://test.co", domain: "test.co" },
      snap30: {
        ga4: { skipped: true, error: "empty" },
        gsc: { skipped: true, error: "empty" },
        ndusLeads: { skipped: true, error: "empty" },
        promptwatch: { skipped: true, error: "empty" },
      },
      snap90: null,
      snap12: null,
      localGridIndex: { scans: [] },
      calendarBounds: { minDate: null, maxDate: null },
    });
    expect(md).toContain("# Test Co");
    expect(md).toContain("No saved scans");
    expect(md).toContain("GA4 organic: empty");
  });
});
