import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { fetchGscPageAndQueryEvidence } from "@/lib/reporting/reporting-fix-plan";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

const CACHE_PREFIX = "neo-pulse-highlight-detail:v7:";

/** Shared channel/intent rules for highlight detail and next-task reshuffle prompts. */
export const HIGHLIGHT_INTENT_CHANNEL_PROMPT = [
  "INTENT LOCK: Classify the Statement first as one primary intent: AI Visibility (mentions, share of voice, sentiment, citations, tracked prompts), Search (GSC clicks, impressions, CTR, average position, titles/meta), GA4 (sessions, engagement), GBP (calls, Maps, local pack), or Content (completed page work).",
  "Every keyDrivers card, whatToWatch card, whyItMatters sentence, and nextTask must stay on that same primary intent. Do not pivot an AI Visibility statement into a Search CTR rewrite, and do not pivot a Search CTR statement into AI visibility advice.",
  "CHANNEL TAGS MUST MATCH THE NUMBERS: tag is the source of the stats in that card's detail. Cite GSC CTR, clicks, impressions, or position -> tag Search. Cite AI visibility %, sentiment, tracked prompts, or citations -> tag AI Visibility. Cite sessions -> tag GA4. Cite calls or Maps -> tag GBP. Never put an AI Visibility tag on a GSC CTR or click sentence.",
  "CAUSAL HONESTY: Google Search CTR does not raise AI visibility. AI visibility is whether AI answers name or cite the brand. Search CTR is whether people click organic results. You may note both in keyStats when both exist in metrics, but never claim higher CTR will grow AI visibility, and never explain an AI visibility highlight as caused by CTR.",
  "nextTask must advance the Statement's primary intent. AI Visibility statement -> Write/Rewrite/Expand/Add content that answers the tracked prompts or citation gaps (comparison FAQs, repair/service answer pages, brand-clear copy AI can quote). Search/CTR statement -> Write/Rewrite titles, meta, or on-page copy to lift CTR on high-impression pages. Never recommend a CTR title/meta rewrite as the DO NEXT for an AI visibility statement.",
].join(" ");

const HighlightInputSchema = z.object({
  siteName: z.string(),
  kind: z.enum(["highlight", "focus"]),
  text: z.string(),
  metricsJson: z.string(),
  publishedPagesText: z.string(),
  excludeTaskTitles: z.array(z.string()).optional(),
});

const HighlightPointSchema = z.object({
  title: z.string().min(1),
  tag: z.string().min(1),
  detail: z.string().min(1),
});

export const HighlightNextTaskSchema = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  pages: z.array(z.string().min(1).max(200)).min(1).max(5),
});

export type HighlightNextTask = z.infer<typeof HighlightNextTaskSchema>;

export const HighlightExplanationSchema = z.object({
  whatItMeans: z.string().min(1),
  whyItMatters: z.string().min(1),
  keyStats: z.array(z.string().min(1)).min(1),
  keyDrivers: z.array(HighlightPointSchema).min(1),
  whatToWatch: z.array(HighlightPointSchema).min(1),
  nextTask: HighlightNextTaskSchema,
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
    const raw = readScopedStorage(cacheKey(siteId, kind, text));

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
      "Return ONLY valid JSON matching the schema: { whatItMeans, whyItMatters, keyStats, keyDrivers, whatToWatch, nextTask }. nextTask is { title, detail, pages }. No markdown, no em dashes.",
      HIGHLIGHT_INTENT_CHANNEL_PROMPT,
      "- whatItMeans: 2 to 3 concise sentences explaining the highlight in plain English for its primary intent only.",
      "- whyItMatters: 2 concise sentences on the business impact of that same intent (AI presence/reputation for AI Visibility; clicks/qualified visits for Search CTR; sessions for GA4; calls/visits for GBP).",
      "- keyStats: 3 to 5 ultra-scannable stat pills pulled directly from the client's metrics (e.g. '106,770 Impressions (+53%)', '1,116 Clicks', '1,357 Sessions (+36%)', '71.6% AI Visibility'). Lead with pills that match the Statement's primary intent.",
      "- keyDrivers: 2 to 4 structured cards { title, tag, detail }. 'title' is a bold scannable 4 to 8 word headline, 'tag' is a 1 to 2 word source label (e.g. 'Search', 'GA4', 'GBP', 'AI Visibility', 'Seasonality'), 'detail' is 1 to 2 crisp sentences citing exact numbers from that tag's channel only.",
      "- whatToWatch: 2 to 3 structured cards { title, tag, detail } describing concrete signals to monitor next month for the same primary intent.",
      "- nextTask: exactly one content task the account manager can approve for the Statement's primary intent. It must be something to publish, rewrite, or capitalize on, grounded in this highlight's numbers. title is a 4 to 8 word headline that starts with Write, Rewrite, Expand, or Add. detail is 1 to 2 sentences naming the asset in plain words and the angle. Do not paste a URL path or slash slug in title or detail. pages is 1 to 5 URL paths copied verbatim from the live site page list, even when the task covers more than one page. Do not recommend a review, audit, report pull, or 'check whether'.",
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
      ...(input.excludeTaskTitles && input.excludeTaskTitles.length > 0
        ? [
            "Do NOT repeat or closely rephrase any of these already-suggested or existing task titles:",
            ...input.excludeTaskTitles.map((t) => `- ${t}`),
          ]
        : []),
      "Return the JSON explanation now.",
    ].join("\n"),
});

