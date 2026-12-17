import type { AgentConfig } from "@/types/agent-config";
import type { WordPressSite } from "@/components/integrations/types";
import { logger } from "@/lib/logger";
import { markdownToHtml } from "@/lib/markdown-to-html";
import { buildBulkHarnessOutlineFromAgents } from "@/lib/bulk/bulk-harness-outline";
import {
  buildHarnessSectionAnchorMap,
} from "@/lib/bulk/harness-section-anchor-ids";
import { splitBlogHarnessBodyAndOverview } from "@/lib/bulk/blog-harness-summary-agent";
import { stitchHarnessSections } from "@/lib/bulk/bulk-harness-outline";
import {
  extractOverviewSectionHtml,
  extractAnswerSectionHtml,
  enforceHarnessAnswerBeforeOverview,
  injectHarnessH2AnchorIdsForStitchedBlog,
  stripLeadingOverviewSection,
  stripLeadingAnswerSection,
} from "@/lib/overview/overview-blog-overview-prepend";
import { keepFirstAnswerParagraph } from "@/lib/overview/overview-harness-html-sections";
import { completeOverviewScrollLinks } from "@/lib/prompt-builders/overview-link-rules";
import {
  expandOverviewScrollLinkPlaceholders,
  expandOverviewScrollLinkPlaceholdersInMarkdown,
} from "@/lib/prompt-builders/overview-link-rules";
import {
  ensureOverviewBulletBoldLabels,
} from "@/lib/overview/overview-bullet-bold-labels";
import { runHarnessHtmlQualityControl } from "@/lib/content-generation/harness-html-quality-control";
import { isGeneratedContentHtml } from "@/lib/content-generation/content-format";
import {
  resolveInternalLinkPlaceholdersInHtml,
  resolveInternalLinkPlaceholdersInMarkdown,
} from "@/lib/content-generation/internal-link-placeholders";
import {
  finalizeExternalLinksInHtml,
  type ExternalLinkPair,
} from "@/lib/content-generation/external-link-placeholders";
import { repairHarnessHtmlForUpload } from "@/lib/content-generation/repair-harness-html";
import { labelMapFromAnchorTargets } from "@/lib/content-generation/harness-link-leak-repair";
import {
  applyLinkTargetsPlanToHtml,
  applyLinkTargetsPlanToHtmlDeterministic,
} from "@/lib/content-generation/ensure-links-per-section";
import {
  runProductFactChecker,
} from "@/lib/content-generation/product-fact-checker";
import {
  insertResearchAndFactCheckingDisclosure,
  mergeVerifiedPrimarySourceUrls,
} from "@/lib/overview/overview-research-disclosure";
import { promoteFactSourceMarkdownLinks } from "@/lib/content-generation/fact-source-markdown-link";
import { stripModelScratchpad } from "@/lib/overview/strip-model-scratchpad";
import { reviewBlogHtmlBeforeUpload } from "@/lib/overview/review-blog-html-before-upload";
import {
  buildFactCheckQueriesFromClaims,
  fetchDfsGoogleSearchEvidenceForQueries,
} from "@/lib/content-generation/dfs-google-search-evidence";
import type { FaqEntry } from "@/lib/faq-entries";

/** Mandatory Research References floor: paragraph alone is not enough. */
const RESEARCH_REFERENCE_MIN = 3;

/**
 * Ensure Research References have primary-source URLs.
 * Scrape / verified first; DataForSEO organic fill when under the floor.
 */
