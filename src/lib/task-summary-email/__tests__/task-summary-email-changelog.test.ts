import { describe, expect, it } from "vitest";
import type { ChangelogEntry } from "@/lib/changelog/changelog-api";
import { selectChangelogEntriesForSummary } from "@/lib/task-summary-email/task-summary-email-changelog";

function entry(partial: Partial<ChangelogEntry> & Pick<ChangelogEntry, "id" | "date" | "title">): ChangelogEntry {
  const date = partial.date;
  return {
    commitCount: 3,
    rangeFrom: date,
    rangeTo: date,
    sections: [{ heading: "Manager", items: ["Shipped something useful."] }],
    highlights: ["Highlight one"],
    summary: "Summary line",
    ...partial,
  };
}

describe("selectChangelogEntriesForSummary", () => {
  it("prefers entries inside the weekly range", () => {
    const picked = selectChangelogEntriesForSummary(
      [
        entry({ id: "old", date: "2026-04-01", title: "Old" }),
        entry({ id: "week", date: "2026-04-25", title: "This week" }),
        entry({ id: "newer", date: "2026-05-10", title: "Too new" }),
      ],
      "2026-04-22",
      "2026-04-28",
    );
    expect(picked).toHaveLength(1);
    expect(picked[0]?.id).toBe("week");
    expect(picked[0]?.title).toBe("This week");
  });

  it("falls back to the newest entry when none overlap the range", () => {
    const picked = selectChangelogEntriesForSummary(
      [
        entry({ id: "a", date: "2026-03-01", title: "March" }),
        entry({ id: "b", date: "2026-04-01", title: "April" }),
      ],
      "2026-11-25",
      "2026-12-01",
    );
    expect(picked).toHaveLength(1);
    expect(picked[0]?.id).toBe("b");
  });

  it("uses a post-week changelog when git summary was published after rangeEnd", () => {
    const picked = selectChangelogEntriesForSummary(
      [
        entry({
          id: "in-week",
          date: "2026-12-01",
          createdAt: "2026-12-01T18:00:00Z",
          title: "Per-client OpenRouter keys and Reporting Hub Spend",
        }),
        entry({
          id: "after-week",
          date: "2026-12-07",
          rangeFrom: "2026-12-01",
          rangeTo: "2026-12-07",
          createdAt: "2026-12-07T12:00:00Z",
          title: "Meeting import, Hunter Douglas skills, and real task deletes",
        }),
      ],
      "2026-11-25",
      "2026-12-01",
    );
    expect(picked).toHaveLength(1);
    expect(picked[0]?.id).toBe("after-week");
  });

  it("returns only the single newest entry when multiple entries fall in the same week", () => {
    const picked = selectChangelogEntriesForSummary(
      [
        entry({
          id: "older-same-day",
          date: "2026-12-01",
          createdAt: "2026-12-01T10:00:00Z",
          title: "Tasks Gallery, weekly Summary email, and White Label months",
        }),
        entry({
          id: "newer-same-day",
          date: "2026-12-01",
          createdAt: "2026-12-01T18:00:00Z",
          title: "Per-client OpenRouter keys and Reporting Hub Spend",
        }),
      ],
      "2026-11-27",
      "2026-12-03",
    );
    expect(picked).toHaveLength(1);
    expect(picked[0]?.id).toBe("newer-same-day");
  });
});
