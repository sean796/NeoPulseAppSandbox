import { describe, expect, it } from "vitest";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import {
  formatOverviewRevisionDateLabel,
  isOverviewRowFreshByRevisions,
  OVERVIEW_REVISIONS_FILTER_OPTIONS,
  OVERVIEW_REVISIONS_FRESH_WINDOW_MS,
  overviewRowMatchesRevisionsFilter,
  overviewRowsHaveRevisionMetadata,
  parseWpGmtTimestampMs,
} from "@/lib/overview/overview-revision-filter";

function makeRow(patch: Partial<OverviewRow> = {}): OverviewRow {
  return {
    url: "https://example.com/blog/test-post/",
    title: "Test Post",
    metaDescription: "",
    aiTitle: "",
    aiMeta: "",
    status: "idle",
    ...patch,
  };
}

describe("overview-revision-filter", () => {
  const nowMs = Date.parse("2026-12-02T18:00:00Z");

  it("exposes exact All / Stale posts / Fresh filter options", () => {
    expect(OVERVIEW_REVISIONS_FILTER_OPTIONS.map((o) => o.label)).toEqual([
      "All",
      "Stale posts",
      "Fresh",
    ]);
  });

  it("parses WordPress GMT timestamps as UTC and rejects zero/empty dates", () => {
    expect(parseWpGmtTimestampMs("2026-12-02 17:26:10")).toBe(
      Date.parse("2026-12-02T17:26:10Z"),
    );
    expect(parseWpGmtTimestampMs("2026-12-02T17:26:10")).toBe(
      Date.parse("2026-12-02T17:26:10Z"),
    );
    expect(parseWpGmtTimestampMs("0000-00-00 00:00:00")).toBeNull();
    expect(parseWpGmtTimestampMs("")).toBeNull();
  });

  it("classifies a post revised within the last 7 days as Fresh", () => {
    const row = makeRow({
      wpRevisionCount: 4,
      wpLastRevisionGmt: "2026-11-28 12:00:00",
    });
    expect(isOverviewRowFreshByRevisions(row, nowMs)).toBe(true);
    expect(overviewRowMatchesRevisionsFilter(row, "fresh", nowMs)).toBe(true);
    expect(overviewRowMatchesRevisionsFilter(row, "stale", nowMs)).toBe(false);
    expect(overviewRowMatchesRevisionsFilter(row, "all", nowMs)).toBe(true);
  });

  it("classifies a post whose last revision is older than 7 days as Stale posts", () => {
    const row = makeRow({
      wpRevisionCount: 8,
      wpLastRevisionGmt: "2026-11-20 12:00:00",
    });
    expect(isOverviewRowFreshByRevisions(row, nowMs)).toBe(false);
    expect(overviewRowMatchesRevisionsFilter(row, "stale", nowMs)).toBe(true);
    expect(overviewRowMatchesRevisionsFilter(row, "fresh", nowMs)).toBe(false);
  });

  it("classifies a post with zero WordPress revisions as Stale posts even if modified_gmt is recent", () => {
    const row = makeRow({
      wpModifiedGmt: "2026-12-02 17:00:00",
      wpRevisionCount: 0,
      wpLastRevisionGmt: "",
    });
    expect(isOverviewRowFreshByRevisions(row, nowMs)).toBe(false);
    expect(overviewRowMatchesRevisionsFilter(row, "stale", nowMs)).toBe(true);
  });

  it("does not fall back to wpModifiedGmt when real WordPress revision metadata is missing", () => {
    const modOnly = makeRow({ wpModifiedGmt: "2026-11-28T10:00:00" });
    expect(isOverviewRowFreshByRevisions(modOnly, nowMs)).toBe(false);
    expect(overviewRowsHaveRevisionMetadata([modOnly])).toBe(false);
  });

  it("detects whether cached rows contain real WordPress revision metadata", () => {
    expect(overviewRowsHaveRevisionMetadata([makeRow()])).toBe(false);
    expect(
      overviewRowsHaveRevisionMetadata([makeRow({ wpRevisionCount: 0, wpLastRevisionGmt: "" })]),
    ).toBe(true);
    expect(
      overviewRowsHaveRevisionMetadata([makeRow({ wpLastRevisionGmt: "2026-12-01 00:00:00" })]),
    ).toBe(true);
  });

  it("formats the last revision date as YYYY-MM-DD or No revisions", () => {
    expect(
      formatOverviewRevisionDateLabel(
        makeRow({ wpRevisionCount: 3, wpLastRevisionGmt: "2026-12-02 16:22:07" }),
      ),
    ).toBe("2026-12-02");
    expect(
      formatOverviewRevisionDateLabel(makeRow({ wpRevisionCount: 0, wpLastRevisionGmt: "" })),
    ).toBe("No revisions");
    expect(formatOverviewRevisionDateLabel(makeRow())).toBe("Revision…");
  });

  it("treats the exact 7-day boundary as Fresh and one second older as Stale", () => {
    const exactly30 = makeRow({
      wpRevisionCount: 1,
      wpLastRevisionGmt: new Date(nowMs - OVERVIEW_REVISIONS_FRESH_WINDOW_MS)
        .toISOString()
        .replace("T", " ")
        .replace(/\.\d{3}Z$/, ""),
    });
    const justOver30 = makeRow({
      wpRevisionCount: 1,
      wpLastRevisionGmt: new Date(nowMs - OVERVIEW_REVISIONS_FRESH_WINDOW_MS - 1000)
        .toISOString()
        .replace("T", " ")
        .replace(/\.\d{3}Z$/, ""),
    });
    expect(isOverviewRowFreshByRevisions(exactly30, nowMs)).toBe(true);
    expect(isOverviewRowFreshByRevisions(justOver30, nowMs)).toBe(false);
  });
});