export async function resolveResearchReferenceUrls(params: {
  html: string;
  site: WordPressSite;
  topic: string;
  verifiedSourceUrls: string[];
}): Promise<string[]> {
  const merged = mergeVerifiedPrimarySourceUrls({
    html: params.html,
    clientSiteUrl: params.site.siteUrl,
    verifiedSourceUrls: params.verifiedSourceUrls,
  });
  if (merged.length >= RESEARCH_REFERENCE_MIN) return merged;

  const topic = params.topic.trim() || "product research";
  const brand = params.site.name?.trim() || "";
  const year = new Date().getUTCFullYear();
  const queries = buildFactCheckQueriesFromClaims(
    [
      `${topic} manufacturer specifications`,
      `${brand} ${topic} official documentation`.trim(),
      `${topic} installation standards ${year}`,
    ].filter((q) => q.replace(/\s+/g, " ").trim().length > 0),
    {
      keyword: topic,
      city: "",
      maxQueries: 3,
      latestYear: year,
    },
  );
  const clientHost = (() => {
    try {
      return new URL(params.site.siteUrl.trim()).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      return "";
    }
  })();
  const evidence = await fetchDfsGoogleSearchEvidenceForQueries({
    queries,
    site: params.site,
    excludeHost: clientHost || undefined,
    maxResults: 8,
  });
  return mergeVerifiedPrimarySourceUrls({
    html: params.html,
    clientSiteUrl: params.site.siteUrl,
    verifiedSourceUrls: [...params.verifiedSourceUrls, ...evidence.urls],
  });
}
export type HarnessUploadPrepWordPressPost = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  link: string;
  date_gmt: string;
  collection?: string;
  postType?: string;
};

/** Add scope="col" to thead th cells that lack a scope attribute. */
export function ensureTheadThScopeCol(html: string): string {
  return (html ?? "").replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi, (theadBlock) =>
    theadBlock.replace(/<th(\s[^>]*)?>/gi, (full, attrs: string | undefined) => {
      const attrText = attrs ?? "";
      if (/\bscope\s*=/i.test(attrText)) return full;
      if (attrText.trim()) {
        return `<th scope="col"${attrText.startsWith(" ") ? attrText : ` ${attrText}`}>`;
      }
      return '<th scope="col">';
    }),
  );
}

export type PrepareHarnessContentForUploadArgs = {
  markdownContent: string;
  blueprintAgents: AgentConfig[];
  wordPressPosts?: HarnessUploadPrepWordPressPost[];
  postsForInternalLinks?: HarnessUploadPrepWordPressPost[];
  siteId?: string;
  siteUrl?: string;
  currentPageUrl?: string;
  externalUrlPairs?: ExternalLinkPair[];
  apiKey?: string;
  keyword?: string;
  articleTitle?: string;
  model?: string;
  signal?: AbortSignal;
  linkTargetsPlan?: import("@/lib/bulk/bulk-generation-wp-inventory").LinkTargetsPlan;
  /** Blog optimize: one [[LINK]] resolve pass, no overview body re-stitch. */
  onePassOptimize?: boolean;
  /** Integrations site for macro location + client host during fact check. */
  site?: WordPressSite | null;
  /** Skip when optimize runs the checker after FAQ. */
  skipProductFactCheck?: boolean;
  /** Skip LLM HTML QC here when caller runs the single final QC pass after FAQ + disclosure. */
  skipHtmlQualityControl?: boolean;
  /** Quotes saved while harness sections were written. */
  savedClaims?: import("@/lib/content-generation/product-fact-checker").SavedFactClaim[];
  alwaysRunEditorialAudit?: boolean;
  onProgress?: (message: string) => void;
};

/**
 * Shared harness → HTML pipeline used by Prompt Generator bulk upload and Content Optimizer.
 * Expands Overview scroll links, injects body H2 anchors, resolves placeholders, repairs artifacts.
 */
