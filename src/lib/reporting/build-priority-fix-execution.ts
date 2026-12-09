import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";
import type { DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import type { TaskExecutionKind, TaskExecutionPayload } from "@/lib/tasks-types";

export type PriorityFixExecutionConfig = {
  executionKind: TaskExecutionKind;
  executionPayload: TaskExecutionPayload;
};

function resolveAbsoluteUrl(raw: string, siteUrl?: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const base = typeof siteUrl === "string" ? siteUrl.trim() : "";
  if (!base) return null;
  try {
    return new URL(trimmed.startsWith("/") ? trimmed : `/${trimmed}`, base).toString();
  } catch {
    return null;
  }
}

/**
 * Existing-page fixes (route neo_mcp) have no in-app runner yet, so they become
 * plain tasks with an empty execution kind. Only brand-new posts (creator_studio)
 * reach the Creator Studio pipeline.
 */
export function buildPriorityFixExecution(args: {
  siteId: string;
  siteName: string;
  siteUrl?: string;
  fix: PriorityFix;
  plan?: DetailedFixPlan | null;
}): PriorityFixExecutionConfig {
  const { siteId, siteName, siteUrl, fix, plan } = args;
  const route = plan?.route ?? fix.route;

  const resolvedUrls = (plan?.targetPages ?? [])
    .map((p) => resolveAbsoluteUrl(p, siteUrl))
    .filter((u): u is string => Boolean(u));

  const optionalPrompt = [
    plan?.execution?.optionalPrompt?.trim() || fix.title,
    plan?.reasoning?.successMetric ? `Goal: ${plan.reasoning.successMetric}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 1500);

  if (route === "neo_mcp") {
    return {
      executionKind: "",
      executionPayload: {
        siteId,
        siteUrl,
        businessName: siteName,
        targetUrls: resolvedUrls.length > 0 ? resolvedUrls : undefined,
        optionalPrompt,
      },
    };
  }

  const count = Math.max(1, Math.min(3, plan?.execution?.postCount || 1));
  return {
    executionKind: "post_creator",
    executionPayload: {
      siteId,
      siteUrl,
      businessName: siteName,
      postCount: count,
      postDestination: "draft",
      scheduleDraftOnly: true,
      featuredImage: true,
      optionalPrompt,
    },
  };
}