const highlightNextTaskAgent = createPulseAgent({
  id: "reporting.overview.highlight-next-task",
  label: "Reporting Highlight Next Task Reshuffle",
  category: "report",
  domain: "reporting",
  reason: "Generates a fresh, non-duplicate next task for a client highlight or focus point.",
  inputSchema: HighlightInputSchema,
  outputSchema: HighlightNextTaskSchema,
  temperature: 0.5,
  buildSystemPrompt: () =>
    [
      "You are a senior SEO and digital marketing strategist proposing ONE fresh content or on-page task from a client report highlight.",
      "Return ONLY valid JSON matching { title, detail, pages }. No markdown, no em dashes.",
      HIGHLIGHT_INTENT_CHANNEL_PROMPT,
      "- title: 4 to 10 word headline starting with Write, Rewrite, Expand, or Add that names at least one specific target page and the concrete goal for the Statement's primary intent.",
      "- detail: 1 to 2 sentences naming the page in plain words, the angle, and the expected outcome for that same intent. Do not paste a URL path or slash slug. Do not claim CTR will raise AI visibility.",
      "- pages: 1 to 5 URL paths copied verbatim from the live site page list, even when the task covers more than one page.",
      "- LIVE SITE: If a city, neighbourhood, service-area, or product page is already listed in the live site evidence, rewrite or expand that existing page instead of creating a duplicate.",
      "- NEVER repeat or lightly rephrase any title in the excluded list. Pick a distinct page, angle, or opportunity grounded in the metrics and live site evidence.",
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
      ...(input.excludeTaskTitles && input.excludeTaskTitles.length > 0
        ? [
            "Excluded task titles (do NOT repeat these):",
            ...input.excludeTaskTitles.map((t) => `- ${t}`),
          ]
        : []),
      "Return the JSON next task now.",
    ].join("\n"),
});

function writeCachedHighlightExplanation(
  siteId: string,
  kind: "highlight" | "focus",
  text: string,
  explanation: HighlightExplanation,
): CachedHighlightExplanation {
  const entry: CachedHighlightExplanation = {
    explanation,
    generatedAt: new Date().toISOString(),
  };
  try {
    writeScopedStorage(cacheKey(siteId, kind, text), JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
  return entry;
}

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

  return writeCachedHighlightExplanation(args.card.siteId, args.kind, args.text, explanation);
}

export async function reshuffleHighlightNextTask(args: {
  card: TaskSummaryClientCard;
  text: string;
  kind: "highlight" | "focus";
  excludeTaskTitles: string[];
  publishedPagesText?: string;
  signal?: AbortSignal;
}): Promise<CachedHighlightExplanation> {
  const publishedPagesText =
    args.publishedPagesText ?? (await fetchGscPageAndQueryEvidence(args.card.siteId, args.signal));
  const cached = readCachedHighlightExplanation(args.card.siteId, args.kind, args.text);
  const excludeSet = new Set(
    [
      ...args.excludeTaskTitles,
      ...(cached?.explanation.nextTask.title ? [cached.explanation.nextTask.title] : []),
    ]
      .map((t) => t.trim())
      .filter(Boolean),
  );
  const excludeTaskTitles = [...excludeSet];

  if (cached) {
    const nextTask = await highlightNextTaskAgent.run(
      {
        siteName: args.card.name,
        kind: args.kind,
        text: args.text,
        metricsJson: JSON.stringify(args.card.metrics ?? {}),
        publishedPagesText,
        excludeTaskTitles,
      },
      { signal: args.signal },
    );
    return writeCachedHighlightExplanation(args.card.siteId, args.kind, args.text, {
      ...cached.explanation,
      nextTask,
    });
  }

  const explanation = await highlightDetailAgent.run(
    {
      siteName: args.card.name,
      kind: args.kind,
      text: args.text,
      metricsJson: JSON.stringify(args.card.metrics ?? {}),
      publishedPagesText,
      excludeTaskTitles,
    },
    { signal: args.signal },
  );
  return writeCachedHighlightExplanation(args.card.siteId, args.kind, args.text, explanation);
}

export async function reshuffleAllHighlightTasks(args: {
  card: TaskSummaryClientCard;
  items: Array<{ text: string; kind: "highlight" | "focus" }>;
  excludeTaskTitles: string[];
  signal?: AbortSignal;
}): Promise<CachedHighlightExplanation[]> {
  if (args.items.length === 0) return [];
  const publishedPagesText = await fetchGscPageAndQueryEvidence(args.card.siteId, args.signal);
  return Promise.all(
    args.items.map((item) =>
      reshuffleHighlightNextTask({
        card: args.card,
        text: item.text,
        kind: item.kind,
        excludeTaskTitles: args.excludeTaskTitles,
        publishedPagesText,
        signal: args.signal,
      }),
    ),
  );
}