export async function prepareHarnessContentForUpload(
  args: PrepareHarnessContentForUploadArgs,
): Promise<string> {
  const {
    markdownContent,
    blueprintAgents,
    wordPressPosts,
    postsForInternalLinks,
    siteId,
    siteUrl,
    currentPageUrl,
    externalUrlPairs = [],
    apiKey,
    model,
    signal,
    linkTargetsPlan,
    onePassOptimize = false,
  } = args;
  const linkCatalog = wordPressPosts ?? postsForInternalLinks;

  if (!markdownContent?.trim()) return markdownContent;

  const { bodyAgents } = splitBlogHarnessBodyAndOverview(blueprintAgents);
  const bodyAnchors = buildHarnessSectionAnchorMap(buildBulkHarnessOutlineFromAgents(bodyAgents));
  const scrollLabelById = labelMapFromAnchorTargets(
    bodyAnchors.map((entry) => ({ id: entry.anchorId, label: entry.displayTitle })),
  );
  const linkLeakOpts = scrollLabelById.size ? { labelById: scrollLabelById } : undefined;

  let mdForUpload = markdownContent;
  const canResolveLinks = Boolean(siteUrl && (siteId || linkCatalog?.length));
  const inputIsHtml = isGeneratedContentHtml(markdownContent);
  if (canResolveLinks && siteUrl && !inputIsHtml) {
    mdForUpload = await resolveInternalLinkPlaceholdersInMarkdown(mdForUpload, {
      siteId,
      siteUrl,
      currentPageUrl,
      wordPressPosts: linkCatalog,
      apiKey,
      model,
      signal,
      linkTargetsPlan,
    });
  }

  mdForUpload = expandOverviewScrollLinkPlaceholdersInMarkdown(mdForUpload);

  let htmlContent = inputIsHtml
    ? expandOverviewScrollLinkPlaceholders(mdForUpload)
    : await markdownToHtml(mdForUpload);

  htmlContent = stripModelScratchpad(htmlContent);

  htmlContent = injectHarnessH2AnchorIdsForStitchedBlog(htmlContent, bodyAnchors);

  if ((canResolveLinks && siteUrl && inputIsHtml) || htmlContent.includes("[[LINK:")) {
    htmlContent = await resolveInternalLinkPlaceholdersInHtml(htmlContent, {
      siteId,
      siteUrl: siteUrl ?? "",
      currentPageUrl,
      wordPressPosts: linkCatalog,
      apiKey,
      model,
      signal,
      linkTargetsPlan,
    });
  }

  htmlContent = finalizeExternalLinksInHtml(htmlContent, externalUrlPairs);

  if (siteUrl && linkCatalog?.length) {
    if (linkTargetsPlan) {
      htmlContent = applyLinkTargetsPlanToHtmlDeterministic({
        htmlContent,
        linkTargetsPlan,
        wordPressPosts: linkCatalog,
        currentPageUrl,
        siteUrl,
      });
    }
    if (apiKey?.trim()) {
      htmlContent = await applyLinkTargetsPlanToHtml({
        htmlContent,
        linkTargetsPlan,
        wordPressPosts: linkCatalog,
        currentPageUrl,
        siteUrl,
        apiKey,
        siteId,
        model,
        signal,
      });
    }
  }

  htmlContent = repairHarnessHtmlForUpload(htmlContent, linkLeakOpts);

  if (bodyAnchors.length > 0) {
    const overviewSection = extractOverviewSectionHtml(htmlContent);
    if (overviewSection) {
      let fixedOverview = completeOverviewScrollLinks(overviewSection, bodyAnchors);
      fixedOverview = ensureOverviewBulletBoldLabels(fixedOverview);
      fixedOverview = repairHarnessHtmlForUpload(fixedOverview, linkLeakOpts);
      const answerSection = extractAnswerSectionHtml(htmlContent);
      const bodyOnly = stripLeadingOverviewSection(stripLeadingAnswerSection(htmlContent));
      const pieces: string[] = [];
      if (answerSection?.trim()) pieces.push(answerSection);
      pieces.push(fixedOverview);
      if (bodyOnly?.trim()) pieces.push(bodyOnly);
      htmlContent = stitchHarnessSections(pieces);
      htmlContent = injectHarnessH2AnchorIdsForStitchedBlog(htmlContent, bodyAnchors);
    }
  }

  htmlContent = enforceHarnessAnswerBeforeOverview(htmlContent);
  if (bodyAnchors.length > 0) {
    htmlContent = injectHarnessH2AnchorIdsForStitchedBlog(htmlContent, bodyAnchors);
  }

  htmlContent = repairHarnessHtmlForUpload(htmlContent, linkLeakOpts);
  return applyProductFactCheckResearchAndHtmlAudit({
    html: htmlContent,
    site: args.site,
    siteUrl: siteUrl ?? args.site?.siteUrl,
    currentPageUrl,
    wordPressPosts,
    postsForInternalLinks,
    skipProductFactCheck: args.skipProductFactCheck,
    skipHtmlQualityControl: args.skipHtmlQualityControl,
    alwaysRunEditorialAudit: args.alwaysRunEditorialAudit,
    keyword: args.keyword,
    articleTitle: args.articleTitle,
    savedClaims: args.savedClaims,
    externalUrlPairs,
    apiKey,
    model,
    signal,
    onProgress: args.onProgress,
    linkLeakOpts,
  });
}

