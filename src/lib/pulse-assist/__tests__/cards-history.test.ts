import { describe, expect, it } from "vitest";
import { snapshotCardForHistory } from "../cards";

describe("snapshotCardForHistory", () => {
  it("keeps table, steps, recipe fields, and created task ids", () => {
    const snap = snapshotCardForHistory({
      type: "action",
      title: "Created tasks",
      body: "Done",
      table: { columns: ["Task"], rows: [["Audit homepage"]] },
      steps: [{ id: "lead", label: "Lead", status: "done" }],
      recipe_key: "gsc_reporting",
      recipe_keyword: "gsc-monthly-mom-report",
      project_id: 9,
      action_result: { createdTaskIds: [11, 12], projectId: 9 },
    });
    expect(snap?.table?.rows[0]?.[0]).toBe("Audit homepage");
    expect(snap?.steps?.[0]?.id).toBe("lead");
    expect(snap?.recipe_key).toBe("gsc_reporting");
    expect(snap?.recipe_keyword).toBe("gsc-monthly-mom-report");
    expect(snap?.project_id).toBe(9);
    expect(snap?.action_result?.createdTaskIds).toEqual([11, 12]);
  });
});
