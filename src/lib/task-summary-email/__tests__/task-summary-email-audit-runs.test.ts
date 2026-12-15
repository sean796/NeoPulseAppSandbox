import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRun, AgentRunResult } from "@/lib/agent-runs-types";
import {
  AUDIT_AND_SKILL_RECIPE_KEYS,
  auditRunsToSummaryTasks,
  enrichManagerTasksWithRunDocs,
  fetchCompletedAuditRunsForSummary,
  nextMonthEditorialToSummaryTasks,
} from "@/lib/task-summary-email/task-summary-email-audit-runs";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";
import type { TaskSummarySourceTask } from "@/lib/task-summary-email/task-summary-email-types";

function makeRun(
  partial: Partial<Omit<AgentRun, "result">> &
    Pick<AgentRun, "id" | "recipeKey"> & { result?: Record<string, unknown> | null },
): AgentRun {
  return {
    teamId: 1,
    taskId: 0,
    recipeTitle: partial.recipeKey,
    title: partial.recipeKey,
    status: "done",
    context: { siteId: "site-bm" },
    plan: {},
    createdBy: 1,
    createdAt: "2026-12-01 10:00:00",
    updatedAt: "2026-12-01 10:05:00",
    finishedAt: "2026-12-01 10:05:00",
    ...partial,
    // Stored result JSON carries extra keys (pageCount, fixed) that AgentRunResult does not declare.
    result: (partial.result ?? null) as AgentRunResult | null,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("task-summary-email-audit-runs", () => {
  it("includes all 15 audit and property skill recipe keys", () => {
    expect(AUDIT_AND_SKILL_RECIPE_KEYS.size).toBe(15);
    expect(AUDIT_AND_SKILL_RECIPE_KEYS.has("aiseo_blog_audit")).toBe(true);
    expect(AUDIT_AND_SKILL_RECIPE_KEYS.has("dfs_llm_article_audit")).toBe(true);
  });

  it("converts done audit runs, strips site suffix, appends metrics, and skips non-audit or non-done runs", () => {
    const siteNameById = new Map([["site-bm", "Blind Magic"]]);
    const tasks = auditRunsToSummaryTasks({
      runs: [
        makeRun({
          id: 101,
          recipeKey: "editorial_content_audit",
          title: "Editorial content audit: Blind Magic",
          result: {
            pageCount: 24,
            findingCount: 3,
            summary: "Audited 24 pages and flagged 3 editorial issues.",
            googleDriveWebViewLink: "https://drive.google.com/file/d/abc",
          },
        }),
        makeRun({
          id: 102,
          recipeKey: "editorial_content_audit",
          status: "failed",
          title: "Failed audit",
        }),
        makeRun({
          id: 103,
          recipeKey: "blog_draft" as AgentRun["recipeKey"],
          title: "Not an audit",
        }),
      ],
      existingTasks: [],
      siteNameById,
    });

    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: "agent-run-101",
      source: "agent_run",
      title: "Editorial content audit (24 pages, 3 findings)",
      status: "done",
      siteId: "site-bm",
      siteName: "Blind Magic",
      completedAt: "2026-12-01",
    });
    expect(tasks[0].description).toContain("Audited 24 pages");
    expect(tasks[0].description).toContain("https://drive.google.com/file/d/abc");
    expect(tasks[0].docUrl).toBe("https://drive.google.com/file/d/abc");
  });

  it("deduplicates runs already linked to an existing Manager task and collapses repeated (siteId, recipeKey) runs", () => {
    const existingTasks: TaskSummarySourceTask[] = [
      {
        id: "manager-55",
        source: "manager",
        title: "Run AISEO blog audit",
        description: "",
        status: "done",
        siteId: "site-bm",
        siteName: "Blind Magic",
        completedAt: "2026-12-01",
        dueDate: null,
      },
    ];
    const tasks = auditRunsToSummaryTasks({
      runs: [
        makeRun({
          id: 201,
          taskId: 55,
          recipeKey: "aiseo_blog_audit",
          title: "AISEO Blog Audit: Blind Magic",
        }),
        makeRun({
          id: 202,
          recipeKey: "semrush_safe_fix",
          title: "Semrush safe fix: Blind Magic",
          finishedAt: "2026-12-01 09:00:00",
          result: { fixed: 2 },
        }),
        makeRun({
          id: 203,
          recipeKey: "semrush_safe_fix",
          title: "Semrush safe fix: Blind Magic",
          finishedAt: "2026-12-03 14:00:00",
          result: { fixed: 6 },
        }),
      ],
      existingTasks,
      siteNameById: new Map([["site-bm", "Blind Magic"]]),
    });

    expect(tasks).toHaveLength(1);
    expect(tasks[0].id).toBe("agent-run-203");
    expect(tasks[0].title).toBe("Semrush safe fix (6 fixed, 2 runs)");
    expect(tasks[0].completedAt).toBe("2026-12-03");
  });

  it("fails fast when /api/agent-runs returns a non-OK HTTP response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      fetchCompletedAuditRunsForSummary({
        teamId: 1,
        rangeStartIso: "2026-11-25",
        rangeEndIso: "2026-12-01",
      }),
    ).rejects.toThrow("Forbidden");
  });

  it("maps next month scheduled blog posts and entity (SAP) pages into completed tasks", () => {
    const clients = METRICS_FIXTURE.clients.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            nextMonthEditorial: {
              month: "2026-05",
              posts: [
                {
                  id: 901,
                  title: "Motorized Blinds Guide",
                  url: "https://blindmagic.com/blog/motorized-blinds-guide/",
                  date: "2026-05-05",
                  status: "future",
                },
              ],
              sap: [
                {
                  id: 902,
                  title: "Custom Blinds in St. Albert",
                  url: "https://blindmagic.com/service-area/st-albert/",
                  date: "2026-05-12",
                  status: "future",
                },
              ],
            },
          }
        : c,
    );

    const tasks = nextMonthEditorialToSummaryTasks({
      clients,
      completedAt: "2026-04-17",
    });

    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({
      id: "editorial-post-site-bm-901",
      title: "Scheduled blog post (May 2026): Motorized Blinds Guide",
      siteId: "site-bm",
      siteName: "Blind Magic",
      status: "done",
      completedAt: "2026-04-17",
    });
    expect(tasks[1]).toMatchObject({
      id: "editorial-sap-site-bm-902",
      title: "Scheduled entity page (May 2026): Custom Blinds in St. Albert",
      siteId: "site-bm",
      siteName: "Blind Magic",
      status: "done",
      completedAt: "2026-04-17",
      docUrl: "https://blindmagic.com/service-area/st-albert/",
    });
  });

  it("enriches Manager tasks with completionDocWebViewLink from matching done runs", () => {
    const tasks: TaskSummarySourceTask[] = [
      {
        id: "manager-218",
        source: "manager",
        title: "Cellular Shade Buyer Questions",
        description: "",
        status: "done",
        siteId: "site-bm",
        siteName: "Blind Magic",
        completedAt: "2026-12-11",
        dueDate: null,
      },
    ];
    const enriched = enrichManagerTasksWithRunDocs(tasks, [
      makeRun({
        id: 500,
        taskId: 218,
        recipeKey: "aiseo_blog_audit",
        result: {
          completionDocWebViewLink: "https://docs.google.com/document/d/doc-218/edit",
        },
      }),
    ]);
    expect(enriched[0]?.docUrl).toBe("https://docs.google.com/document/d/doc-218/edit");
  });

  it("extracts audit run Google Docs from nested googleDrive.webViewLink and summary prose", () => {
    const nestedUrl = "https://docs.google.com/document/d/nested-audit-doc/edit";
    const summaryUrl = "https://docs.google.com/document/d/summary-audit-doc/edit";
    const tasks = auditRunsToSummaryTasks({
      runs: [
        makeRun({
          id: 601,
          recipeKey: "aiseo_blog_audit",
          title: "AISEO Blog Audit: Blind Magic",
          result: { googleDrive: { webViewLink: nestedUrl } },
        }),
        makeRun({
          id: 602,
          recipeKey: "cannibalization_audit",
          title: "Cannibalization Audit: Blind Magic",
          result: { summary: `Published report at ${summaryUrl}` },
        }),
      ],
      existingTasks: [],
      siteNameById: new Map([["site-bm", "Blind Magic"]]),
    });
    expect(tasks.find((t) => t.id === "agent-run-601")?.docUrl).toBe(nestedUrl);
    expect(tasks.find((t) => t.id === "agent-run-602")?.docUrl).toBe(summaryUrl);
  });
});