/**
 * Parse finalized on-page FAQ accordion rows (`<details><summary>Q</summary>…`)
 * into FAQ entries. Empty when no usable pairs exist (Murphy: skip empty FAQPage schema).
 */
export function extractFaqEntriesFromDetailsHtml(html: string): FaqEntry[] {
  const src = html ?? "";
  if (!src.trim() || !/<details\b/i.test(src)) return [];
  const entries: FaqEntry[] = [];
  const re =
    /<details\b[^>]*>[\s\S]*?<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src)) !== null) {
    const question = String(match[1] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    const answer = String(match[2] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (!question || !answer) continue;
    entries.push({ question, answer });
  }
  return entries;
}

/**
 * FAQPage JSON object (stringified) 1:1 from finalized `<details>` FAQs.
 * Returns "" when there are no usable pairs so callers skip writing empty schema.
 */
export function buildFaqPageSchemaJsonFromDetailsHtml(html: string): string {
  const entries = extractFaqEntriesFromDetailsHtml(html);
  if (!entries.length) return "";
  const schema = {
    "@type": "FAQPage",
    metadata: {
      title: "FAQ",
      type: "template",
      isPrimary: false,
    },
    mainEntity: entries.map((e) => ({
      "@type": "Question",
      name: e.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: e.answer,
      },
    })),
  };
  return JSON.stringify(schema);
}

/**
 * Blog Ideas / Auto SEO close: fact checker, pulse-editorial-note block, then HTML audit.
 * Empty HTML is returned unchanged (no disclosure insert).
 */
