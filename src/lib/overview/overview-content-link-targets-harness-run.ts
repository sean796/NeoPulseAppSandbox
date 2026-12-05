import {
  blogPlayLinkInventoryLabel,
  normLinkPlanSectionTitleKey,
  type LinkTargetsPlan,
} from "@/lib/bulk/bulk-generation-wp-inventory";
import { suggestAnchorFromPageTitle } from "@/lib/content-optimization/first-party-authority-prompt";
import type { ExtraTextInventoryLinkRow } from "@/lib/content-generation/extra-text-inventory-links";
import {
  matchInternalLinkQueriesToCatalog,
  normalizeInternalLinkUrl,
  type InternalLinkCatalogItem,
  type InternalLinkQuery,
} from "@/lib/content-generation/internal-link-intent-match";
import type { OptimizationFileManager } from "@/lib/optimization-file-manager";

/** One ranked inventory pick per intent query. */
const LINK_TARGETS_PICKS_PER_QUERY = 1;

export function linkRowsToCatalogItems(rows: ExtraTextInventoryLinkRow[]): InternalLinkCatalogItem[] {
  return rows.map((row) => ({
    title: row.title,
    url: row.link,
    slug: row.slug,
    collection: row.postType === "page" ? "pages" : "posts",
    postType: row.postType,
    excerpt: row.excerpt,
  }));
}

function catalogItemByUrl(
  catalog: InternalLinkCatalogItem[],
  url: string,
): InternalLinkCatalogItem | undefined {
  const key = normalizeInternalLinkUrl(url);
  return catalog.find((item) => normalizeInternalLinkUrl(item.url) === key);
}

function queryWordsFromTitle(title: string): string {
  return title
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .join(" ");
}

function baseQueryId(matchKey: string): string {
  return matchKey.split("~")[0] ?? matchKey;
}

function lookupQuery(matchKey: string, queries: InternalLinkQuery[]): InternalLinkQuery | undefined {
  const base = baseQueryId(matchKey);
  return queries.find((q) => q.id === base);
}

type LinkTargetQuerySlot = {
  suffix: "page-a" | "page-b" | "blog-a" | "blog-b" | "page-c";
  bucket: "PAGE" | "BLOG";
  queryFor: (ctx: {
    base: string;
    headWords: string;
    tailWords: string;
    keywordTail: string;
    keyword: string;
  }) => string;
};

/** Pass order: every section gets page-a then blog-a before any section takes a 3rd–5th pick. */
const LINK_TARGET_QUERY_PASSES: LinkTargetQuerySlot[] = [
  {
    suffix: "page-a",
    bucket: "PAGE",
    queryFor: ({ headWords }) => headWords,
  },
  {
    suffix: "blog-a",
    bucket: "BLOG",
    queryFor: ({ base }) => base,
  },
  {
    suffix: "page-b",
    bucket: "PAGE",
    queryFor: ({ keywordTail, base }) => keywordTail || base,
  },
  {
    suffix: "blog-b",
    bucket: "BLOG",
    queryFor: ({ tailWords }) => tailWords,
  },
  {
    suffix: "page-c",
    bucket: "PAGE",
    queryFor: ({ keyword, headWords }) => keyword || headWords,
  },
];

export function buildLinkTargetQueries(args: {
  primaryKeyword: string;
  bodySectionTitles: string[];
}): InternalLinkQuery[] {
  const keyword = args.primaryKeyword.trim();
  const sections = args.bodySectionTitles.map((t) => t.trim()).filter(Boolean);
  const perSection = sections.map((sectionTitle, i) => {
    const words = queryWordsFromTitle(sectionTitle);
    const base = words || sectionTitle;
    const tokens = base.split(/\s+/).filter(Boolean);
    const tailWords = tokens.slice(Math.max(0, tokens.length - 5)).join(" ") || base;
    const headWords = tokens.slice(0, 5).join(" ") || base;
    const keywordTail =
      keyword && tokens.length
        ? `${keyword} ${tokens.slice(0, 3).join(" ")}`.trim()
        : base;
    return { i, sectionTitle, base, headWords, tailWords, keywordTail };
  });

  const queries: InternalLinkQuery[] = [];
  for (const pass of LINK_TARGET_QUERY_PASSES) {
    for (const section of perSection) {
      queries.push({
        id: `section-${section.i}-${pass.suffix}`,
        query: pass.queryFor({
          base: section.base,
          headWords: section.headWords,
          tailWords: section.tailWords,
          keywordTail: section.keywordTail,
          keyword,
        }),
        anchor: section.sectionTitle,
        bucket: pass.bucket,
      });
    }
  }

  if (keyword) {
    queries.push({
      id: "global-page",
      query: keyword,
      anchor: keyword,
      bucket: "PAGE",
    });
  }

  return queries;
}

/**
 * Remap plan sectionHints from checklist H2 titles onto finalized blueprint body titles by index.
 * Punctuation-insensitive match so checklist vs blueprint wording drift still aligns.
 */
