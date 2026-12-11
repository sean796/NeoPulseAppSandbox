import { describe, expect, it } from "vitest";
import {
  boundsFromDailyRows,
  DAILY_SYNC_SOURCES,
  mergeDailyRows,
  mergeLocalGridIndex,
  mergeMonthlySummaryRows,
  omitUnusableSnapshotSections,
  preferPromptwatchSnapshot,
  preferWiderSnapshot,
  runDailyHubSync,
} from "../daily-sync-merge.mjs";

describe("mergeDailyRows", () => {
  it("preserves older dates and upserts matching dates from fresh", () => {
    const existing = [
      { date: "2026-11-28", visibility: 10 },
      { date: "2026-11-29", visibility: 11 },
      { date: "2026-11-30", visibility: 12 },
    ];
    const fresh = [
      { date: "2026-11-30", visibility: 99 },
      { date: "2026-12-01", visibility: 20 },
      { date: "2026-12-02", visibility: 21 },
    ];
    const merged = mergeDailyRows(existing, fresh);
    expect(merged.map((r) => r.date)).toEqual([
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    expect(merged.find((r) => r.date === "2026-11-30")?.visibility).toBe(99);
    expect(merged.find((r) => r.date === "2026-11-28")?.visibility).toBe(10);
  });
});

describe("mergeMonthlySummaryRows", () => {
  it("keeps prior months and overlays fresh fields", () => {
    const existing = [
      { month: "2026-10", ga4: { sessions: 1 }, ndus: { leads: 5 } },
      { month: "2026-11", ga4: { sessions: 2 }, ndus: { leads: 6 } },
    ];
    const fresh = [
      { month: "2026-11", ga4: { sessions: 22 }, gsc: { clicks: 9 } },
      { month: "2026-12", ga4: { sessions: 3 }, ndus: { leads: 7 } },
    ];
    const merged = mergeMonthlySummaryRows(existing, fresh);
    expect(merged.map((r) => r.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(merged.find((r) => r.month === "2026-10")?.ndus).toEqual({ leads: 5 });
    expect(merged.find((r) => r.month === "2026-11")?.ga4).toEqual({ sessions: 22 });
    expect(merged.find((r) => r.month === "2026-11")?.ndus).toEqual({ leads: 6 });
    expect(merged.find((r) => r.month === "2026-11")?.gsc).toEqual({ clicks: 9 });
  });
});

describe("preferPromptwatchSnapshot", () => {
  it("keeps existing success snapshot when fresh is skipped", () => {
    const existing = { success: true, skipped: false, citedUrls: [{ url: "https://a.test" }] };
    const fresh = { success: false, skipped: true, reason: "empty", error: "" };
    expect(preferPromptwatchSnapshot(existing, fresh)).toEqual(existing);
  });

  it("uses fresh success snapshot when available", () => {
    const existing = { success: true, skipped: false, citedUrls: [{ url: "https://old.test" }] };
    const fresh = { success: true, skipped: false, citedUrls: [{ url: "https://new.test" }] };
    expect(preferPromptwatchSnapshot(existing, fresh)).toEqual(fresh);
  });
});

describe("omitUnusableSnapshotSections", () => {
  it("drops skipped warehouse sections and keeps successful ones", () => {
    const snap = {
      period: { startDate: "2026-12-03", endDate: "2026-12-09" },
      sources: { promptwatch: "skipped", gsc: "ok", ga4: "skipped" },
      promptwatch: { skipped: true, success: false, error: "No PromptWatch rows in the warehouse for this period." },
      ga4: { skipped: true, error: "No GA4 rows in the warehouse for this period." },
      gsc: { success: true, stats: { clicks: 4 } },
    };
    const out = omitUnusableSnapshotSections(snap);
    expect(out.promptwatch).toBeUndefined();
    expect(out.ga4).toBeUndefined();
    expect(out.sources.promptwatch).toBeUndefined();
    expect(out.sources.ga4).toBeUndefined();
    expect(out.gsc).toEqual({ success: true, stats: { clicks: 4 } });
    expect(out.sources.gsc).toBe("ok");
    expect(out.period).toEqual(snap.period);
  });
});

describe("preferWiderSnapshot", () => {
  it("keeps existing wider period when fresh is a short scratch window", () => {
    const existing = {
      period: { startDate: "2026-11-03", endDate: "2026-12-02" },
      ok: true,
    };
    const fresh = {
      period: { startDate: "2026-11-29", endDate: "2026-12-02" },
      ok: true,
    };
    expect(preferWiderSnapshot(existing, fresh, 30)).toEqual(existing);
  });
});

describe("mergeLocalGridIndex", () => {
  it("unions scans by scanId with fresh winning", () => {
    const existing = { scans: [{ scanId: "a", label: "old-a" }, { scanId: "b", label: "b" }] };
    const fresh = { scans: [{ scanId: "a", label: "new-a" }, { scanId: "c", label: "c" }] };
    const merged = mergeLocalGridIndex(existing, fresh);
    const byId = Object.fromEntries(merged.scans.map((s) => [s.scanId, s.label]));
    expect(byId).toEqual({ a: "new-a", b: "b", c: "c" });
  });
});

describe("boundsFromDailyRows", () => {
  it("returns union min/max across series", () => {
    expect(
      boundsFromDailyRows(
        [{ date: "2026-11-01" }, { date: "2026-11-15" }],
        [{ date: "2026-12-02" }],
      ),
    ).toEqual({ minDate: "2026-11-01", maxDate: "2026-12-02" });
  });
});

describe("runDailyHubSync", () => {
  it("syncs every source for every site and throws on error status", async () => {
    const calls = [];
    const hub = {
      async getSyncStatus() {
        return {
          sites: [
            { siteId: "wp-1", name: "In the Shade", slug: "in-the-shade" },
          ],
        };
      },
      async syncSiteSource(params) {
        calls.push(params);
        if (params.source === "promptwatch") {
          return { ok: false, status: "error", message: "pw down", rows: 0 };
        }
        return { ok: true, status: "ok", rows: 1 };
      },
    };

    await expect(runDailyHubSync(hub, { log: () => {} })).rejects.toThrow(/pw down|promptwatch/);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]).toMatchObject({ siteId: "wp-1", mode: "daily" });
    expect(DAILY_SYNC_SOURCES).toContain("promptwatch");
  });

  it("completes when all sources return ok", async () => {
    const calls = [];
    const hub = {
      async getSyncStatus() {
        return { sites: [{ siteId: "wp-1", name: "Test", slug: "test" }] };
      },
      async syncSiteSource(params) {
        calls.push(params);
        return { ok: true, status: "ok", rows: 2 };
      },
    };
    const result = await runDailyHubSync(hub, { log: () => {} });
    expect(result.siteCount).toBe(1);
    expect(calls).toHaveLength(DAILY_SYNC_SOURCES.length);
    expect(calls.every((c) => c.mode === "daily")).toBe(true);
  });
});
