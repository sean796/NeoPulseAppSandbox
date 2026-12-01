import type { AgentConfig } from "@/types/agent-config";
import type { WordPressSite } from "@/components/integrations/types";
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
  collectMaterialClaimsFromArticleHtml,
  runProductFactChecker,
} from "@/lib/content-generation/product-fact-checker";
import { insertResearchAndFactCheckingDisclosure } from "@/lib/overview/overview-research-disclosure";
import { promoteFactSourceMarkdownLinks } from "@/lib/content-generation/fact-source-markdown-link";
import { stripModelScratchpad } from "@/lib/overview/strip-model-scratchpad";
import { reviewBlogHtmlBeforeUpload } from "@/lib/overview/review-blog-html-before-upload";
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

  if (linkTargetsPlan && siteUrl && linkCatalog?.length) {
    htmlContent = applyLinkTargetsPlanToHtmlDeterministic({
      htmlContent,
      linkTargetsPlan,
      wordPressPosts: linkCatalog,
      currentPageUrl,
      siteUrl,
    });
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
    wordPressPosts,
    postsForInternalLinks,
    skipProductFactCheck: args.skipProductFactCheck,
    skipHtmlQualityControl: args.skipHtmlQualityControl,
    alwaysRunEditorialAudit: args.alwaysRunEditorialAudit,
    keyword: args.keyword,
    articleTitle: args.articleTitle,
    savedClaims: args.savedClaims,
    apiKey,
    model,
    signal,
    onProgress: args.onProgress,
    linkLeakOpts,
  });
}

/**
 * Blog Ideas / Auto SEO close: fact checker, Research & Fact-Checking block, then HTML audit.
 * Empty HTML is returned unchanged (no disclosure insert).
 */
export async function applyProductFactCheckResearchAndHtmlAudit(args: {
  html: string;
  site?: WordPressSite | null;
  siteUrl?: string;
  wordPressPosts?: HarnessUploadPrepWordPressPost[];
  postsForInternalLinks?: HarnessUploadPrepWordPressPost[];
  skipProductFactCheck?: boolean;
  skipHtmlQualityControl?: boolean;
  alwaysRunEditorialAudit?: boolean;
  keyword?: string;
  articleTitle?: string;
  savedClaims?: import("@/lib/content-generation/product-fact-checker").SavedFactClaim[];
  apiKey?: string;
  model?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  linkLeakOpts?: Parameters<typeof repairHarnessHtmlForUpload>[1];
}): Promise<string> {
  let htmlContent = args.html;
  if (!htmlContent?.trim()) return htmlContent;

  if (!args.skipProductFactCheck && args.site) {
    // Auto SEO path: collect claims per H2 + FAQ, then the same runProductFactChecker.
    const savedClaims =
      args.savedClaims && args.savedClaims.length > 0
        ? args.savedClaims
        : await collectMaterialClaimsFromArticleHtml({
            html: htmlContent,
            siteId: args.site.id,
            apiKey: args.apiKey,
            signal: args.signal,
            onProgress: args.onProgress,
          });
    htmlContent = await runProductFactChecker({
      html: htmlContent,
      site: args.site,
      keyword: args.keyword ?? "",
      title: args.articleTitle ?? "",
      savedClaims,
      onProgress: args.onProgress,
      signal: args.signal,
    });
    // Promote evidence markdown before scraping the Research source list.
    htmlContent = promoteFactSourceMarkdownLinks(htmlContent);
    const topic =
      args.keyword?.trim() || args.articleTitle?.trim() || "this topic";
    htmlContent = insertResearchAndFactCheckingDisclosure({
      html: htmlContent,
      topic,
      author: args.site.name?.trim() || "the author",
      clientSiteUrl: args.site.siteUrl,
    });
  }

  if (!args.skipHtmlQualityControl && isGeneratedContentHtml(htmlContent)) {
    const validInternalLinks = (args.postsForInternalLinks ?? args.wordPressPosts ?? [])
      .filter((p) => p.link?.trim())
      .map((p) => ({ url: p.link.trim(), title: p.title?.trim() || undefined }));
    htmlContent = await runHarnessHtmlQualityControl({
      html: htmlContent,
      apiKey: args.apiKey,
      model: args.model,
      siteId: args.site?.id ?? null,
      siteUrl: args.site?.siteUrl || args.siteUrl,
      validInternalLinks,
      alwaysRunEditorialAudit: args.alwaysRunEditorialAudit,
      signal: args.signal,
    });
  }
  htmlContent = repairHarnessHtmlForUpload(htmlContent, args.linkLeakOpts);
  htmlContent = reviewBlogHtmlBeforeUpload(htmlContent).html;
  htmlContent = keepFirstAnswerParagraph(htmlContent);
  htmlContent = ensureTheadThScopeCol(htmlContent);
  return htmlContent;
}
