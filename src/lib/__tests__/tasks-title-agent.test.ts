import { describe, expect, it, vi } from "vitest";
import {
  generateCombinedTaskTitle,
  TASK_COMBINED_TITLE_JSON_SCHEMA,
  TASK_COMBINED_TITLE_RESPONSE_FORMAT,
  TaskCombinedTitleOutputSchema,
  taskCombinedTitleAgent,
} from "@/lib/tasks-title-agent";

describe("tasks-title-agent", () => {
  it("uses strict json_schema and meta model category", () => {
    expect(taskCombinedTitleAgent.category).toBe("meta");
    expect(TASK_COMBINED_TITLE_RESPONSE_FORMAT.type).toBe("json_schema");
    expect(TASK_COMBINED_TITLE_RESPONSE_FORMAT.json_schema.strict).toBe(true);
    expect(TASK_COMBINED_TITLE_JSON_SCHEMA.properties.title.maxLength).toBe(72);
  });

  it("rejects empty or overly long titles", () => {
    expect(TaskCombinedTitleOutputSchema.safeParse({ title: "" }).success).toBe(false);
    expect(
      TaskCombinedTitleOutputSchema.safeParse({ title: "A".repeat(73) }).success,
    ).toBe(false);
    expect(
      TaskCombinedTitleOutputSchema.safeParse({
        title: "Neo Pulse Reporting Hub & Cost Optimization",
      }).success,
    ).toBe(true);
  });

  it("returns trimmed AI title from combined subtasks", async () => {
    const spy = vi
      .spyOn(taskCombinedTitleAgent, "run")
      .mockResolvedValue({ title: "  Neo Pulse Platform Upgrades  " } as never);
    const title = await generateCombinedTaskTitle({
      items: [
        "Complete data repo for analytics",
        "Created a report hub",
        "Optimized cost to be 70% cheaper",
      ],
      clientNames: ["Neo Pulse"],
    });
    expect(title).toBe("Neo Pulse Platform Upgrades");
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