export function alignLinkTargetsPlanToBlueprintTitles(
  plan: LinkTargetsPlan,
  checklistTitles: string[],
  blueprintTitles: string[],
): LinkTargetsPlan {
  if (!checklistTitles.length || !blueprintTitles.length) return plan;

  const checklistKeys = checklistTitles.map((t) => normLinkPlanSectionTitleKey(t));
  const remapHint = (hint: string): string => {
    const key = normLinkPlanSectionTitleKey(hint);
    if (!key) return hint;
    const idx = checklistKeys.findIndex((k) => k === key);
    if (idx < 0) return hint;
    const next = blueprintTitles[idx]?.trim();
    return next || hint;
  };

  const remapEntry = (entry: LinkTargetsPlan["pageTargets"][number]) => ({
    ...entry,
    sectionHints: entry.sectionHints.map(remapHint),
  });

  return {
    pageTargets: plan.pageTargets.map(remapEntry),
    blogTargets: plan.blogTargets.map(remapEntry),
  };
}

export function buildLinkTargetsPlanFromMatches(args: {
  catalog: InternalLinkCatalogItem[];
  queries: InternalLinkQuery[];
  urlByQueryId: Map<string, string>;
}): LinkTargetsPlan {
  const pageTargets: LinkTargetsPlan["pageTargets"] = [];
  const blogTargets: LinkTargetsPlan["blogTargets"] = [];
  const seenEntry = new Set<string>();

  for (const [matchKey, url] of args.urlByQueryId) {
    if (!url) continue;
    const query = lookupQuery(matchKey, args.queries);
    if (!query) continue;
    const item = catalogItemByUrl(args.catalog, url);
    if (!item) continue;
    const bucket = blogPlayLinkInventoryLabel(item.collection, item.postType);
    const queryText = queryWordsFromTitle(query.query) || item.title.trim();
    const sectionHints =
      query.id.startsWith("section-") && query.anchor.trim() ? [query.anchor.trim()] : [];
    const entry = {
      url: item.url,
      title: item.title.trim() || query.anchor,
      query: queryText,
      sectionHints,
      suggestedAnchor: suggestAnchorFromPageTitle(item.title.trim() || query.anchor),
    };
    const dedupeKey = `${bucket}|${normalizeInternalLinkUrl(item.url)}|${queryText}`;
    if (seenEntry.has(dedupeKey)) continue;
    seenEntry.add(dedupeKey);
    if (bucket === "PAGE") {
      pageTargets.push(entry);
    } else {
      blogTargets.push(entry);
    }
  }

  return { pageTargets, blogTargets };
}

export function formatLinkTargetsPlanMarkdown(plan: LinkTargetsPlan): string {
  const lines: string[] = ["# Link targets", ""];
  if (plan.pageTargets.length) {
    lines.push("## Pages (product/service/commercial)", "");
    for (const entry of plan.pageTargets) {
      lines.push(`- **${entry.title}**`);
      lines.push(`  - URL: ${entry.url}`);
      lines.push(`  - Query: ${entry.query}`);
      if (entry.sectionHints.length) {
        lines.push(`  - Sections: ${entry.sectionHints.join("; ")}`);
      }
      lines.push("");
    }
  }
  if (plan.blogTargets.length) {
    lines.push("## Blog posts (informational)", "");
    for (const entry of plan.blogTargets) {
      lines.push(`- **${entry.title}**`);
      lines.push(`  - URL: ${entry.url}`);
      lines.push(`  - Query: ${entry.query}`);
      if (entry.sectionHints.length) {
        lines.push(`  - Sections: ${entry.sectionHints.join("; ")}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n").trim();
}

/** Intent match: five distinct queries per body H2 section, one pick each (~5×sections + 1 global). */
export async function runContentLinkTargetsHarness(args: {
  apiKey: string;
  siteId: string;
  primaryKeyword: string;
  bodySectionTitles: string[];
  linkPool: ExtraTextInventoryLinkRow[];
  fileManager: OptimizationFileManager;
  fileSlug: string;
  signal?: AbortSignal;
}): Promise<LinkTargetsPlan> {
  const catalog = linkRowsToCatalogItems(args.linkPool);
  if (!catalog.length) {
    throw new Error("Link targets plan: link catalog is empty.");
  }

  const queries = buildLinkTargetQueries({
    primaryKeyword: args.primaryKeyword,
    bodySectionTitles: args.bodySectionTitles,
  });

  const urlByQueryId = await matchInternalLinkQueriesToCatalog({
    apiKey: args.apiKey,
    siteId: args.siteId,
    catalog,
    queries,
    signal: args.signal,
    picksPerQuery: LINK_TARGETS_PICKS_PER_QUERY,
  });

  const plan = buildLinkTargetsPlanFromMatches({ catalog, queries, urlByQueryId });

  const jsonName = `link-targets-${args.fileSlug}.json`;
  args.fileManager.addFile(jsonName, JSON.stringify(plan, null, 2), "application/json");
  return plan;
}
