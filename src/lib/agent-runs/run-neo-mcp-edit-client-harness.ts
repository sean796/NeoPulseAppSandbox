import type { WordPressSite } from "@/components/integrations/types";
import type { AgentRunHarnessContext } from "@/lib/agent-runs/harness-registry";
import { patchAgentRunInList } from "@/lib/agent-runs/agent-runs-local-patch";
import { completeAgentRunExecution } from "@/lib/agent-runs/complete-agent-run-execution";
import { fetchAgentRun, patchAgentRun } from "@/lib/agent-runs-api";
import { isAgentRunCancelledLocally, markAgentRunCancelledLocally } from "@/lib/agent-runs/executor-cancellation";
import type { AgentRun, AgentRunResult, NeoMcpPageEditRow } from "@/lib/agent-runs-types";
import { automationTitleFromRun } from "@/lib/automation-email-delivery";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { effectiveSaveLocalArchive } from "@/lib/schedule-output-destination";
import { correlateTaskStat, patchTaskExecutionProgress } from "@/lib/tasks-api";
import type { TaskExecutionClientRunContract } from "@/lib/tasks-types";
import { backendApiUrl } from "@/lib/wordpress-api/connection";

function shortTargetLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : parsed.hostname;
  } catch {
    return url;
  }
}

