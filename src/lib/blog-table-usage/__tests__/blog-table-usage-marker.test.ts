import { describe, expect, it } from "vitest";
import { BLOG_TABLE_USAGE_MARKER } from "@/lib/blog-table-usage/blog-table-usage-marker";
import { buildPromptBulkIdeasSystemPrompt } from "@/lib/bulk/prompt-bulk-ideas-simple";
import { buildBulkBlogIdeasSystemPrompt } from "@/lib/prompt-builders/bulk-ideas";

describe("blog table usage marker", () => {
  it("marks Blog Ideas Studio and blog checklists, not service-area ideas", () => {
    expect(buildPromptBulkIdeasSystemPrompt()).toContain(BLOG_TABLE_USAGE_MARKER);
    expect(
      buildBulkBlogIdeasSystemPrompt(
        "",
        "",
        1,
        "blank",
        "",
        "per-blog",
        "",
        "",
        "",
        false,
      ),
    ).toContain(BLOG_TABLE_USAGE_MARKER);
    expect(
      buildBulkBlogIdeasSystemPrompt(
        "",
        "",
        1,
        "blank",
        "",
        "per-blog",
        "",
        "",
        "",
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        "service_area_sap",
      ),
    ).not.toContain(BLOG_TABLE_USAGE_MARKER);
  });
});
