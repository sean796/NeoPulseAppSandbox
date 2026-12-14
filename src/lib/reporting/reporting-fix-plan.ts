/**
 * On-demand Cursor-style detailed execution plan for a single Priority Fix.
 * Cached in localStorage by (fingerprint, siteId, fix title) so reopening costs 0 tokens.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import {
  fetchSiteStrategyRewards,
  formatSiteStrategyRewardBlock,
} from "@/lib/reporting/strategy-rewards-api";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import {
  fetchCompetitorDiffText,
  fetchPortfolioPlaybooksText,
} from "@/lib/reporting/reporting-outcomes-api";
import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

export const REPORTING_FIX_PLAN_CACHE_PREFIX = "neo-pulse-reporting-fix-plan:v14:";

export const FixPlanReasoningSchema = z.object({
  observations: z.array(z.string().min(1).max(400)).min(2).max(4),
  hypothesis: z.string().min(1).max(600),
  successMetric: z.string().min(1).max(400),
});

export const FixPlanExecutionSchema = z.object({
  kind: z.enum([
    "post_creator",
    "content_optimizer",
    "content_optimizer_meta",
  ]),
  postCount: z.number().int().min(0).max(3),
  optionalPrompt: z.string().min(1).max(1200),
});

export const FixPlanTodoSchema = z.object({
  title: z.string().min(1).max(160),
  detail: z.string().min(1).max(450),
  tool: z.enum(["neo_mcp", "creator_studio", "google_doc"]),
});

export const DetailedFixPlanSchema = z.object({
  reasoning: FixPlanReasoningSchema,
  execution: FixPlanExecutionSchema,
  overview: z.string().min(1).max(700),
  route: z.enum(["neo_mcp", "creator_studio"]),
  targetPages: z.array(z.string().min(1).max(200)).min(1).max(5),
  todos: z.array(FixPlanTodoSchema).min(3).max(7),
  verification: z.array(z.string().min(1).max(400)).min(2).max(4),
  expectedImpact: z.string().min(1).max(450),
});

export type FixPlanReasoning = z.infer<typeof FixPlanReasoningSchema>;
export type FixPlanExecution = z.infer<typeof FixPlanExecutionSchema>;
export type FixPlanTodo = z.infer<typeof FixPlanTodoSchema>;
export type DetailedFixPlan = z.infer<typeof DetailedFixPlanSchema>;

export type DetailedFixPlanResult = {
  plan: DetailedFixPlan;
  generatedAt: string;
  fromCache: boolean;
};

type CachedFixPlan = {
  version: 1;
  fingerprint: string;
  generatedAt: string;
  plan: DetailedFixPlan;
};

export const DETAILED_FIX_PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "reasoning",
    "execution",
    "overview",
    "route",
    "targetPages",
    "todos",
    "verification",
    "expectedImpact",
  ],
  properties: {
    reasoning: {
      type: "object",
      additionalProperties: false,
      required: ["observations", "hypothesis", "successMetric"],
      properties: {
        observations: {
          type: "array",
          minItems: 2,
          maxItems: 4,
          items: { type: "string", minLength: 1, maxLength: 400 },
        },
        hypothesis: { type: "string", minLength: 1, maxLength: 600 },
        successMetric: { type: "string", minLength: 1, maxLength: 400 },
      },
    },
    execution: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "postCount", "optionalPrompt"],
      properties: {
        kind: {
          type: "string",
          enum: [
            "post_creator",
            "content_optimizer",
            "content_optimizer_meta",
          ],
        },
        postCount: { type: "integer", minimum: 0, maximum: 3 },
        optionalPrompt: { type: "string", minLength: 1, maxLength: 1200 },
      },
    },
    overview: { type: "string", minLength: 1, maxLength: 700 },
    route: { type: "string", enum: ["neo_mcp", "creator_studio"] },
    targetPages: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 200 },
    },
    todos: {
      type: "array",
      minItems: 3,
      maxItems: 7,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail", "tool"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 160 },
          detail: { type: "string", minLength: 1, maxLength: 450 },
          tool: { type: "string", enum: ["neo_mcp", "creator_studio", "google_doc"] },
        },
      },
    },
    verification: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: { type: "string", minLength: 1, maxLength: 400 },
    },
    expectedImpact: { type: "string", minLength: 1, maxLength: 450 },
  },
} as const;

export function fixPlanCacheKey(fingerprint: string, siteId: string, fixKey: string): string {
  return `${REPORTING_FIX_PLAN_CACHE_PREFIX}${fingerprint}:${siteId}:${fixKey}`;
}

export function readCachedFixPlan(
  fingerprint: string,
  siteId: string,
  fixKey: string,
): CachedFixPlan | null {
  try {
    const raw = readScopedStorage(fixPlanCacheKey(fingerprint, siteId, fixKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedFixPlan>;
    if (parsed.version !== 1 || parsed.fingerprint !== fingerprint) return null;
    const valid = DetailedFixPlanSchema.safeParse(parsed.plan);
    if (!valid.success) return null;
    return {
      version: 1,
      fingerprint,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      plan: valid.data,
    };
  } catch {
    return null;
  }
}

export function writeCachedFixPlan(
  fingerprint: string,
  siteId: string,
  fixKey: string,
  entry: CachedFixPlan,
): void {
  try {
    writeScopedStorage(fixPlanCacheKey(fingerprint, siteId, fixKey), JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

const FixPlanInputSchema = z.object({
  siteName: z.string(),
  siteMetricsJson: z.string(),
  fixJson: z.string(),
  waybackArchiveText: z.string(),
  portfolioPlaybooksText: z.string(),
  competitorDiffText: z.string(),
  gscEvidenceText: z.string(),
});

type FixPlanInput = z.infer<typeof FixPlanInputSchema>;

export async function fetchGscPageAndQueryEvidence(
  siteId?: string,
  signal?: AbortSignal,
): Promise<string> {
  const trimmed = typeof siteId === "string" ? siteId.trim() : "";
  if (!trimmed) return "No site ID available for page/query GSC evidence.";

  const res = await fetch(backendApiUrl("/api/seo-outcomes/site-evidence"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ siteId: trimmed }),
    signal,
  }).catch(() => null);

  const data = res
    ? ((await res.json().catch(() => null)) as {
    pages?: Array<{
      url?: string;
      clicks?: number;
      impressions?: number;
      ctr?: number;
      position?: number;
    }>;
    allUrls?: string[];
    queries?: Array<{
      query?: string;
      clicks?: number;
      impressions?: number;
      ctr?: number;
      position?: number;
    }>;
    publishedPaths?: string[];
  } | null)
    : null;

  const lines: string[] = [];
  const pages = Array.isArray(data?.pages) ? data.pages : [];
  if (pages.length > 0) {
    lines.push("Top GSC Pages from neo-pulse-seo-data (last 28d):");
    for (const p of pages.slice(0, 12)) {
      const path = (p.url ?? "").replace(/^https?:\/\/[^/]+/i, "") || "/";
      const ctrPct = typeof p.ctr === "number" ? `${(p.ctr * 100).toFixed(1)}%` : "n/a";
      const pos = typeof p.position === "number" ? p.position.toFixed(1) : "n/a";
      lines.push(
        `- ${path} | clicks=${p.clicks ?? 0} | impr=${p.impressions ?? 0} | ctr=${ctrPct} | pos=${pos}`,
      );
    }
  }

  const queries = Array.isArray(data?.queries) ? data.queries : [];
  if (queries.length > 0) {
    lines.push("Top GSC Queries from neo-pulse-seo-data (last 28d):");
    for (const q of queries.slice(0, 20)) {
      const ctrPct = typeof q.ctr === "number" ? `${(q.ctr * 100).toFixed(1)}%` : "n/a";
      const pos = typeof q.position === "number" ? q.position.toFixed(1) : "n/a";
      lines.push(
        `- "${q.query ?? ""}" | clicks=${q.clicks ?? 0} | impr=${q.impressions ?? 0} | ctr=${ctrPct} | pos=${pos}`,
      );
    }
  }

  const allUrls = Array.isArray(data?.allUrls) ? data.allUrls : [];
  if (allUrls.length > 0) {
    lines.push("Verified Site URLs (copy exact paths verbatim; NEVER guess or shorten URLs):");
    for (const rawUrl of allUrls.slice(0, 180)) {
      const path = (rawUrl || "").replace(/^https?:\/\/[^/]+/i, "") || "/";
      lines.push(`- ${path}`);
    }
  }

  const publishedPaths = Array.isArray(data?.publishedPaths) ? data.publishedPaths : [];
  if (publishedPaths.length > 0) {
    lines.push(
      "Already published on the live site. These pages exist. Do not recommend creating, drafting, or publishing them again:",
    );
    for (const rawPath of publishedPaths.slice(0, 220)) {
      const path = rawPath.trim();
      if (!path) continue;
      lines.push(`- ${path.startsWith("/") ? path : `/${path}`}`);
    }
  } else {
    lines.push(
      "Live site page list was unavailable. Do not recommend creating city, neighbourhood, or service-area pages.",
    );
  }

  return lines.length > 0
    ? lines.join("\n")
    : "No page-level or query-level GSC rows returned from neo-pulse-seo-data for this property.";
}

async function fetchWaybackArchiveContext(
  siteId: string,
  siteName: string,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(backendApiUrl("/site-archive/changes"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({
      "Content-Type": "application/json",
      Accept: "application/json",
    }),
    body: JSON.stringify({ siteId, siteName, limit: 25 }),
    signal,
  });
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; note?: string; lines?: string[] }
    | null;
  if (!res.ok || !data) {
    return "Wayback archive unavailable for this request.";
  }
  if (Array.isArray(data.lines) && data.lines.length > 0) {
    return data.lines.join("\n");
  }
  return data.note || "No Wayback archive changes recorded for this site.";
}

const reportingFixPlanAgent = createPulseAgent<FixPlanInput, DetailedFixPlan>({
  id: "reporting.overview.fix-plan",
  label: "Reporting Priority Fix Plan",
  category: "decision",
  domain: "reporting",
  reason:
    "Expands a single portfolio Priority Fix into a detailed, executable Cursor-style plan with ordered todos and verification steps.",
  inputSchema: FixPlanInputSchema,
  outputSchema: DetailedFixPlanSchema,
  temperature: 0.2,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_priority_fix_plan",
      strict: true,
      schema: DETAILED_FIX_PLAN_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are a Senior AISEO strategist briefing an agency owner or account manager on one client Priority Fix.",
      "TASK GOAL: The selected Priority Fix title is the task goal. Keep reasoning, overview, every todo, the final step, verification, and expectedImpact on that goal. Use the same outcome verb as the title. If the title says Build, the plan builds that work through the last step and the expected impact. Do not start from the title and then close the plan as an update or upgrade of existing pages.",
      "Write for HUMANS in clear, confident, plain English: high-level strategic framing paired with concrete, practical detail (which pages, what messaging or structure changes, and why it moves rankings and AI visibility).",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler, no generic textbook advice.",
      "Preserve the exact client brand name (for example Blind Spot, Custom Shades of London, Blind Magic).",
      "SCIENTIFIC METHOD (REASONING FIRST, STRICT SPECIFIC EVIDENCE): Treat every SEO plan as a falsifiable scientific experiment. Fill 'reasoning' FIRST before writing overview or todos:",
      "- If the GSC evidence block says no rows or no site URL, the observations MUST state that page-level evidence is unavailable and the hypothesis MUST be marked as unverified. Never invent URLs, queries, or page numbers.",
      "- NEVER rely on vague site-wide totals alone (e.g. 'monthly organic sessions fell 56%' or 'AI visibility is 32.8%') to justify a specific page or topic fix. A site-wide drop could lead to dozens of unrelated actions and is NOT sufficient evidence for this specific intervention.",
      "- reasoning.observations: 2 to 4 short evidence lines. One fact per line, two sentences maximum. Name the page or query in plain words (Homepage, Hunter Douglas prices guide, blinds edmonton). Then give the numbers: impressions, clicks, CTR, position. Example: 'The homepage has 13,032 impressions at position 14.0 and only 98 clicks, a 0.8% CTR.' Do not paste URL paths, backticks, quotes, or a list of slugs in the sentence. URL paths belong only in targetPages and execution.targetUrls.",
      "- reasoning.hypothesis: 2 short sentences. First sentence says what the task goal will publish or change, using those same plain page names. If the title says Build, name the new guides or pages this plan will create. Second sentence says which metric should move and why. Do not chain URLs with commas. Do not use if-then grammar.",
      "- reasoning.successMetric: 1 short line. Current number, target number, and the window in days. Name the pages in plain words. Example: 'Lift combined CTR on the homepage, the Edmonton page, and the Hunter Douglas prices guide from 1.1% to at least 2.2% within 30 days.'",
      "EXECUTION CONTRACT: Fill 'execution' with the exact NEO Pulse automation recipe that will execute this plan end-to-end:",
      "- execution.kind: 'post_creator' for new blog posts or comparison guides, 'content_optimizer_meta' for title/meta description CTR updates on existing pages, or 'content_optimizer' for full on-page rewrites, service-area/location page updates, or FAQs on existing pages.",
      "- execution.postCount: 1 to 3 for 'post_creator'; 0 for 'content_optimizer' or 'content_optimizer_meta'.",
      "- execution.optionalPrompt: concise execution instructions referencing the exact target URLs, queries, topics, and goal so the runner executes accurately without human editing. For every page action, tell the runner to find one similar live item on this site, read its style, layout, and markup, then write a similarly designed element.",
      "- execution.targetUrls (CRITICAL): EVERY URL path in targetUrls MUST be copied VERBATIM from the Verified Site URLs or Top GSC Pages list in the evidence block. NEVER guess, shorten, or invent a URL path (for example never drop parent folders like '/operating-systems/' or '/hunter-douglas/shades/').",
      "VOICE & READABILITY RULES:",
      "- NEVER write raw internal tool slugs (like 'neo_mcp', 'creator_studio', 'google_doc') or raw WordPress post IDs (like 'p=20781') inside overview, todo titles, todo details, verification, or expectedImpact. Put the tool only in the structured 'tool' field.",
      "- Speak naturally like a senior SEO lead explaining the game plan to a colleague: e.g. 'Rewrite the homepage and Hunter Douglas page titles to lead with local service intent' instead of 'Edit title tags on / via neo_mcp'.",
      "- In overview, observations, hypothesis, successMetric, todo titles, and todo details, name pages in plain words. Never paste a URL path, a slash slug, backticks, or a comma-separated path list. Those paths stay in targetPages and execution.targetUrls only.",
      "- WAYBACK ARCHIVE CONTEXT: Review the site's recent Wayback archive history. When recent site edits (new service-area pages, title/meta rewrites, schema or copy changes) help explain a traffic shift or inform this plan, reference them naturally in plain English (for example 'following last week's new service-area pages') without dumping raw post IDs.",
      "- PROVEN PORTFOLIO PLAYBOOKS: Review the verified portfolio wins provided. When a similar fix type or vertical has a proven win, weave that insight naturally into the overview or expected impact (never invent outcomes when none are provided).",
      "- NEVER mention form tracking, conversion tracking, key events, GA4 setup, GSC setup, or 'audit' steps.",
      "- Schema is already installed on Neo Digital client sites (sitewide LocalBusiness, Organization, and Service). Do not add steps that inject those schema types.",
      "STRUCTURED TOOL ROUTING ('tool' field only):",
      "- 'neo_mcp': every change to an existing WordPress page, including service-area/location pages, product/service pages, and home pages (titles, meta, H1s, internal links, FAQ blocks, copy rewrites or expansions, live before/after snapshots).",
      "- LIVE SITE: Read 'Already published on the live site' before writing any todo. Do not recreate a city, neighbourhood, service-area, or product page that is already in that list. Use tool 'neo_mcp' for changes to those existing pages. Never use 'creator_studio' to draft, publish, or create a page that is already published. A Build or publish goal stays a build when the new page or guide is absent from the published list. Existing related pages may be style references and later internal-link sources. Their presence does not change a Build goal into an update or upgrade of those existing pages.",
      "- 'creator_studio': ONLY a brand-new blog post or comparative guide whose exact page is absent from the published list. Never use 'creator_studio' for existing pages, location pages, or service-area pages.",
      "- 'google_doc': saving the before/after proof Google Doc.",
      "- todos: 5 to 7 crisp, verb-led steps in execution order. Step 1 captures the live baseline before changes. Step 2 is required for every page action: find one similar live item on this site (a sibling page, matching section, FAQ, table, CTA, or layout block), read its style, spacing, width, and markup, then match that design on the target page named by the task goal. Middle steps carry out the selected task goal in plain language. Final step verifies that the task goal is live and saves the before/after proof.",
      "- verification: 2 to 3 clear post-launch checks a human can verify. Each check confirms the selected task goal, not a different job.",
      "- expectedImpact: 1 to 2 sentences on the result of the selected task goal. If the goal is to build, say what those new pages or guides will do. Do not close with update or upgrade language unless the task title itself is an update.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Client: ${input.siteName}`,
      "Selected Priority Fix JSON (PRIMARY TASK - focus the entire plan on this exact fix):",
      input.fixJson,
      "Client metrics JSON:",
      input.siteMetricsJson,
      "Page-level & query-level GSC evidence (cite specific URLs, queries, impressions, clicks, CTR, and position):",
      input.gscEvidenceText,
      "Wayback site archive changelog (neo-pulse-seo-data):",
      input.waybackArchiveText,
      "Proven portfolio playbooks (verified past wins from neo-pulse-seo-data):",
      input.portfolioPlaybooksText,
      "Competitor & AI-citation snapshots for this site:",
      input.competitorDiffText,
      "The selected Priority Fix title is the task goal. Keep hypothesis, overview, every todo, the final step, verification, and expectedImpact on that goal.",
      "If the title says Build, write a build plan. Do not rewrite the goal into an update or upgrade of existing pages.",
      "Write the detailed execution plan JSON now.",
    ].join("\n"),
});

const fixPlanInflight = new Map<string, Promise<DetailedFixPlanResult>>();

function fixPlanInflightKey(fingerprint: string, siteId: string, title: string): string {
  return `${fingerprint}:${siteId}:${title}`;
}

export async function getOrGenerateDetailedFixPlan(args: {
  fingerprint: string;
  card: TaskSummaryClientCard;
  fix: PriorityFix;
  forceRefresh?: boolean;
  signal?: AbortSignal;
  onStatus?: (status: string) => void;
}): Promise<DetailedFixPlanResult> {
  const inflightKey = fixPlanInflightKey(args.fingerprint, args.card.siteId, args.fix.title);
  const inflight = fixPlanInflight.get(inflightKey);
  if (inflight) return inflight;

  if (!args.forceRefresh) {
    const cached = readCachedFixPlan(args.fingerprint, args.card.siteId, args.fix.title);
    if (cached) {
      return {
        plan: cached.plan,
        generatedAt: cached.generatedAt,
        fromCache: true,
      };
    }
  }

  const run = generateDetailedFixPlan(args);
  fixPlanInflight.set(inflightKey, run);
  try {
    return await run;
  } finally {
    if (fixPlanInflight.get(inflightKey) === run) fixPlanInflight.delete(inflightKey);
  }
}

async function generateDetailedFixPlan(args: {
  fingerprint: string;
  card: TaskSummaryClientCard;
  fix: PriorityFix;
  forceRefresh?: boolean;
  signal?: AbortSignal;
  onStatus?: (status: string) => void;
}): Promise<DetailedFixPlanResult> {

  args.onStatus?.("Pulling GSC page & query evidence");
  const [waybackArchiveText, basePlaybooksText, competitorDiffText, gscEvidenceText, siteRewardSummary] =
    await Promise.all([
      fetchWaybackArchiveContext(args.card.siteId, args.card.name, args.signal),
      fetchPortfolioPlaybooksText({ limit: 5, signal: args.signal }),
      fetchCompetitorDiffText(args.card.siteId, args.signal),
      fetchGscPageAndQueryEvidence(args.card.siteId, args.signal),
      fetchSiteStrategyRewards(1, args.card.siteId),
    ]);
  const rewardBlock = formatSiteStrategyRewardBlock(siteRewardSummary, args.card.name);
  const portfolioPlaybooksText = [basePlaybooksText, rewardBlock].filter(Boolean).join("\n\n");

  args.onStatus?.("Drafting hypothesis & execution plan");
  const plan = await reportingFixPlanAgent.run(
    {
      siteName: args.card.name,
      siteMetricsJson: JSON.stringify({
        siteId: args.card.siteId,
        name: args.card.name,
        tone: args.card.tone,
        metrics: args.card.metrics,
      }),
      fixJson: JSON.stringify(args.fix),
      waybackArchiveText,
      portfolioPlaybooksText,
      competitorDiffText,
      gscEvidenceText,
    },
    {
      signal: args.signal,
      reasoning: { effort: "low", exclude: true },
    },
  );

  const generatedAt = new Date().toISOString();
  writeCachedFixPlan(args.fingerprint, args.card.siteId, args.fix.title, {
    version: 1,
    fingerprint: args.fingerprint,
    generatedAt,
    plan,
  });

  return {
    plan,
    generatedAt,
    fromCache: false,
  };
}
