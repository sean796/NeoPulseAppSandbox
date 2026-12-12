import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AgentRun, AgentRunResult } from "@/lib/agent-runs-types";
import type { TeamTask } from "@/lib/tasks-types";

vi.mock("@/lib/reporting/reporting-outcomes-api", () => ({
  createPlanReceiptGoogleDoc: vi.fn(),
}));

vi.mock("@/lib/tasks-api", () => ({
  fetchTaskDetail: vi.fn(),
  updateTask: vi.fn(),
  addTaskNote: vi.fn(),
}));

import { createPlanReceiptGoogleDoc } from "@/lib/reporting/reporting-outcomes-api";
import { addTaskNote, fetchTaskDetail, updateTask } from "@/lib/tasks-api";
import {
  attachCompletionGoogleDocToTask,
  buildTaskCompletionGoogleDocHtml,
  buildTaskCompletionGoogleDocMarkdown,
} from "@/lib/agent-runs/task-completion-google-doc";

function makeRun(overrides?: Partial<AgentRun>): AgentRun {
  return {
    id: 42,
    teamId: 7,
    createdBy: 1,
    title: "Blind Spot: Build Hunter Douglas vs ALTA comparison guides",
    recipeKey: "post_creator",
    recipeTitle: "Post Creator",
    status: "done",
    source: "task_manager",
    taskId: 189,
    taskTitle: "Blind Spot: Build Hunter Douglas vs ALTA comparison guides",
    context: { siteId: "site-blind-spot" },
    plan: {},
    result: null,
    errorMessage: "",
    clientBatchKey: "batch-42",
    startedAt: "2026-12-09T18:00:00Z",
    finishedAt: "2026-12-09T18:10:00Z",
    createdAt: "2026-12-09T18:00:00Z",
    updatedAt: "2026-12-09T18:10:00Z",
    steps: [
      { id: 1, stepIndex: 0, label: "Starting…", status: "done", createdAt: "" },
      { id: 2, stepIndex: 1, label: "Post 1/2: Published roller shades guide", status: "done", createdAt: "" },
      { id: 3, stepIndex: 2, label: "Post 2/2: Published sheer shades guide", status: "done", createdAt: "" },
    ],
    ...overrides,
  };
}

function makeTask(overrides?: Partial<TeamTask>): TeamTask {
  return {
    id: 189,
    teamId: 7,
    projectId: 10,
    sectionId: 1,
    parentTaskId: 0,
    status: "todo",
    sortOrder: 0,
    completedAt: null,
    createdAt: "2026-12-09T18:00:00Z",
    updatedAt: "2026-12-09T18:10:00Z",
    payload: {},
    keyword: "",
    title: "Blind Spot: Build Hunter Douglas vs ALTA comparison guides",
    description:
      "## AISEO Reasoning\n- Observations: Sessions dropped 56% MoM.\n- Hypothesis: Category comparison guides lift mid-funnel CTR.\n- Expected Impact: Recover comparison traffic.",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    links: [{ url: "https://shutterspot.com/blog/hunter-douglas-alta-comparison/", label: "Target" }],
    projectTitle: "Priority Fixes",
    wordpressSiteId: "site-blind-spot",
    ...overrides,
  };
}

