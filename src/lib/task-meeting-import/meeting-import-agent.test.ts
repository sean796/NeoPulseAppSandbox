import { describe, expect, it } from "vitest";
import {
  MeetingTaskImportResponseSchema,
  mapImportResponseToChecklist,
  resolveImportedAssigneeId,
  resolveImportedClientSiteId,
} from "@/lib/task-meeting-import/meeting-import-agent";
import { NEO_PULSE_DEV_SITE_ID } from "@/lib/tasks-client-options";

const clients = [
  { id: NEO_PULSE_DEV_SITE_ID, name: "Neo Pulse" },
  { id: "wp-blind-magic", name: "Blind Magic" },
  { id: "wp-blind-spot", name: "Blind Spot" },
];

const members = [
  { id: 7, name: "Sean Craig", email: "sean@neodigital.ca" },
  { id: 12, name: "Matt", email: "matt@neodigital.ca" },
];

describe("meeting-import-agent", () => {
  it("parses a valid extraction payload", () => {
    const parsed = MeetingTaskImportResponseSchema.parse({
      meetingTitle: "Weekly ops",
      tasks: [
        {
          title: "Ship meeting import",
          description: "Wire Gmail scan + paste flow",
          clientSiteId: NEO_PULSE_DEV_SITE_ID,
          dueDate: "2026-12-05",
          assigneeId: 7,
          status: "todo",
        },
      ],
    });
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.tasks[0]?.title).toBe("Ship meeting import");
  });

  it("allows empty task lists when emails have no action items", () => {
    const parsed = MeetingTaskImportResponseSchema.parse({
      meetingTitle: "FYI only",
      tasks: [],
    });
    expect(parsed.tasks).toEqual([]);
  });

  it("resolves client ids and names against the roster", () => {
    expect(resolveImportedClientSiteId(NEO_PULSE_DEV_SITE_ID, clients)).toBe(NEO_PULSE_DEV_SITE_ID);
    expect(resolveImportedClientSiteId("Blind Magic", clients)).toBe("wp-blind-magic");
    expect(resolveImportedClientSiteId("Unknown Client", clients)).toBe("");
    expect(resolveImportedClientSiteId("", clients)).toBe("");
  });

  it("resolves assignees only from provided members", () => {
    expect(resolveImportedAssigneeId(7, members)).toBe(7);
    expect(resolveImportedAssigneeId(99, members)).toBeNull();
    expect(resolveImportedAssigneeId(null, members)).toBeNull();
  });

  it("maps model output into selected checklist rows with grounded ids", () => {
    const items = mapImportResponseToChecklist(
      {
        meetingTitle: "Gemini notes",
        tasks: [
          {
            title: "Optimize Blind Magic blogs",
            description: "Finish answer-first rewrites",
            clientSiteId: "Blind Magic",
            dueDate: "2026-12-08",
            assigneeId: 7,
            status: "todo",
            sourceLabel: "KWB: Blog Edits",
          },
          {
            title: "Invented client work",
            description: "Should clear client",
            clientSiteId: "Made Up Co",
            dueDate: "",
            assigneeId: 55,
            status: "todo",
            sourceLabel: "",
          },
        ],
      },
      clients,
      members,
    );
    expect(items).toHaveLength(2);
    expect(items[0]?.selected).toBe(true);
    expect(items[0]?.clientSiteId).toBe("wp-blind-magic");
    expect(items[0]?.assigneeId).toBe(7);
    expect(items[1]?.clientSiteId).toBe("");
    expect(items[1]?.assigneeId).toBeNull();
    expect(items[0]?.localId).toContain("import-1");
  });
});
