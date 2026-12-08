import type { AgentConfig } from '@/types/agent-config';
import type { KeywordData } from '../keyword-types';
import type { CSVRow } from './bulk-csv-parser';
import type { BulkProcessingOptions } from '../bulk-auto-generate';
import {
  buildBulkHarnessOutlineFromAgents,
  formatOutlineTitlesForHarnessPrompt,
  stitchHarnessSections,
} from './bulk-harness-outline';
import { formatSapPageWriterBlock } from '@/lib/prompt-builders/sap-page-template';
import { formatCompetitorComparisonWriterBlock } from '@/lib/prompt-builders/competitor-comparison-page-template';
import { isCompetitorComparisonRow } from '@/lib/competitor-research/competitor-csv-row';
import { resolveHarnessHttpReferer } from '@/lib/bulk/harness-openrouter-worker-client';
import {
  assertStitchedHarnessArticle,
} from '@/lib/bulk/harness-section-validate';
import { isSkippableFaqHarnessSection, runHarnessSectionIsolated } from '@/lib/bulk/harness-section-isolation';
import { runDeterministicHarnessHtmlCleanup } from '@/lib/content-generation/harness-html-quality-control';
import { findImportedSectionBody } from '@/lib/bulk/blog-import-parser';
import {
  ensureBlogHarnessSummaryLast,
  splitBlogHarnessBodyAndOverview,
} from '@/lib/bulk/blog-harness-summary-agent';
import { buildBlogHarnessAnswerAgent } from '@/lib/bulk/blog-harness-answer-agent';
import {
  BLOG_HARNESS_RESEARCH_TITLE,
  buildBlogHarnessResearchAgent,
} from '@/lib/bulk/blog-harness-research-agent';
import {
  buildHarnessSectionAnchorMap,
  formatHarnessInPageAnchorBlock,
} from '@/lib/bulk/harness-section-anchor-ids';
import {
  assertHarnessTokenBudgetPreflight,
  computeHarnessSectionTokenBudgets,
  createHarnessTokenBudgetTracker,
  isHarnessSeoOpenerBodyAgent,
} from '@/lib/bulk/harness-section-max-tokens';
import {
  formatPageLocalContextPromptBlock,
  resolvePageLocalContext,
} from '@/lib/content-optimization/page-local-context';
import type { AIDrivenACFContext } from "@/lib/content-generation/ai-driven-post-fields-reader";
import { mergeOptimizerInstructions } from "@/lib/prompt-builders/system-user";
import { resolveAgentsForBulk } from "./bulk-blueprint-agents";
import type { HarnessPromptEnv } from '@/lib/bulk/bulk-markdown-content-harness-types';
import { agentHasIllustrativeFeature, stripTrailingCopyrightBoilerplate } from '@/lib/bulk/bulk-markdown-content-harness-utils';
import { runPressReleaseHarnessContent } from '@/lib/bulk/bulk-markdown-content-harness-press';
import { createBlogHarnessSectionRuntime } from '@/lib/bulk/bulk-markdown-content-harness-blog-section';
import { logger } from '@/lib/logger';

export type { HarnessPromptEnv } from '@/lib/bulk/bulk-markdown-content-harness-types';
export { stripTrailingCopyrightBoilerplate } from '@/lib/bulk/bulk-markdown-content-harness-utils';

