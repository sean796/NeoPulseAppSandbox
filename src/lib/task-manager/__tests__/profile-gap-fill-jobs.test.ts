import { describe, expect, it } from "vitest";
import {
  isProfileGapFillTask,
  mergeUploadedPosts,
  remainingFillCount,
} from "@/lib/task-manager/profile-gap-fill-jobs";
import type { WorkspaceTask } from "@/lib/task-manager/types";

function task(partial: Partial<WorkspaceTask>): WorkspaceTask {
  return {
    id: "t1",
    title: "Creator Studio",
    kind: "blog_ideas_studio",
    status: "running",
    href: "/dashboard/blind-magic",
    createdAt: 1,
    updatedAt: 1,
    ...partial,
  };
}

describe("profile gap fill jobs", () => {
  it("counts remaining pages from uploaded URLs", () => {
    expect(remainingFillCount(2, [{ url: "https://blindmagic.com/blog/a" }])).toBe(1);
    expect(remainingFillCount(2, [])).toBe(2);
    expect(remainingFillCount(2, [{ url: "https://a" }, { url: "https://b" }])).toBe(0);
  });

  it("merges uploaded posts by URL", () => {
    expect(
      mergeUploadedPosts(
        [{ url: "https://blindmagic.com/a", title: "A" }],
        [{ url: "https://blindmagic.com/a" }, { url: "https://blindmagic.com/b", title: "B" }],
      ),
    ).toEqual([
      { url: "https://blindmagic.com/a", title: "A" },
      { url: "https://blindmagic.com/b", title: "B" },
    ]);
  });

  it("resumes Creator Studio and Entities package fill, not the count run", () => {
    expect(isProfileGapFillTask(task({ kind: "blog_ideas_studio" }))).toBe(true);
    expect(
      isProfileGapFillTask(
        task({ kind: "entities_content_gap_check", title: "Entities package fill" }),
      ),
    ).toBe(true);
    expect(
      isProfileGapFillTask(
        task({
          kind: "entities_content_gap_check",
          title: "Entities content gap check",
          agentRunId: 3438,
        }),
      ),
    ).toBe(false);
  });
});