/** One target per request so the server OpenRouter + Neo MCP loop streams live steps and returns proof. */
async function runNeoMcpTarget(args: {
  site: WordPressSite;
  url: string;
  jobTitle: string;
  optionalPrompt: string;
  runId: number;
  signal?: AbortSignal;
}): Promise<NeoMcpPageEditRow> {
  const res = await fetch(backendApiUrl("/neo-mcp-page-edit/run"), {
    method: "POST",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    signal: args.signal,
    body: JSON.stringify({
      siteId: args.site.id,
      url: args.url,
      jobTitle: args.jobTitle,
      optionalPrompt: args.optionalPrompt,
      runId: args.runId,
    }),
  });
  const data = (await res.json().catch(() => null)) as (NeoMcpPageEditRow & { error?: string }) | null;
  if (!res.ok || !data) {
    throw new Error(data?.error || `Neo MCP job failed (HTTP ${res.status}).`);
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
  const rawUrls = (contract.targetUrls ?? []).filter((u) => u.trim() !== "");
  const urls = rawUrls.length > 0 ? rawUrls : [site.siteUrl].filter((u) => u.trim() !== "");
  const optionalPrompt = contract.optionalPrompt?.trim() ?? "";
  const jobTitle =
    contract.jobTitle?.trim()
    || run.taskTitle?.trim()
    || run.title?.trim()
    || "Neo MCP job";

  if (urls.length === 0) throw new Error("This Neo MCP job has no target site or page URL.");
  if (!optionalPrompt) throw new Error("This Neo MCP job has no instructions to apply.");

  // Targets already completed on an earlier attempt are kept so retries do not repeat work.
  const rows: NeoMcpPageEditRow[] = (run.result?.pageEdits ?? []).filter((r) => r.ok);
  const doneUrls = new Set(rows.map((r) => r.url));
  const loggedStepKeys = new Set<string>();
  let runDeleted = false;

  const isStopped = () =>
    runDeleted || Boolean(ctx.signal?.aborted) || isAgentRunCancelledLocally(run.id, run.teamId);

  const syncLiveSteps = async () => {
    if (isStopped()) return;
    const latest = await fetchAgentRun(run.teamId, run.id);
    if (latest === null || latest.status === "cancelled") {
      runDeleted = true;
      markAgentRunCancelledLocally(run.id, run.teamId);
      console.warn(`[Neo MCP] Run #${run.id} stopped (deleted or cancelled) — aborting.`);
      return;
    }
    if (!latest.steps?.length) return;
    patchAgentRunInList(run.id, { steps: latest.steps });
    for (const s of latest.steps) {
      const key = `${s.stepIndex}:${s.label}`;
      if (loggedStepKeys.has(key)) continue;
      loggedStepKeys.add(key);
      console.log(`[Neo MCP] STEP #${s.stepIndex} (${s.status}): ${s.label}`);
    }
  };

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (doneUrls.has(url)) continue;
    if (isStopped() || (await ctx.isCancelled?.())) {
      console.warn(`[Neo MCP] ABORTED before ${url}`);
      throw new Error("Neo MCP job cancelled.");
    }

    const targetLabel = shortTargetLabel(url);
    const startedAt = Date.now();
    console.log(`[Neo MCP] START (${i + 1}/${urls.length})`, {
      runId: run.id,
      site: site.name,
      jobTitle,
      url,
    });

    const targetAbort = new AbortController();
    const onOuterAbort = () => targetAbort.abort();
    ctx.signal?.addEventListener("abort", onOuterAbort, { once: true });

    await ctx.onStep?.(`Neo MCP is working on: ${jobTitle} (${targetLabel})`, "running");
    const poll = setInterval(() => {
      if (isStopped()) {
        clearInterval(poll);
        targetAbort.abort();
        return;
      }
      void syncLiveSteps().then(() => {
        if (isStopped()) {
          clearInterval(poll);
          targetAbort.abort();
        }
      });
    }, 2000);

    let row: NeoMcpPageEditRow;
    try {
      row = await runNeoMcpTarget({
        site,
        url,
        jobTitle,
        optionalPrompt,
        runId: run.id,
        signal: targetAbort.signal,
      });
    } finally {
      clearInterval(poll);
      ctx.signal?.removeEventListener("abort", onOuterAbort);
    }

    if (isStopped()) {
      throw new Error("Neo MCP job cancelled.");
    }

    await syncLiveSteps();
    if (isStopped()) {
      throw new Error("Neo MCP job cancelled.");
    }
    rows.push(row);

    const elapsedMs = Date.now() - startedAt;
    if (row.ok) {
      console.log(`[Neo MCP] DONE (${elapsedMs}ms)`, {
        url,
        actionLabel: row.actionLabel,
        summary: row.summary,
        changes: row.changes,
        verifiedProof: row.verifiedProof,
      });
    } else {
      console.error(`[Neo MCP] FAILED (${elapsedMs}ms)`, {
        url,
        error: row.error,
        summary: row.summary,
        steps: row.steps,
      });
    }

    const action = row.actionLabel?.trim() || jobTitle;
    const summary = row.summary?.trim();
    const doneLabel = row.ok
      ? `${action}${summary && summary !== action ? ` - ${summary}` : ""} (${targetLabel})`
      : `${action} failed (${targetLabel}): ${row.error ?? "unknown error"}`;

    await ctx.onStep?.(doneLabel, row.ok ? "done" : "error");
    await patchTaskExecutionProgress(run.teamId, executionId, {
      stepId: "edit",
      message: `${jobTitle}: ${rows.length} of ${urls.length} completed`,
      progress: rows.length / urls.length,
    });
    const partial = { pageEdits: [...rows], urls, batchKey };
    patchAgentRunInList(run.id, { result: { ...(run.result ?? {}), ...partial } });
    await patchAgentRun(run.teamId, run.id, { result: { ...(run.result ?? {}), ...partial } });
  }

  const okCount = rows.filter((r) => r.ok).length;
  const failCount = rows.length - okCount;
  const message = failCount === 0
    ? `${jobTitle}: completed ${okCount} of ${urls.length}`
    : `${jobTitle}: completed ${okCount} of ${urls.length}, ${failCount} failed`;
  const result = {
    message,
    updated: okCount,
    failed: failCount,
    postCount: okCount,
    urls,
    pageEdits: rows,
    batchKey,
  };

  console.log(`[Neo MCP] SUMMARY`, { runId: run.id, message, okCount, failCount });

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
    throw new Error(`No targets were completed. ${firstError}`);
  }

  if (run.taskId > 0) void correlateTaskStat(run.teamId, run.taskId);
  return { ...result, ...deliveryResult };
}