describe("task-completion-google-doc", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes Exact Before and After markdown tables and omits executive clutter", () => {
    const md = buildTaskCompletionGoogleDocMarkdown({
      run: makeRun(),
      result: {
        updated: 2,
        message: "Published 2 posts",
        checkpoint: {
          completedUrls: ["https://shutterspot.com/blog/hunter-douglas-vs-alta-roller-shades/"],
          uploadedUrls: [
            "https://shutterspot.com/blog/hunter-douglas-vs-alta-roller-shades/",
            "https://shutterspot.com/blog/hunter-douglas-vs-alta-sheer-shades/",
          ],
          completedUrlSummaries: [
            {
              url: "https://shutterspot.com/blog/hunter-douglas-vs-alta-roller-shades/",
              postTitle: "Hunter Douglas vs ALTA Roller Shades",
            },
          ],
        },
      },
      task: makeTask(),
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      completedAtIso: "2026-12-09T18:10:00.000Z",
    });

    expect(md).toContain("Exact Before & After Change Log");
    expect(md).toContain("## Original Task");
    expect(md).toContain("Blind Spot: Build Hunter Douglas vs ALTA comparison guides");
    expect(md).toContain("Sessions dropped 56% MoM.");
    expect(md).toContain("| Element | Content |");
    expect(md).not.toContain("| Element | Before | After |");
    expect(md).toContain("Hunter Douglas vs ALTA Roller Shades");
    expect(md).not.toContain("Unchanged");
    expect(md).not.toContain("None (page did not exist)");
    expect(md).toContain("## Next Step");
    expect(md).not.toContain("AISEO Strategic Reasoning");
    expect(md).not.toContain("Executive Delivery Summary");
    expect(md).not.toContain("chars");
    expect(md).not.toContain("\u2014");
    expect(md).not.toContain("## Execution Timeline");
    expect(md).not.toContain("Starting…");
  });

  it("builds one Element Before After table per page with humanized labels", () => {
    const html = buildTaskCompletionGoogleDocHtml({
      run: makeRun(),
      result: {
        updated: 1,
        message: "Add FAQ blocks: completed 1 of 1",
        pageEdits: [
          {
            url: "https://shutterspot.com/hunter-douglas/shutters/",
            ok: true,
            actionLabel: "Added 5 buyer FAQs",
            summary: "Added 5 buyer FAQs via Neo Pulse.",
            verifiedProof: "HTTP 200 live check confirmed 5 dropdown FAQ items and FAQPage JSON-LD.",
            changes: [
              {
                field: "customFields.seo_extra_text",
                before: "(empty)",
                after: "5-question dropdown FAQ accordion (history_id: 1852)",
                status: "saved",
              },
              {
                field: "neoPulseSeoAndSchema.saved_schemas.rank_math_schema_FAQPage",
                before: "none",
                after: "5 matching FAQPage entities",
                status: "saved",
              },
            ],
          },
        ],
      },
      task: makeTask(),
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      completedAtIso: "2026-12-09T18:10:00.000Z",
    });

    expect(html).toContain("Exact Before &amp; After Change Log");
    expect(html).toContain("Original Task");
    expect(html).toContain("Blind Spot: Build Hunter Douglas vs ALTA comparison guides");
    expect(html).toContain("Sessions dropped 56% MoM.");
    expect(html).toContain("AISEO Reasoning");
    expect(html).not.toContain("## AISEO Reasoning");
    expect(html).toContain("width:28%");
    expect(html).toContain("width:34%");
    expect(html).toContain("width:38%");
    expect(html).not.toContain("Unchanged");
    expect(html).toContain("#18181b");
    expect(html).toContain("#e4e4e7");
    expect(html).toContain("#84bd00");
    expect(html).toContain(">FAQ<");
    expect(html).toContain("5-question dropdown FAQ accordion");
    expect(html).not.toContain("customFields.seo_extra_text");
    expect(html).not.toContain("history_id");
    expect(html).not.toContain("AISEO Strategic Reasoning");
    expect(html).not.toContain("NEO DIGITAL");
    expect(html).not.toMatch(/\b\d+\s*chars\b/);
    expect(html).not.toContain("\u2014");
    expect(html).not.toContain("Live &amp; Verified");
  });

  it("never emits character-count diffs when only snapshots are present", () => {
    const html = buildTaskCompletionGoogleDocHtml({
      run: makeRun(),
      result: {
        pageEdits: [
          {
            url: "https://shutterspot.com/blog/guide/",
            ok: true,
            before: {
              title: "Old heading",
              rankMathTitle: "Old Google title",
              rankMathDescription: "Old meta",
              contentLength: 1200,
              schemaTypes: [],
            },
            after: {
              title: "New heading",
              rankMathTitle: "New Google title",
              rankMathDescription: "New meta",
              contentLength: 1800,
              schemaTypes: ["FAQPage"],
            },
          },
        ],
      },
      task: makeTask(),
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      completedAtIso: "2026-12-09T18:10:00.000Z",
    });

    expect(html).toContain("Old heading");
    expect(html).toContain("New heading");
    expect(html).toContain("Old Google title");
    expect(html).toContain("New Google title");
    expect(html).not.toContain("1200");
    expect(html).not.toContain("1800");
    expect(html).not.toMatch(/\b\d+\s*chars\b/);
    expect(html).not.toContain("Unchanged");
  });

  it("omits unchanged snapshot fields and never writes Unchanged", () => {
    const html = buildTaskCompletionGoogleDocHtml({
      run: makeRun(),
      result: {
        pageEdits: [
          {
            url: "https://shutterspot.com/blog/guide/",
            ok: true,
            before: {
              title: "Same heading",
              rankMathTitle: "Old Google title",
              rankMathDescription: "Same meta",
              contentLength: 1200,
              schemaTypes: ["FAQPage"],
            },
            after: {
              title: "Same heading",
              rankMathTitle: "New Google title",
              rankMathDescription: "Same meta",
              contentLength: 1800,
              schemaTypes: ["FAQPage"],
            },
          },
        ],
      },
      task: makeTask(),
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      completedAtIso: "2026-12-09T18:10:00.000Z",
    });

    expect(html).toContain("Google Title");
    expect(html).toContain("Old Google title");
    expect(html).toContain("New Google title");
    expect(html).not.toContain(">Page Title (H1)<");
    expect(html).not.toContain("Same meta");
    expect(html).not.toContain("Unchanged");
  });

  it("attaches Google Doc link with htmlContent and note to task", async () => {
    const docUrl = "https://docs.google.com/document/d/completion-123/edit";
    vi.mocked(fetchTaskDetail).mockResolvedValue({
      task: makeTask({ status: "todo" }),
      notes: [],
      files: [],
      subtasks: [],
    });
    vi.mocked(createPlanReceiptGoogleDoc).mockResolvedValue({
      ok: true,
      webViewLink: docUrl,
    });
    vi.mocked(updateTask).mockResolvedValue({ ok: true });
    vi.mocked(addTaskNote).mockResolvedValue({ ok: true });

    const res = await attachCompletionGoogleDocToTask({
      run: makeRun(),
      result: {
        updated: 2,
        message: "Published 2 posts",
        checkpoint: {
          completedUrls: [],
          uploadedUrls: ["https://shutterspot.com/blog/guide-1/"],
        },
      },
      sites: [{ id: "site-blind-spot", name: "Blind Spot", siteUrl: "https://shutterspot.com" } as never],
    });

    expect(res).toEqual({ ok: true, webViewLink: docUrl });
    expect(createPlanReceiptGoogleDoc).toHaveBeenCalledWith(
      expect.objectContaining({
        htmlContent: expect.stringContaining("Exact Before &amp; After Change Log"),
      }),
    );
    expect(updateTask).toHaveBeenCalledWith(7, 189, {
      links: [
        { url: "https://shutterspot.com/blog/hunter-douglas-alta-comparison/", label: "Target" },
        { url: docUrl, label: "Exact Before and After (Google Doc)" },
      ],
    });
    expect(addTaskNote).toHaveBeenCalledWith(
      7,
      189,
      expect.stringContaining(docUrl),
    );
  });
});
