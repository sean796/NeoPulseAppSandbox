import { describe, expect, it } from "vitest";
import {
  formatDetailedPlanForTask,
  formatDetailedPlanReceiptHtml,
} from "@/components/white-label-report/PriorityFixPlanModal";
import type { DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";

const fix: PriorityFix = {
  title: "Recover Cochrane local map clicks",
  route: "neo_mcp",
};

const plan: DetailedFixPlan = {
  reasoning: {
    observations: [
      "GSC clicks on /location/cochrane/ fell while impressions stayed flat.",
      "The live page is missing local product proof for map searchers.",
    ],
    hypothesis: "A complete Cochrane location page will recover map and organic clicks.",
    successMetric: "Lift local map clicks on the Cochrane page.",
  },
  execution: {
    kind: "content_optimizer",
    postCount: 0,
    optionalPrompt: "Rewrite the Cochrane location page.",
  },
  overview: "Update /location/cochrane/ so local searchers convert.",
  route: "neo_mcp",
  targetPages: ["/location/cochrane/"],
  todos: [
    {
      title: "Capture the live baseline",
      detail: "Read the live copy on /location/cochrane/.",
      tool: "neo_mcp",
    },
    {
      title: "Rewrite the location page",
      detail: "Lead with local service proof.",
      tool: "neo_mcp",
    },
    {
      title: "Save the receipt",
      detail: "Write before and after proof to the Google Doc.",
      tool: "google_doc",
    },
  ],
  verification: ["Confirm the live Cochrane page matches the rewrite."],
  expectedImpact: "More map and organic clicks from Cochrane searchers.",
};

describe("plan receipt format", () => {
  it("links every target page to the live site URL and bolds key receipt fields", () => {
    const markdown = formatDetailedPlanForTask(
      fix,
      plan,
      "https://docs.google.com/document/d/receipt",
      "https://exampleblinds.com",
    );
    expect(markdown).toContain("**Route:** **Neo MCP**");
    expect(markdown).toContain(
      "- **[https://exampleblinds.com/location/cochrane/](https://exampleblinds.com/location/cochrane/)**",
    );
    expect(markdown).toContain("**[Neo MCP] Capture the live baseline**");
    expect(markdown).toContain(
      "**[https://docs.google.com/document/d/receipt](https://docs.google.com/document/d/receipt)**",
    );
    expect(markdown).toContain(
      "**[https://exampleblinds.com/location/cochrane/](https://exampleblinds.com/location/cochrane/)**",
    );
  });

  it("builds Google Doc HTML with clickable target page links", () => {
    const html = formatDetailedPlanReceiptHtml(fix, plan, null, "https://exampleblinds.com");
    expect(html).toContain('href="https://exampleblinds.com/location/cochrane/"');
    expect(html).toContain("<strong>");
  });
});
