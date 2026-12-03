import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAutoSeoBatchCheckpoint,
  markAutoSeoBatchUrlCompleted,
  markAutoSeoBatchUrlFailed,
  readAutoSeoBatchCheckpoint,
  remainingAutoSeoBatchJobs,
  writeAutoSeoBatchCheckpoint,
} from "@/lib/overview/auto-seo-batch-checkpoint";
import { runAutoSeoResearchContentPipeline } from "@/lib/overview/overview-auto-seo-research-content-pipeline";
import { runHtmlProof } from "@/lib/html-proof/html-proof-api";
import {
  clearCompletedWorkspaceTasks,
  hasLiveWorkspaceTaskController,
  listWorkspaceTasks,
  patchWorkspaceTask,
  resetWorkspaceTaskRuntimeForTests,
  startWorkspaceTask,
} from "@/lib/task-manager/runtime-store";

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  });
});

afterEach(() => {
  resetWorkspaceTaskRuntimeForTests();
  clearAutoSeoBatchCheckpoint();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("auto seo batch resilience", () => {
  it("keeps processing every post when one research or content call throws", async () => {
    const research: number[] = [];
    const content: number[] = [];
    const errors: number[] = [];

    await runAutoSeoResearchContentPipeline({
      posts: [
        { idx: 0, pos: 0 },
        { idx: 1, pos: 1 },
        { idx: 2, pos: 2 },
      ],
      isCurrent: () => true,
      onPostError: (post) => {
        errors.push(post.pos);
      },
      runResearch: async (post) => {
        research.push(post.pos);
        if (post.pos === 1) throw new Error("403 Forbidden");
        return `d-${post.pos}`;
      },
      runContent: async (job) => {
        content.push(job.pos);
        if (job.pos === 0) throw new Error("unauthorized");
      },
    });

    expect(research).toEqual([0, 1, 2]);
    expect(content).toEqual([0, 2]);
    expect(errors).toEqual([0, 1]);
  });

  it("checkpoints completed and failed URLs and resumes remaining jobs", () => {
    writeAutoSeoBatchCheckpoint({
      taskId: "tm-1",
      siteId: "site-a",
      siteUrl: "https://example.com",
      siteName: "Example",
      username: "u",
      appPassword: "p",
      sitemapSource: "posts",
      openRouterKey: "or-key",
      jobs: [
        { url: "https://example.com/a/", pos: 0, postId: 1 },
        { url: "https://example.com/b/", pos: 1, postId: 2 },
        { url: "https://example.com/c/", pos: 2, postId: 3 },
      ],
      completedUrls: [],
      failedUrls: {},
      updatedAt: Date.now(),
    });

    markAutoSeoBatchUrlCompleted("https://example.com/a/");
    markAutoSeoBatchUrlFailed("https://example.com/b/", "WordPress upload failed");

    const checkpoint = readAutoSeoBatchCheckpoint();
    expect(checkpoint?.completedUrls).toEqual(["https://example.com/a/"]);
    expect(checkpoint?.failedUrls["https://example.com/b/"]).toContain("WordPress upload failed");
    expect(remainingAutoSeoBatchJobs(checkpoint!).map((job) => job.url)).toEqual([
      "https://example.com/b/",
      "https://example.com/c/",
    ]);
  });

  it("clearCompletedWorkspaceTasks never aborts a running Auto SEO batch", async () => {
    let resolveWork: (() => void) | undefined;
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });

    const running = await startWorkspaceTask({
      title: "Auto SEO (55)",
      kind: "auto_seo",
      siteId: "site-its",
      href: "/generator/opt?source=posts",
      run: async () => {
        await work;
      },
    });
    const done = await startWorkspaceTask({
      title: "Finished job",
      kind: "report",
      href: "/dashboard",
    });
    patchWorkspaceTask(done.id, { status: "done", progress: 100 });

    expect(hasLiveWorkspaceTaskController(running.id)).toBe(true);
    clearCompletedWorkspaceTasks();

    const remaining = listWorkspaceTasks();
    expect(remaining.find((task) => task.id === running.id)?.status).toBe("running");
    expect(remaining.find((task) => task.id === done.id)).toBeUndefined();
    expect(hasLiveWorkspaceTaskController(running.id)).toBe(true);

    resolveWork?.();
    await vi.waitFor(() => {
      expect(listWorkspaceTasks().find((task) => task.id === running.id)?.status).toBe("done");
    });
  });

  it("rejects HTTP 202 for single-post HTML Proof", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 202,
        json: async () => ({ ok: true, started: true, runId: 2905 }),
      }),
    );

    const result = await runHtmlProof({
      siteId: "site-a",
      siteUrl: "https://example.com",
      username: "u",
      appPassword: "p",
      postId: 4777,
      title: "Hunter Douglas Guide",
      url: "https://example.com/hunter-douglas-guide/",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/202/);
    expect(result.error).toMatch(/4777/);
  });
});
