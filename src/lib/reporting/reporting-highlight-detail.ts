import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { fetchGscPageAndQueryEvidence } from "@/lib/reporting/reporting-fix-plan";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

const CACHE_PREFIX = "neo-pulse-highlight-detail:v5:";

const HighlightInputSchema = z.object({
  siteName: z.string(),
  kind: z.enum(["highlight", "focus"]),
  text: z.string(),
  metricsJson: z.string(),
  publishedPagesText: z.string(),
});

const HighlightPointSchema = z.object({
  title: z.string().min(1),
  tag: z.string().min(1),
  detail: z.string().min(1),
});

export const HighlightExplanationSchema = z.object({
  whatItMeans: z.string().min(1),
  whyItMatters: z.string().min(1),
  keyStats: z.array(z.string().min(1)).min(1),
  keyDrivers: z.array(HighlightPointSchema).min(1),
  whatToWatch: z.array(HighlightPointSchema).min(1),
  nextTask: z.object({
    title: z.string().min(1),
    detail: z.string().min(1),
  }),
});

export type HighlightExplanation = z.infer<typeof HighlightExplanationSchema>;

type CachedHighlightExplanation = {
  explanation: HighlightExplanation;
  generatedAt: string;
};

function cacheKey(siteId: string, kind: "highlight" | "focus", text: string): string {
  return `${CACHE_PREFIX}${siteId}:${kind}:${text.trim().toLowerCase()}`;
}

export function readCachedHighlightExplanation(
  siteId: string,
  kind: "highlight" | "focus",
  text: string,
): CachedHighlightExplanation | null {
  try {
    const raw = localStorage.getItem(cacheKey(siteId, kind, text));

    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedHighlightExplanation;
    const validated = HighlightExplanationSchema.safeParse(parsed?.explanation);
    if (!validated.success) return null;
    return { explanation: validated.data, generatedAt: parsed.generatedAt };
  } catch {
    return null;
  }
}

const highlightDetailAgent = createPulseAgent({
  id: "reporting.overview.highlight-detail",
  label: "Reporting Highlight Explanation",
  category: "report",
  domain: "reporting",
  reason: "Explains a single client report highlight or focus point in depth using the client's metrics.",
  inputSchema: HighlightInputSchema,
  outputSchema: HighlightExplanationSchema,
  temperature: 0.2,
  buildSystemPrompt: () =>
    [
      "You are a senior SEO and digital marketing strategist explaining a single client report highlight or focus point in depth.",
      "Explain what this stat or focus point means so an account manager understands the picture, then recommend one next action.",
      "Do NOT write a multi-step plan, execution todos, or a hypothesis.",
      "Return ONLY valid JSON matching the schema: { whatItMeans, whyItMatters, keyStats, keyDrivers, whatToWatch, nextTask }. No markdown, no em dashes.",
      "- whatItMeans: 2 to 3 concise sentences explaining the highlight in plain English.",
      "- whyItMatters: 2 concise sentences explaining the business or search visibility impact.",
      "- keyStats: 3 to 5 ultra-scannable stat pills pulled directly from the client's metrics (e.g. '106,770 Impressions (+53%)', '1,116 Clicks', '1,357 Sessions (+36%)', '71.6% AI Visibility').",
      "- keyDrivers: 2 to 4 structured cards { title, tag, detail }. 'title' is a bold scannable 4 to 8 word headline, 'tag' is a 1 to 2 word source label (e.g. 'Search', 'GA4', 'GBP', 'AI Visibility', 'Seasonality'), 'detail' is 1 to 2 crisp sentences citing exact numbers.",
      "- whatToWatch: 2 to 3 structured cards { title, tag, detail } describing concrete signals to monitor next month.",
      "- nextTask: exactly one content task the account manager can approve. It must be something to publish, rewrite, or capitalize on, grounded in this highlight's numbers. title is a 4 to 8 word headline that starts with Write, Rewrite, Expand, or Add (examples: 'Rewrite titles on high-impression pages', 'Expand the page that drove the call lift'). detail is 1 to 2 sentences naming the asset and the angle: what to fix, or what winning topic to capitalize on. Do not recommend a review, audit, report pull, or 'check whether'.",
      "- LIVE SITE: Read the published page list before nextTask. If a city, neighbourhood, service-area, or product page is already listed, nextTask rewrites or expands that existing page. Never tell them to create, draft, or publish a page that is already on the site. Do not start the title with Publish or Build for a location or service-area page.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Client: ${input.siteName}`,
      `Item type: ${input.kind === "focus" ? "Next month focus" : "Client highlight"}`,
      `Statement: ${input.text}`,
      "Client metrics JSON:",
      input.metricsJson,
      "Live site evidence, including pages already published:",
      input.publishedPagesText,
      "Return the JSON explanation now.",
    ].join("\n"),
});

export async function getOrGenerateHighlightExplanation(args: {
  card: TaskSummaryClientCard;
  text: string;
  kind: "highlight" | "focus";
  signal?: AbortSignal;
}): Promise<CachedHighlightExplanation> {
  const cached = readCachedHighlightExplanation(args.card.siteId, args.kind, args.text);
  if (cached) return cached;


  const publishedPagesText = await fetchGscPageAndQueryEvidence(args.card.siteId, args.signal);
  const explanation = await highlightDetailAgent.run(
    {
      siteName: args.card.name,
      kind: args.kind,
      text: args.text,
      metricsJson: JSON.stringify(args.card.metrics ?? {}),
      publishedPagesText,
    },
    { signal: args.signal },
  );

  const entry: CachedHighlightExplanation = {
    explanation,
    generatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(cacheKey(args.card.siteId, args.kind, args.text), JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }

  return entry;
}
