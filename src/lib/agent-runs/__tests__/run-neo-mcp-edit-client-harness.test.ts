import { describe, expect, it, vi, beforeEach } from "vitest";
import { runNeoMcpEditClientHarness } from "@/lib/agent-runs/run-neo-mcp-edit-client-harness";
import { fetchAgentRun } from "@/lib/agent-runs-api";
import type { AgentRun } from "@/lib/agent-runs-types";
import type { TaskExecutionClientRunContract } from "@/lib/tasks-types";

vi.mock("@/lib/agent-runs/agent-runs-local-patch", () => ({
  patchAgentRunInList: vi.fn(),
}));
vi.mock("@/lib/agent-runs/complete-agent-run-execution", () => ({
  completeAgentRunExecution: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/agent-runs-api", () => ({
  fetchAgentRun: vi.fn().mockResolvedValue(null),
  patchAgentRun: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/tasks-api", () => ({
  correlateTaskStat: vi.fn().mockResolvedValue({}),
  patchTaskExecutionProgress: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/wordpress-api/connection", () => ({
  backendApiUrl: (p: string) => `https://api.test${p}`,
}));
vi.mock("@/lib/neo-pulse-api-headers", () => ({
  neoPulseApiHeaders: (h: Record<string, string>) => h,
}));

describe("runNeoMcpEditClientHarness", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("forwards runId, jobTitle, and full optionalPrompt, emits dynamic labels, and logs structured [Neo MCP] console output", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(fetchAgentRun).mockResolvedValue({
      id: 4001,
      steps: [
        { id: 1, stepIndex: 1, label: "Neo MCP is adding 4 FAQs to Shutters", status: "done", createdAt: "2026-12-11T15:00:00Z" },
      ],
    } as unknown as AgentRun);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        url: "https://shutterspot.com/hunter-douglas/shutters/",
        actionLabel: "Added 4 buyer FAQs",
        summary: "Updated shutter FAQs and verified live HTML",
        verifiedProof: "Live page renders 4 FAQ items",
        changes: [
          { field: "Page FAQs", before: "0 items", after: "4 items", status: "Verified" },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const steps: Array<{ label: string; status: string }> = [];
    const run = {
      id: 4001,
      teamId: 7,
      taskId: 224,
      taskTitle: "Add FAQ blocks to shutter and shade pages",
      title: "Add FAQ blocks to shutter and shade pages",
      result: {},
    } as unknown as AgentRun;

    const contract: TaskExecutionClientRunContract = {
      siteId: "site-blind-spot",
      jobTitle: "Add FAQ blocks to shutter and shade pages",
      targetUrls: ["https://shutterspot.com/hunter-douglas/shutters/"],
      optionalPrompt: "Job: Add FAQ blocks to shutter and shade pages\n\nOverview:\nAdd 4 buyer FAQs.",
    };

    const res = await runNeoMcpEditClientHarness(
      run,
      { id: "site-blind-spot", name: "Blind Spot", siteUrl: "https://shutterspot.com" } as never,
      contract,
      99,
      {
        onStep: async (label, status) => {
          steps.push({ label, status: status ?? "running" });
        },
      },
      "batch-1",
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body).toEqual({
      siteId: "site-blind-spot",
      url: "https://shutterspot.com/hunter-douglas/shutters/",
      jobTitle: "Add FAQ blocks to shutter and shade pages",
      optionalPrompt: contract.optionalPrompt,
      runId: 4001,
    });

    expect(steps[0].label).toBe(
      "Neo MCP is working on: Add FAQ blocks to shutter and shade pages (/hunter-douglas/shutters/)",
    );
    expect(steps[1].label).toBe(
      "Added 4 buyer FAQs - Updated shutter FAQs and verified live HTML (/hunter-douglas/shutters/)",
    );
    expect(steps.some((s) => s.label.startsWith("Editing "))).toBe(false);
    expect(steps.some((s) => s.label.startsWith("Verified "))).toBe(false);
    expect(res.updated).toBe(1);

    const logged = logSpy.mock.calls.map((c) => String(c[0]));
    expect(logged.some((l) => l.includes("[Neo MCP] START"))).toBe(true);
    expect(logged.some((l) => l.includes("[Neo MCP] STEP #1"))).toBe(true);
    expect(logged.some((l) => l.includes("[Neo MCP] DONE"))).toBe(true);
    expect(logged.some((l) => l.includes("[Neo MCP] SUMMARY"))).toBe(true);
  });
});