export async function applyProductFactCheckResearchAndHtmlAudit(args: {
  html: string;
  site?: WordPressSite | null;
  siteUrl?: string;
  currentPageUrl?: string;
  wordPressPosts?: HarnessUploadPrepWordPressPost[];
  postsForInternalLinks?: HarnessUploadPrepWordPressPost[];
  skipProductFactCheck?: boolean;
  skipHtmlQualityControl?: boolean;
  alwaysRunEditorialAudit?: boolean;
  keyword?: string;
  articleTitle?: string;
  savedClaims?: import("@/lib/content-generation/product-fact-checker").SavedFactClaim[];
  /** Verified primary-source URLs from research / explicit external pairs for D1 disclosure. */
  verifiedSourceUrls?: string[];
  externalUrlPairs?: ExternalLinkPair[];
  apiKey?: string;
  model?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  linkLeakOpts?: Parameters<typeof repairHarnessHtmlForUpload>[1];
}): Promise<string> {
  let htmlContent = args.html;
  if (!htmlContent?.trim()) return htmlContent;

  const verifiedFromPairs = (args.externalUrlPairs ?? [])
    .map((p) => p.url?.trim())
    .filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)));
  const verifiedSourceUrls = [
    ...(args.verifiedSourceUrls ?? []),
    ...verifiedFromPairs,
  ];

  if (!args.skipProductFactCheck && args.site) {
    // Pass undefined when no section claims were pre-saved so runProductFactChecker collects
    // per-H2 claims from final HTML after editRepeatedPassages (every quote matches verbatim).
    try {
      htmlContent = await runProductFactChecker({
        html: htmlContent,
        site: args.site,
        keyword: args.keyword ?? "",
        title: args.articleTitle ?? "",
        currentPageUrl: args.currentPageUrl,
        savedClaims: args.savedClaims?.length ? args.savedClaims : undefined,
        onProgress: args.onProgress,
        signal: args.signal,
      });
    } catch (err) {
      if (args.signal?.aborted) throw err;
      // Paid content already exists: never abort the row for fact-check failures.
      logger.warn(
        "[HarnessUploadPrep] Fact checker failed; continuing with HTML:",
        err instanceof Error ? err.message : String(err),
      );
    }
    // Promote evidence markdown before scraping the Research source list.
    htmlContent = promoteFactSourceMarkdownLinks(htmlContent);
    const topic =
      args.keyword?.trim() || args.articleTitle?.trim() || "this topic";
    args.onProgress?.("Research: ensuring References links for mandatory Research section");
    try {
      const researchSourceUrls = await resolveResearchReferenceUrls({
        html: htmlContent,
        site: args.site,
        topic,
        verifiedSourceUrls,
      });
      htmlContent = insertResearchAndFactCheckingDisclosure({
        html: htmlContent,
        topic,
        author: args.site.name?.trim() || "the author",
        clientSiteUrl: args.site.siteUrl,
        verifiedSourceUrls: researchSourceUrls,
      });
    } catch (err) {
      if (args.signal?.aborted) throw err;
      logger.warn(
        "[HarnessUploadPrep] Research disclosure failed; continuing with HTML:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  if (!args.skipHtmlQualityControl && isGeneratedContentHtml(htmlContent)) {
    const linkCatalog = args.postsForInternalLinks ?? args.wordPressPosts ?? [];
    const validInternalLinks = linkCatalog
      .filter((p) => p.link?.trim())
      .map((p) => ({ url: p.link.trim(), title: p.title?.trim() || undefined }));
    htmlContent = await runHarnessHtmlQualityControl({
      html: htmlContent,
      apiKey: args.apiKey,
      model: args.model,
      siteId: args.site?.id ?? null,
      siteUrl: args.site?.siteUrl || args.siteUrl,
      currentPageUrl: args.currentPageUrl,
      validInternalLinks,
      alwaysRunEditorialAudit: args.alwaysRunEditorialAudit,
      signal: args.signal,
    });
    // Post-QC floor: restore any eligible body H2 that QC unwrapped below MIN links.
    const siteUrlForFloor = args.site?.siteUrl || args.siteUrl;
    if (args.apiKey?.trim() && siteUrlForFloor?.trim() && linkCatalog.length) {
      htmlContent = await applyLinkTargetsPlanToHtml({
        htmlContent,
        wordPressPosts: linkCatalog,
        currentPageUrl: args.currentPageUrl,
        siteUrl: siteUrlForFloor,
        apiKey: args.apiKey,
        siteId: args.site?.id,
        model: args.model,
        signal: args.signal,
      });
    }
  }
  // QC can rewrite References. Rebuild the list so own-site URLs cannot remain.
  if (!args.skipProductFactCheck && args.site) {
    const topic =
      args.keyword?.trim() || args.articleTitle?.trim() || "this topic";
    const researchSourceUrls = await resolveResearchReferenceUrls({
      html: htmlContent,
      site: args.site,
      topic,
      verifiedSourceUrls,
    });
    htmlContent = insertResearchAndFactCheckingDisclosure({
      html: htmlContent,
      topic,
      author: args.site.name?.trim() || "the author",
      clientSiteUrl: args.site.siteUrl,
      verifiedSourceUrls: researchSourceUrls,
    });
  }
  htmlContent = repairHarnessHtmlForUpload(htmlContent, args.linkLeakOpts);
  htmlContent = reviewBlogHtmlBeforeUpload(htmlContent).html;
  htmlContent = keepFirstAnswerParagraph(htmlContent);
  htmlContent = ensureTheadThScopeCol(htmlContent);
  return htmlContent;
}
