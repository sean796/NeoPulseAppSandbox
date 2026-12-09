import type { WordPressSite } from "@/components/integrations/types";
import type { AgentRunHarnessContext } from "@/lib/agent-runs/harness-registry";
import { patchAgentRunInList } from "@/lib/agent-runs/agent-runs-local-patch";
import { completeAgentRunExecution } from "@/lib/agent-runs/complete-agent-run-execution";
import { patchAgentRun } from "@/lib/agent-runs-api";
import type { AgentRun, AgentRunResult, NeoMcpPageEditRow } from "@/lib/agent-runs-types";
import { automationTitleFromRun } from "@/lib/automation-email-delivery";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { effectiveSaveLocalArchive } from "@/lib/schedule-output-destination";
import { correlateTaskStat, patchTaskExecutionProgress } from "@/lib/tasks-api";
import type { TaskExecutionClientRunContract } from "@/lib/tasks-types";
import { backendApiUrl } from "@/lib/wordpress-api/connection";

/** One page per request so each edit, verification, and error shows as its own step. */
async function editOnePage(
  site: WordPressSite,
  url: string,
  optionalPrompt: string,
): Promise<NeoMcpPageEditRow> {
  const res = await fetch(backendApiUrl("/neo-mcp-page-edit/run"), {
    method: "POST",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: site.id,
      url,
      optionalPrompt,
    }),
  });
  const data = (await res.json().catch(() => null)) as (NeoMcpPageEditRow & { error?: string }) | null;
  if (!res.ok || !data) {
    throw new Error(data?.error || `Neo MCP page edit failed (HTTP ${res.status}).`);
  }
  return data;
}

export async function runNeoMcpEditClientHarness(
  run: AgentRun,
  site: WordPressSite,
  contract: TaskExecutionClientRunContract,
  executionId: number,
  ctx: AgentRunHarnessContext,
  batchKey: string,
): Promise<AgentRunResult> {
  const urls = (contract.targetUrls ?? []).filter((u) => u.trim() !== "");
  const optionalPrompt = contract.optionalPrompt?.trim() ?? "";
  if (urls.length === 0) throw new Error("This Neo MCP fix has no target pages. Refresh the fix and send it again.");
  if (!optionalPrompt) throw new Error("This Neo MCP fix has no instructions to apply.");

  // Pages already edited on an earlier attempt are kept, so a retry never appends the same block twice.
  const rows: NeoMcpPageEditRow[] = (run.result?.pageEdits ?? []).filter((r) => r.ok);
  const doneUrls = new Set(rows.map((r) => r.url));

  for (const url of urls) {
    if (doneUrls.has(url)) continue;

    await ctx.onStep?.(`Editing ${url}`, "running");
    const row = await editOnePage(site, url, optionalPrompt);
    rows.push(row);
    await ctx.onStep?.(
      row.ok ? `Verified ${url}` : `Failed ${url}: ${row.error ?? "unknown error"}`,
      row.ok ? "done" : "error",
    );
    await patchTaskExecutionProgress(run.teamId, executionId, {
      stepId: "edit",
      message: `${rows.length} of ${urls.length} pages processed`,
      progress: rows.length / urls.length,
    });
    const partial = { pageEdits: [...rows], urls, batchKey };
    patchAgentRunInList(run.id, { result: { ...(run.result ?? {}), ...partial } });
    await patchAgentRun(run.teamId, run.id, { result: { ...(run.result ?? {}), ...partial } });
  }

  const okCount = rows.filter((r) => r.ok).length;
  const failCount = rows.length - okCount;
  const message = failCount === 0
    ? `Updated ${okCount} of ${urls.length} pages`
    : `Updated ${okCount} of ${urls.length} pages, ${failCount} failed`;
  const result = {
    message,
    updated: okCount,
    failed: failCount,
    postCount: okCount,
    urls,
    pageEdits: rows,
    batchKey,
  };

  await patchTaskExecutionProgress(run.teamId, executionId, {
    stepId: "complete",
    message,
    progress: 1,
  });

  const deliveryResult = await completeAgentRunExecution({
    run,
    teamId: run.teamId,
    executionId,
    contract,
    saveLocalArchive: effectiveSaveLocalArchive("neo_mcp_edit", contract),
    ok: failCount === 0,
    result,
    summaryText: message,
    tokenContext: {
      siteName: site.name,
      automationTitle: automationTitleFromRun(run),
      executionKind: "neo_mcp_edit",
      summary: message,
    },
  });

  if (okCount === 0) {
    const firstError = rows.find((r) => !r.ok)?.error ?? "unknown error";
    throw new Error(`No pages were updated. ${firstError}`);
  }

  // Retries the stat binding when creation-time correlation failed. Existing bindings are returned as-is.
  if (run.taskId > 0) void correlateTaskStat(run.teamId, run.taskId);
  return { ...result, ...deliveryResult };
}
