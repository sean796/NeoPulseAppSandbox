import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";
import type { DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import type { TaskExecutionKind, TaskExecutionPayload } from "@/lib/tasks-types";

export type PriorityFixExecutionConfig = {
  executionKind: TaskExecutionKind;
  executionPayload: TaskExecutionPayload;
};

export function resolveAbsoluteUrl(raw: string, siteUrl?: string): string | null {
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

function buildFullJobDescription(fix: PriorityFix, plan?: DetailedFixPlan | null): string {
  if (!plan) {
    return fix.title.trim();
  }
  const sections: string[] = [`Job: ${fix.title.trim()}`];
  const overview = plan.overview?.trim();
  if (overview) {
    sections.push(`Overview:\n${overview}`);
  }
  const targetPages = (plan.targetPages ?? []).map((p) => p.trim()).filter(Boolean);
  if (targetPages.length > 0) {
    sections.push(`Target Pages:\n${targetPages.map((p) => `- ${p}`).join("\n")}`);
  }
  const todos = (plan.todos ?? []).filter((t) => t.title?.trim());
  if (todos.length > 0) {
    sections.push(
      `Execution Steps:\n${todos
        .map((t, idx) => `${idx + 1}. ${t.title.trim()} - ${t.detail.trim()}`)
        .join("\n")}`,
    );
  }
  const verification = (plan.verification ?? []).map((v) => v.trim()).filter(Boolean);
  if (verification.length > 0) {
    sections.push(`Verification:\n${verification.map((v) => `- ${v}`).join("\n")}`);
  }
  const goal = plan.reasoning?.successMetric?.trim();
  if (goal) {
    sections.push(`Goal: ${goal}`);
  }
  const extraPrompt = plan.execution?.optionalPrompt?.trim();
  if (extraPrompt && extraPrompt !== fix.title.trim() && extraPrompt !== overview) {
    sections.push(`Additional Execution Notes:\n${extraPrompt}`);
  }
  return sections.join("\n\n").slice(0, 6000);
}

/**
 * Existing-page fixes (route neo_mcp) run the Neo MCP page edit against each target URL.
 * Only brand-new posts (creator_studio) reach the Creator Studio pipeline.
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

  const optionalPrompt = buildFullJobDescription(fix, plan);

  if (route === "neo_mcp") {
    return {
      executionKind: "neo_mcp_edit",
      executionPayload: {
        siteId,
        siteUrl,
        businessName: siteName,
        jobTitle: fix.title.trim(),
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
      postDestination: "publish",
      scheduleDraftOnly: false,
      featuredImage: true,
      optionalPrompt,
    },
  };
}
