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
    updatedAt: "2026-12-09T18:00:00Z",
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

  it("builds markdown with what was done, URLs, timeline, and AISEO reasoning", () => {
    const run = makeRun();
    const task = makeTask();
    const result: AgentRunResult = {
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
    };

    const md = buildTaskCompletionGoogleDocMarkdown({
      run,
      result,
      task,
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      completedAtIso: "2026-12-09T18:10:00.000Z",
    });

    expect(md).toContain("# Blind Spot: Build Hunter Douglas vs ALTA comparison guides");
    expect(md).toContain("## What Was Done");
    expect(md).toContain("Published 2 posts");
    expect(md).toContain("Hunter Douglas vs ALTA Roller Shades");
    expect(md).toContain("https://shutterspot.com/blog/hunter-douglas-vs-alta-sheer-shades/");
    expect(md).toContain("## Execution Timeline");
    expect(md).toContain("Post 1/2: Published roller shades guide");
    expect(md).not.toContain("Starting…");
    expect(md).toContain("## AISEO Reasoning, Plan & Verification");
    expect(md).toContain("Category comparison guides lift mid-funnel CTR.");
  });

  it("attaches Google Doc link and note to task whether marked done or still open", async () => {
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
    expect(updateTask).toHaveBeenCalledWith(7, 189, {
      links: [
        { url: "https://shutterspot.com/blog/hunter-douglas-alta-comparison/", label: "Target" },
        { url: docUrl, label: "Completion Report (Google Doc)" },
      ],
    });
    expect(addTaskNote).toHaveBeenCalledWith(
      7,
      189,
      expect.stringContaining(docUrl),
    );
  });
});
