import { useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from "react";
import { logger } from "@/lib/logger";
import { flushAllAgentRunCheckpointPatches } from "@/lib/agent-runs/agent-run-checkpoint";
import { agentRunIsServerExecution } from "@/lib/agent-runs/agent-run-display";
import { resolveAgentRunRecipeKey } from "@/lib/agent-runs/agent-run-navigation";
import {
  hasTerminalRuns,
  hydrateAgentRunCancellationsForTeam,
} from "@/lib/agent-runs/executor";
import type { AgentRun } from "@/lib/agent-runs-types";
import type { AgentRunListPatch } from "@/lib/agent-runs/agent-runs-local-patch";
import {
  advanceServerAgentRun,
  warmInventoryForServerPostCreatorRun,
} from "@/lib/agent-runs/run-server-post-creator-upload";
import type { useWordPressSites } from "@/hooks/use-wordpress-sites";

type UseAgentRunsLifecycleParams = {
  teamId: number | null;
  runs: AgentRun[];
  runsRef: { current: AgentRun[] };
  selectedRunId: number | null;
  setSelectedRunId: Dispatch<SetStateAction<number | null>>;
  setRuns: Dispatch<SetStateAction<AgentRun[]>>;
  sites: ReturnType<typeof useWordPressSites>["sites"];
  patchRunInList: (runId: number, patch: AgentRunListPatch) => void;
  refreshRuns: () => Promise<void>;
};

export function useAgentRunsLifecycle({
  teamId,
  runs,
  runsRef,
  selectedRunId,
  setSelectedRunId,
  setRuns,
  sites,
  patchRunInList,
  refreshRuns,
}: UseAgentRunsLifecycleParams) {
  useEffect(() => {
    if (!teamId) {
      setRuns([]);
      return;
    }
    hydrateAgentRunCancellationsForTeam(teamId);
    void refreshRuns();
    // Fetch once per team; local patches handle run updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId]);

  useEffect(() => {
    if (!teamId) return;
    const flush = () => {
      void flushAllAgentRunCheckpointPatches(teamId);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [teamId]);

  const serverProcessInFlight = useRef(new Set<number>());

  useEffect(() => {
    if (!teamId) return;
    for (const run of runs) {
      if (
        (run.status === "queued" || run.status === "running") &&
        agentRunIsServerExecution(run) &&
        resolveAgentRunRecipeKey(run) !== "semrush_safe_fix" &&
        resolveAgentRunRecipeKey(run) !== "posts_content_gap_check" &&
        resolveAgentRunRecipeKey(run) !== "entities_content_gap_check" &&
        resolveAgentRunRecipeKey(run) !== "money_page_internal_links" &&
        resolveAgentRunRecipeKey(run) !== "editorial_content_audit" &&
        resolveAgentRunRecipeKey(run) !== "fact_checker" &&
        resolveAgentRunRecipeKey(run) !== "html_proof" &&
        resolveAgentRunRecipeKey(run) !== "originality_authority" &&
        resolveAgentRunRecipeKey(run) !== "aiseo_blog_audit" &&
        resolveAgentRunRecipeKey(run) !== "cannibalization_audit" &&
        resolveAgentRunRecipeKey(run) !== "nap_contact_link_check" &&
        resolveAgentRunRecipeKey(run) !== "hunter_douglas_sitemap_optimizer" &&
        !serverProcessInFlight.current.has(run.id)
      ) {
        serverProcessInFlight.current.add(run.id);
        void warmInventoryForServerPostCreatorRun(run, sites);
        void advanceServerAgentRun(teamId, run, sites)
          .then((latest) => {
            patchRunInList(run.id, latest);
          })
          .catch((err) => {
            logger.error("[Agent runs] Server run advance failed:", err);
          })
          .finally(() => {
            serverProcessInFlight.current.delete(run.id);
          });
      }
    }
  }, [patchRunInList, runs, sites, teamId]);

  useEffect(() => {
    if (!teamId) return;
    const tick = async () => {
      const active = runsRef.current.filter(
        (run) =>
          agentRunIsServerExecution(run) &&
          resolveAgentRunRecipeKey(run) !== "semrush_safe_fix" &&
          resolveAgentRunRecipeKey(run) !== "posts_content_gap_check" &&
          resolveAgentRunRecipeKey(run) !== "entities_content_gap_check" &&
          resolveAgentRunRecipeKey(run) !== "money_page_internal_links" &&
          resolveAgentRunRecipeKey(run) !== "editorial_content_audit" &&
          resolveAgentRunRecipeKey(run) !== "fact_checker" &&
          resolveAgentRunRecipeKey(run) !== "html_proof" &&
          resolveAgentRunRecipeKey(run) !== "originality_authority" &&
          resolveAgentRunRecipeKey(run) !== "aiseo_blog_audit" &&
          resolveAgentRunRecipeKey(run) !== "cannibalization_audit" &&
          resolveAgentRunRecipeKey(run) !== "nap_contact_link_check" &&
          resolveAgentRunRecipeKey(run) !== "hunter_douglas_sitemap_optimizer" &&
          (run.status === "queued" || run.status === "running"),
      );
      if (active.length === 0) return;
      await Promise.all(
        active.map(async (run) => {
          try {
            const latest = await advanceServerAgentRun(teamId, run, sites);
            patchRunInList(run.id, latest);
          } catch (err) {
            logger.error("[Agent runs] Server run advance failed:", err);
          }
        }),
      );
    };
    void tick();
    const id = window.setInterval(tick, 3000);
    return () => window.clearInterval(id);
  }, [patchRunInList, runsRef, sites, teamId]);

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? null,
    [runs, selectedRunId],
  );

  useEffect(() => {
    if (selectedRunId != null && !runs.some((run) => run.id === selectedRunId)) {
      setSelectedRunId(null);
    }
  }, [runs, selectedRunId, setSelectedRunId]);

  const hasTerminalHistory = useMemo(() => hasTerminalRuns(runs), [runs]);

  return {
    selectedRun,
    hasTerminalHistory,
  };
}
