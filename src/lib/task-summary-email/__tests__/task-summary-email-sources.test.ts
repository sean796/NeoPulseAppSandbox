import { describe, expect, it } from "vitest";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
  extractGoogleDocUrlFromText,
  primaryTaskDocumentUrl,
} from "@/lib/task-summary-email/task-summary-email-sources";
import type { TaskSummarySourceTask } from "@/lib/task-summary-email/task-summary-email-types";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";

function task(partial: Partial<TaskSummarySourceTask> & Pick<TaskSummarySourceTask, "id" | "title">): TaskSummarySourceTask {
  return {
    source: "manager",
    description: "",
    status: "done",
    siteId: "",
    siteName: "",
    completedAt: "2026-12-01",
    dueDate: null,
    ...partial,
  };
}

describe("task-summary-email-sources multi-client", () => {
  it("buckets one multi-client task into each site", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-1",
          title: "Shared SEO pass",
          siteId: "site-a",
          siteName: "Client A",
          siteIds: ["site-a", "site-b"],
          siteNames: ["Client A", "Client B"],
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.bySite.map((s) => s.siteName).sort()).toEqual(["Client A", "Client B"]);
    expect(packet.bySite.every((s) => s.completedInPeriod.length === 1)).toBe(true);
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.rollupLine).toBe("");
    expect(draft.executiveHeadline).toBe("");
    expect(draft.executiveSummary).toEqual([]);
  });

  it("attaches completed task titles onto matching client cards", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-10",
          title: "Blog optimization",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "manager-11",
          title: "Title refresh",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "manager-12",
          title: "Unrelated draft",
          siteId: "site-other",
          siteName: "Other",
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    const spot = draft.clientCards.find((card) => card.siteId === "site-bs");
    expect(magic?.doneTasks.map((row) => row.text)).toEqual(["Blog optimization", "Title refresh"]);
    expect(spot?.doneTasks).toEqual([]);
  });

  it("includes formatted due dates on lookingAtNext", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-2",
          title: "Blog audit and optimize",
          status: "in_progress",
          completedAt: null,
          dueDate: "2026-12-08",
          siteId: "site-blind-spot",
          siteName: "Blind Spot",
        }),
        task({
          id: "manager-3",
          title: "FAQ refresh",
          status: "todo",
          completedAt: null,
          dueDate: "2026-12-10",
          siteId: "site-blind-spot",
          siteName: "Blind Spot",
        }),
      ],
      rangeStartIso: "2026-12-01",
      rangeEndIso: "2026-12-07",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.lookingAtNext.map((row) => row.text)).toEqual([
      "Blog audit and optimize (Due Dec 8, 2026)",
      "FAQ refresh (Due Dec 10, 2026)",
    ]);
  });

  it("attaches more than 3 completed tasks and audit runs onto matching client cards", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({ id: "manager-1", title: "Task 1", siteId: "site-bm", siteName: "Blind Magic" }),
        task({ id: "manager-2", title: "Task 2", siteId: "site-bm", siteName: "Blind Magic" }),
        task({ id: "manager-3", title: "Task 3", siteId: "site-bm", siteName: "Blind Magic" }),
        task({
          id: "agent-run-4",
          source: "agent_run",
          title: "AISEO Blog Audit (10 pages)",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "agent-run-5",
          source: "agent_run",
          title: "Cannibalization Audit (4 redirects)",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    expect(magic?.doneTasks.map((row) => row.text)).toEqual([
      "Task 1",
      "Task 2",
      "Task 3",
      "AISEO Blog Audit (10 pages)",
      "Cannibalization Audit (4 redirects)",
    ]);
  });

  it("propagates Google Doc links onto client Done tasks and omits internal Neo Pulse docs from executiveDocs", () => {
    const bmDoc = "https://docs.google.com/document/d/doc-bm-218/edit";
    const pulseDoc = "https://docs.google.com/document/d/doc-pulse-155/edit";
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-218",
          title: "Blind Magic: Cellular Shade Buyer Questions",
          siteId: "site-bm",
          siteName: "Blind Magic",
          links: [
            { url: "https://blindmagic.com/blog/honeycomb-shades-vs-solera-soft/", label: "Live post" },
            { url: bmDoc, label: "Executive Hand-Off Report" },
          ],
        }),
        task({
          id: "manager-155",
          title: "Weekly Summary Email GA4 and Seasonality",
          siteId: "neo-pulse-internal",
          siteName: "NEO Pulse",
          links: [{ url: pulseDoc, label: "Hand-Off Doc" }],
        }),
      ],
      rangeStartIso: "2026-12-05",
      rangeEndIso: "2026-12-11",
    });

    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    expect(magic?.doneTasks[0]?.text).toBe("Cellular Shade Buyer Questions");
    expect(magic?.doneTasks[0]?.url).toBe(bmDoc);
    expect(draft.executiveDocs).toEqual([]);
  });

  it("sorts open/queued tasks onto matching client cards by siteId, siteName, or title prefix and extracts Google Docs from links or description", () => {
    const labeledDoc = "https://docs.google.com/document/d/doc-labeled-after/edit?usp=drivesdk";
    const descDoc = "https://docs.google.com/document/d/doc-from-desc/edit";
    expect(
      primaryTaskDocumentUrl([
        { url: "https://docs.google.com/document/d/doc-unlabeled/edit" },
        { url: labeledDoc, label: "Exact Before and After (Google Doc)" },
      ]),
    ).toBe(labeledDoc);
    expect(
      primaryTaskDocumentUrl([
        {
          url: "https://docs.google.com/document/d/doc-old-money-audit/edit",
          label: "Money Pages AISEO Audit",
        },
        { url: labeledDoc, label: "Exact Before and After (Google Doc)" },
      ]),
    ).toBe(labeledDoc);
    expect(
      extractGoogleDocUrlFromText(`Brief: ${descDoc}. Live verified.`),
    ).toBe(descDoc);

    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-256",
          title: "Blind Magic: AISEO audit",
          status: "todo",
          completedAt: null,
          dueDate: "2026-12-15",
          siteId: "site-bm",
          siteName: "Blind Magic",
          description: `Audit brief: ${descDoc}`,
        }),
        task({
          id: "manager-257",
          title: "Blind Spot: Add money page videos",
          status: "in_progress",
          completedAt: null,
          dueDate: "2026-12-16",
          siteId: "",
          siteName: "",
        }),
      ],
      rangeStartIso: "2026-12-09",
      rangeEndIso: "2026-12-15",
    });

    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    const spot = draft.clientCards.find((card) => card.siteId === "site-bs");
    expect(magic?.openTasks).toHaveLength(1);
    expect(magic?.openTasks?.[0]?.text).toBe("AISEO audit (Due Dec 15, 2026)");
    expect(magic?.openTasks?.[0]?.url).toBe(descDoc);
    expect(spot?.openTasks).toHaveLength(1);
    expect(spot?.openTasks?.[0]?.text).toBe("Add money page videos (Due Dec 16, 2026)");
  });
});
