import { describe, expect, it } from "vitest";
import type { GoogleSeoArchiveEntry } from "@/lib/google-seo-updates/google-seo-live-prompt";
import {
  buildGoogleSeoNewsletterPromptContext,
  selectLatestGoogleSeoEntryForSummary,
} from "@/lib/task-summary-email/task-summary-email-seo-updates";

const novemberEntry: GoogleSeoArchiveEntry = {
  id: "2026-11-30-a",
  date: "2026-11-30",
  title: "November 2026 Google SEO bulletin",
  summary: "- Google began the November 2026 core update.",
  sourcesChecked: ["https://developers.google.com/search/updates"],
  items: [
    {
      publishedAt: "2026-11-10",
      sourceUrl: "https://status.search.google.com/incidents/example",
      title: "November 2026 Google core update began rolling out",
      whatChanged: "- Google began the November 2026 core update.",
      postRule:
        "During the rollout, keep writing relevant, satisfying content for readers rather than making speculative SEO rewrites. After rollout, wait before assessing Search Console results.",
    },
  ],
};

describe("task-summary-email-seo-updates", () => {
  it("picks the newest dated archive entry", () => {
    const older: GoogleSeoArchiveEntry = {
      ...novemberEntry,
      id: "2026-11-18-b",
      date: "2026-11-18",
    };
    const picked = selectLatestGoogleSeoEntryForSummary([older, novemberEntry]);
    expect(picked?.id).toBe(novemberEntry.id);
  });

  it("builds prompt context that includes bulletin title and core-update facts", () => {
    const json = buildGoogleSeoNewsletterPromptContext(novemberEntry);
    const parsed = JSON.parse(json) as {
      title: string;
      items: Array<{ title: string; postRule: string }>;
    };
    expect(parsed.title).toBe("November 2026 Google SEO bulletin");
    expect(parsed.items[0]?.title.toLowerCase()).toContain("core update");
    expect(parsed.items[0]?.postRule.toLowerCase()).toContain("search console");
  });
});