export async function generateMarkdownContentHarnessed(
  blueprint: { title?: string; purpose?: string; agents: AgentConfig[] },
  row: CSVRow,
  keywordData: KeywordData,
  knowledgeFiles: Array<{ name: string; content: string }>,
  activeKnowledgeBaseText: string,
  options: BulkProcessingOptions,
  harnessRowIndex: number,
  connectedSite?: { name: string; siteUrl: string },
  wordPressPosts?: Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }>,
  siteSummary?: string,
  semrushKeywordsContext?: string,
  semrushScatterContext?: string,
  semrushExternalUrls?: string[],
  promptEnv?: HarnessPromptEnv,
): Promise<string> {
  void knowledgeFiles;
  void activeKnowledgeBaseText;
  const { buildSystemPrompt, buildBulkHarnessSectionUserPrompt, generateSingleSectionPrompt } =
    await import('../prompt-builders');
  const knowledgeBaseContext =
    typeof promptEnv?.knowledgeBaseContext === 'string' && promptEnv.knowledgeBaseContext.trim().length > 0
      ? promptEnv.knowledgeBaseContext.trim()
      : '';

  const rawAgentsForBulk = resolveAgentsForBulk(blueprint);
  if (rawAgentsForBulk.length === 0) {
    throw new Error('Harness: blueprint has no agents to generate');
  }
  const agentsForBulk = ensureBlogHarnessSummaryLast(rawAgentsForBulk, promptEnv?.contentKind);

  const isPressReleaseHarness = promptEnv?.contentKind === "press_release";
  const releaseTopic =
    promptEnv?.primaryKeyword?.trim() || row.keyword?.trim() || row.keyword_focus?.trim() || "";
  const bulkPrimaryKw =
    promptEnv?.primaryKeyword?.trim() || row.keyword?.trim() || row.keyword_focus?.trim() || "";

  // Keep symbol for bulk-row-parallel-speed / publish source scans. Deterministic cleanup only —
  // LLM QC runs after [[LINK:]] resolution in prepareHarnessContentForUpload / applyProductFactCheckResearchAndHtmlAudit.
  const finalizeStitchedHarnessHtml = async (stitchedHtml: string): Promise<string> => {
    if (isPressReleaseHarness) return stitchedHtml;
    if (/\[\[(?:LINK|EXTERNAL|SCROLL):/i.test(stitchedHtml)) {
      return stitchedHtml;
    }
    return runDeterministicHarnessHtmlCleanup(stitchedHtml, {
      currentPageUrl: promptEnv?.currentPageUrl,
    });
  };

  const sectionProgress = (message: string) => {
    options.onProgress?.(harnessRowIndex, 0, message);
  };

  const entityFromRow =
    row.entity &&
      row.entity.trim() &&
      row.entity.trim() !== 'N/A'
      ? row.entity.trim()
      : undefined;
  const harnessEntity = promptEnv?.harnessEntity?.trim();
  const entity =
    harnessEntity && harnessEntity !== 'N/A'
      ? harnessEntity
      : entityFromRow;
  const entityWikipediaUrl = row.wikipedia_url?.trim() || undefined;

  const harnessKeyword =
    promptEnv?.primaryKeyword?.trim()
    || row.keyword_focus?.trim()
    || row.keyword?.trim()
    || "";
  const harnessPageCtx = promptEnv?.wordpressSite
    ? resolvePageLocalContext({
      keyword: harnessKeyword,
      site: promptEnv.wordpressSite,
      entity,
    })
    : null;
  const harnessPageLocalBlock =
    harnessPageCtx?.primaryCity ? formatPageLocalContextPromptBlock(harnessPageCtx) : "";

  const competitorComparisonHarness = isCompetitorComparisonRow(row);
  const acfContext: AIDrivenACFContext =
    promptEnv?.acfContextOverride ??
    ({
      promptModifier: mergeOptimizerInstructions(options.optionalPrompt, row.prompt_modifier),
      keywordFocus: row.keyword_focus?.trim() || undefined,
      serviceArea: competitorComparisonHarness
        ? row.competitor_fields?.trim() || undefined
        : row.service_area_fields?.trim() || undefined,
    } satisfies AIDrivenACFContext);

  const portfolioBlocked = options.portfolioBlockedHosts;

  let systemPrompt = await buildSystemPrompt(
    knowledgeBaseContext,
    options.openRouterApiKey,
    connectedSite,
    wordPressPosts,
    promptEnv?.currentPageUrl,
    entity,
    promptEnv?.siteId,
    promptEnv?.primaryKeyword,
    siteSummary,
    semrushExternalUrls,
    portfolioBlocked,
    promptEnv?.contentKind,
    'harness_section',
    '',
    promptEnv?.llmAuditAuthorityExternalPairs,
    promptEnv?.linkTargetsPlan,
  );


  if (entity && !isPressReleaseHarness) {
    systemPrompt += competitorComparisonHarness
      ? `\n${formatCompetitorComparisonWriterBlock(entity, connectedSite?.name)}`
      : `\n${formatSapPageWriterBlock(entity)}`;
  }

  const { openRouterMaxOutputTokens } = await import("@/lib/openrouter-stream-token-limits");
  const totalBudget = openRouterMaxOutputTokens();
  const sectionMaxTokens = openRouterMaxOutputTokens();
  const httpReferer = resolveHarnessHttpReferer();
  const harnessFormat = isPressReleaseHarness ? ("markdown" as const) : ("html" as const);

  if (isPressReleaseHarness) {
    return runPressReleaseHarnessContent({
      blueprint,
      row,
      keywordData,
      options,
      harnessRowIndex,
      connectedSite,
      wordPressPosts,
      semrushKeywordsContext,
      semrushScatterContext,
      semrushExternalUrls,
      promptEnv,
      agentsForBulk,
      systemPrompt,
      totalBudget,
      httpReferer,
      harnessFormat,
      releaseTopic,
      entity,
      acfContext,
      portfolioBlocked,
      competitorComparisonHarness,
      buildBulkHarnessSectionUserPrompt,
      generateSingleSectionPrompt,
    });
  }

  const { bodyAgents, overviewAgent } = splitBlogHarnessBodyAndOverview(agentsForBulk);
  if (!overviewAgent) {
    throw new Error('Harness: missing Overview agent');
  }
  if (bodyAgents.length === 0) {
    throw new Error('Harness: no body sections to generate');
  }

  const answerAgent = buildBlogHarnessAnswerAgent();
  const researchAgent = buildBlogHarnessResearchAgent();
  const bodyOutline = buildBulkHarnessOutlineFromAgents(bodyAgents);
  const bodyAnchors = buildHarnessSectionAnchorMap(bodyOutline);
  const publishedSectionTitles = [
    'Answer',
    'Overview',
    ...bodyOutline.map((x) => x.displayTitle),
    BLOG_HARNESS_RESEARCH_TITLE,
  ];
  const totalSections = bodyAgents.length + 3;
  const outlineBlock = formatOutlineTitlesForHarnessPrompt(bodyOutline);

  const harnessTokenSlots = computeHarnessSectionTokenBudgets(
    [
      {
        sectionKey: 'Answer',
        agent: answerAgent,
        isOverview: false,
        isAnswer: true,
      },
      {
        sectionKey: 'Overview',
        agent: overviewAgent,
        isOverview: true,
        bodySectionCount: bodyAgents.length,
      },
      ...bodyAgents.map((agent, bi) => ({
        sectionKey: bodyOutline[bi]!.displayTitle,
        agent,
        isOverview: false,
        isSeoOpener: isHarnessSeoOpenerBodyAgent(agent),
        importedExcerptChars: findImportedSectionBody(row, bodyOutline[bi]!.displayTitle)?.length ?? 0,
      })),
      {
        sectionKey: BLOG_HARNESS_RESEARCH_TITLE,
        agent: researchAgent,
        isOverview: false,
        isResearch: true,
      },
    ],
    totalBudget,
  );
  assertHarnessTokenBudgetPreflight(harnessTokenSlots, totalBudget, totalSections);
  const harnessTokenBySectionKey = new Map(
    harnessTokenSlots.map((slot) => [slot.sectionKey, sectionMaxTokens]),
  );
  const tokenBudgetTracker = createHarnessTokenBudgetTracker({
    totalBudget,
    slots: harnessTokenSlots,
    onUsage: options.onHarnessTokenUsage,
  });
  const logTokenBudgetSummary = () => {
  };

  const harnessPrimaryKeyword =
    promptEnv?.primaryKeyword?.trim()
    || row.keyword_focus?.trim()
    || row.keyword?.trim()
    || keywordData.keyword?.trim()
    || "";
  const { ensureIllustrativePersonaCached, runBlogHarnessSection } = createBlogHarnessSectionRuntime({
    blueprint,
    row,
    keywordData,
    options,
    harnessRowIndex,
    connectedSite,
    wordPressPosts,
    semrushKeywordsContext,
    semrushScatterContext,
    semrushExternalUrls,
    promptEnv,
    systemPrompt,
    harnessFormat,
    releaseTopic,
    entity,
    entityWikipediaUrl,
    acfContext,
    portfolioBlocked,
    harnessPageLocalBlock,
    competitorComparisonHarness,
    outlineBlock,
    totalSections,
    publishedSectionTitles,
    tokenBudgetTracker,
    httpReferer,
    bodyAgents,
    bodyOutline,
    harnessPrimaryKeyword,
    buildBulkHarnessSectionUserPrompt,
    generateSingleSectionPrompt,
  });

  if (options.sequentialHarnessSections === true) {
    const overviewInPageAnchorBlock = formatHarnessInPageAnchorBlock(bodyAnchors, { contextOnly: true });
    const answerMaxTokens = harnessTokenBySectionKey.get("Answer");
    if (answerMaxTokens == null) {
      throw new Error("Harness: missing token budget for Answer");
    }
    const overviewMaxTokens = harnessTokenBySectionKey.get("Overview");
    if (overviewMaxTokens == null) {
      throw new Error("Harness: missing token budget for Overview");
    }
    const researchMaxTokens = harnessTokenBySectionKey.get(BLOG_HARNESS_RESEARCH_TITLE);
    if (researchMaxTokens == null) {
      throw new Error("Harness: missing token budget for Research");
    }
    let anyDropped = false;
    const answerIsolated = await runHarnessSectionIsolated({
      title: "Answer",
      onProgress: sectionProgress,
      run: () =>
        runBlogHarnessSection(answerAgent, 0, "Answer", {
          maxTokens: answerMaxTokens,
          isOverviewSection: false,
          isAnswerSection: true,
          publishedPlanIndex: 0,
          otherSectionTitles: ["Overview", ...bodyOutline.map((x) => x.displayTitle)],
        }),
    });
    if (answerIsolated.dropped || !answerIsolated.html.trim()) {
      throw new Error("Harness: Answer section failed after retry and cannot be omitted");
    }
    const sequentialPieces: string[] = [answerIsolated.html];
    const answerMd = answerIsolated.html;
    await ensureIllustrativePersonaCached(answerMd);
    const overviewIsolated = await runHarnessSectionIsolated({
      title: "Overview",
      onProgress: sectionProgress,
      run: () =>
        runBlogHarnessSection(overviewAgent, 1, "Overview", {
          maxTokens: overviewMaxTokens,
          isOverviewSection: true,
          inPageAnchorBlock: overviewInPageAnchorBlock,
          publishedPlanIndex: 1,
          otherSectionTitles: bodyOutline.map((x) => x.displayTitle),
          answerSectionHtml: answerMd,
        }),
    });
    if (overviewIsolated.dropped || !overviewIsolated.html.trim()) {
      throw new Error("Harness: Overview section failed after retry and cannot be omitted");
    }
    sequentialPieces.push(overviewIsolated.html);
    const coveredLedger: string[] = [];
    const summarizeSectionForLedger = (heading: string, html: string): string => {
      const plain = html
        .replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!plain) return "";
      const snippet = plain.slice(0, 220).trim();
      return `- ${heading}: ${snippet}${plain.length > 220 ? "..." : ""}`;
    };
    for (let bi = 0; bi < bodyAgents.length; bi++) {
      const agent = bodyAgents[bi]!;
      const o = bodyOutline[bi]!;
      const titleForCb = o.displayTitle;
      if (isSkippableFaqHarnessSection(titleForCb)) {
        logger.info(`[Bulk Harness] Skipping FAQ-titled section "${titleForCb}" (appended as flo-faq later)`);
        continue;
      }
      const otherSectionTitles = bodyOutline
        .filter((_, j) => j !== bi)
        .map((x) => x.displayTitle)
        .filter((t) => !isSkippableFaqHarnessSection(t));
      const maxTokens = harnessTokenBySectionKey.get(titleForCb);
      if (maxTokens == null) {
        throw new Error(`Harness: missing token budget for section "${titleForCb}"`);
      }
      const alreadyCoveredBlock =
        coveredLedger.length > 0
          ? [
            "--- ALREADY COVERED IN EARLIER SECTIONS (DO NOT REPEAT) ---",
            ...coveredLedger,
            "Do NOT restate the positioning, product lists, or comparisons already established above. Add only new facts, angles, categories, or criteria unique to this heading.",
            "--- END ALREADY COVERED ---",
          ].join("\n")
          : undefined;
      const bodyIsolated = await runHarnessSectionIsolated({
        title: titleForCb,
        onProgress: sectionProgress,
        run: () =>
          runBlogHarnessSection(agent, bi + 2, titleForCb, {
            maxTokens,
            isOverviewSection: false,
            publishedPlanIndex: bi + 2,
            otherSectionTitles,
            answerSectionHtml: answerMd,
            alreadyCoveredBlock,
          }),
      });
      anyDropped = anyDropped || bodyIsolated.dropped;
      sequentialPieces.push(bodyIsolated.html);
      const ledgerLine = summarizeSectionForLedger(titleForCb, bodyIsolated.html);
      if (ledgerLine) coveredLedger.push(ledgerLine);
    }
    const researchPlanIndex = bodyAgents.length + 2;
    const researchIsolated = await runHarnessSectionIsolated({
      title: BLOG_HARNESS_RESEARCH_TITLE,
      onProgress: sectionProgress,
      run: () =>
        runBlogHarnessSection(researchAgent, researchPlanIndex, BLOG_HARNESS_RESEARCH_TITLE, {
          maxTokens: researchMaxTokens,
          isOverviewSection: false,
          isResearchSection: true,
          publishedPlanIndex: researchPlanIndex,
          otherSectionTitles: bodyOutline
            .map((x) => x.displayTitle)
            .filter((t) => !isSkippableFaqHarnessSection(t)),
          answerSectionHtml: answerMd,
        }),
    });
    if (researchIsolated.dropped || !researchIsolated.html.trim()) {
      throw new Error("Harness: Research section failed after retry and cannot be omitted");
    }
    sequentialPieces.push(researchIsolated.html);
    const sequentialHtml = stripTrailingCopyrightBoilerplate(stitchHarnessSections(sequentialPieces));
    if (!sequentialHtml?.trim()) {
      throw new Error("Harness: stitched article is empty");
    }
    const requireIllustrative = !anyDropped && bodyAgents.some(agentHasIllustrativeFeature);
    assertStitchedHarnessArticle(sequentialHtml, { requireIllustrative, requireResearch: true });
    logTokenBudgetSummary();
    return finalizeStitchedHarnessHtml(sequentialHtml);
  }

  const overviewInPageAnchorBlock = formatHarnessInPageAnchorBlock(bodyAnchors, { contextOnly: true });
  const answerMaxTokens = harnessTokenBySectionKey.get('Answer');
  if (answerMaxTokens == null) {
    throw new Error('Harness: missing token budget for Answer');
  }
  const overviewMaxTokens = harnessTokenBySectionKey.get('Overview');
  if (overviewMaxTokens == null) {
    throw new Error('Harness: missing token budget for Overview');
  }
  const researchMaxTokens = harnessTokenBySectionKey.get(BLOG_HARNESS_RESEARCH_TITLE);
  if (researchMaxTokens == null) {
    throw new Error('Harness: missing token budget for Research');
  }

  // Answer first, then lock illustrative persona to Answer, then Overview + Research + body in parallel with Answer grounding.
  const answerIsolated = await runHarnessSectionIsolated({
    title: "Answer",
    onProgress: sectionProgress,
    run: () =>
      runBlogHarnessSection(answerAgent, 0, 'Answer', {
        maxTokens: answerMaxTokens,
        isOverviewSection: false,
        isAnswerSection: true,
        publishedPlanIndex: 0,
        otherSectionTitles: ['Overview', ...bodyOutline.map((x) => x.displayTitle), BLOG_HARNESS_RESEARCH_TITLE],
      }),
  });
  if (answerIsolated.dropped || !answerIsolated.html.trim()) {
    throw new Error("Harness: Answer section failed after retry and cannot be omitted");
  }
  const answerMd = answerIsolated.html;
  await ensureIllustrativePersonaCached(answerMd);

  const researchPlanIndex = bodyAgents.length + 2;
  const [overviewIsolated, researchIsolated, ...bodyIsolated] = await Promise.all([
    runHarnessSectionIsolated({
      title: "Overview",
      onProgress: sectionProgress,
      run: () =>
        runBlogHarnessSection(overviewAgent, 1, 'Overview', {
          maxTokens: overviewMaxTokens,
          isOverviewSection: true,
          inPageAnchorBlock: overviewInPageAnchorBlock,
          publishedPlanIndex: 1,
          otherSectionTitles: bodyOutline.map((x) => x.displayTitle),
          answerSectionHtml: answerMd,
        }),
    }),
    runHarnessSectionIsolated({
      title: BLOG_HARNESS_RESEARCH_TITLE,
      onProgress: sectionProgress,
      run: () =>
        runBlogHarnessSection(researchAgent, researchPlanIndex, BLOG_HARNESS_RESEARCH_TITLE, {
          maxTokens: researchMaxTokens,
          isOverviewSection: false,
          isResearchSection: true,
          publishedPlanIndex: researchPlanIndex,
          otherSectionTitles: bodyOutline
            .map((x) => x.displayTitle)
            .filter((t) => !isSkippableFaqHarnessSection(t)),
          answerSectionHtml: answerMd,
        }),
    }),
    ...bodyAgents.flatMap((agent, bi) => {
      const titleForCb = bodyOutline[bi]!.displayTitle;
      if (isSkippableFaqHarnessSection(titleForCb)) {
        logger.info(`[Bulk Harness] Skipping FAQ-titled section "${titleForCb}" (appended as flo-faq later)`);
        return [];
      }
      const otherSectionTitles = bodyOutline
        .filter((_, j) => j !== bi)
        .map((x) => x.displayTitle)
        .filter((t) => !isSkippableFaqHarnessSection(t));
      const maxTokens = harnessTokenBySectionKey.get(titleForCb);
      if (maxTokens == null) {
        throw new Error(`Harness: missing token budget for section "${titleForCb}"`);
      }
      return [
        runHarnessSectionIsolated({
          title: titleForCb,
          onProgress: sectionProgress,
          run: () =>
            runBlogHarnessSection(agent, bi + 2, titleForCb, {
              maxTokens,
              isOverviewSection: false,
              publishedPlanIndex: bi + 2,
              otherSectionTitles,
              answerSectionHtml: answerMd,
            }),
        }),
      ];
    }),
  ]);

  if (overviewIsolated.dropped || !overviewIsolated.html.trim()) {
    throw new Error("Harness: Overview section failed after retry and cannot be omitted");
  }
  if (researchIsolated.dropped || !researchIsolated.html.trim()) {
    throw new Error("Harness: Research section failed after retry and cannot be omitted");
  }
  const anyDropped = bodyIsolated.some((p) => p.dropped);
  const stitched = stitchHarnessSections([
    answerIsolated.html,
    overviewIsolated.html,
    ...bodyIsolated.map((p) => p.html),
    researchIsolated.html,
  ]);
  if (!stitched?.trim()) {
    throw new Error("Harness: stitched article is empty");
  }
  const html = stripTrailingCopyrightBoilerplate(stitched);
  const requireIllustrativeParallel = !anyDropped && bodyAgents.some(agentHasIllustrativeFeature);
  assertStitchedHarnessArticle(html, { requireIllustrative: requireIllustrativeParallel, requireResearch: true });
  logTokenBudgetSummary();
  return finalizeStitchedHarnessHtml(html);
}
