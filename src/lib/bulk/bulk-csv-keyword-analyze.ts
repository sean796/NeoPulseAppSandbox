import { mcpPostInit, resolveMcpApiBase } from "@/lib/mcp-tools";
import { formatKeyword } from "@/lib/keyword-formatter";
import {
  callMCPKeywordOverview,
  keywordsForLabsOverview,
} from "@/lib/keyword-mcp-service";
import type {
  KeywordAIAnalysis,
  KeywordAnalysisComplete,
  KeywordAnalysisOptions,
  KeywordData,
  KeywordResearchResult,
} from "@/lib/keyword-types";
import type { ConnectedSiteSummary } from "@/components/integrations/types";
import { withDataForSeoLocationCode } from "@/lib/dataforseo-location-code";
import { logger } from "@/lib/logger";
import { logBulkRunStep } from "@/lib/bulk/bulk-run-step-log";

function mcpApiBase(): string {
  return (
    resolveMcpApiBase()
  );
}

async function fetchSerpOrganicRaw(
  primaryKeyword: string,
  options: KeywordAnalysisOptions,
): Promise<unknown> {
  const serpLocation = options.location || "United States";
  const serpRequestPayload = withDataForSeoLocationCode({
    keyword: primaryKeyword,
    location_name: serpLocation,
    language_code: options.language || "en",
    depth: options.depth ?? 10,
  }) as Record<string, string | number>;
  if (options.peopleAlsoAskClickDepth != null && Number.isFinite(options.peopleAlsoAskClickDepth)) {
    serpRequestPayload.people_also_ask_click_depth = options.peopleAlsoAskClickDepth;
  }

  const serpUrl = `${mcpApiBase()}/DataForSEO_serp_organic_live_advanced`;
  logBulkRunStep("DataForSEO SERP request", {
    keyword: primaryKeyword.trim(),
    location: serpRequestPayload.location_name,
  });
  const serpResponse = await fetch(
    serpUrl,
    mcpPostInit(serpRequestPayload, { signal: AbortSignal.timeout(45_000) }),
  );
  logBulkRunStep("DataForSEO SERP response", {
    status: serpResponse.status,
    ok: serpResponse.ok,
  });

  if (serpResponse.ok) {
    return serpResponse.json();
  }
  const serpErrorText = await serpResponse.text();
  return { error: serpErrorText, status: serpResponse.status };
}

function emptyKeywordAiAnalysis(primaryKeyword: string): KeywordAIAnalysis {
  const primary = primaryKeyword.trim();
  return {
    keywordSuggestions: { primary, variations: [], longTail: [], semantic: [] },
    h2Suggestions: [],
    contentGaps: [],
    peopleAlsoAsk: [],
    researchLinks: [],
  };
}

export type AnalyzeBulkCsvKeywordInput = {
  primaryKeyword: string;
  options?: KeywordAnalysisOptions;
  openRouterApiKey?: string;
  selectedModel: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  entity?: string;
  connectedSite?: ConnectedSiteSummary;
};

/** Stateless bulk CSV keyword research: DataForSEO only. Fan-out owns the brief. */
export async function analyzeBulkCsvKeyword(
  input: AnalyzeBulkCsvKeywordInput,
): Promise<KeywordAnalysisComplete> {
  const {
    primaryKeyword,
    options = {},
    entity,
  } = input;

  const kw = primaryKeyword.trim();
  if (!kw) {
    throw new Error("Keyword is required for research");
  }

  const location = options.location || "United States";
  const language = options.language || "en";
  const labsKeyword = keywordsForLabsOverview([kw])[0] ?? kw.toLowerCase();

  logBulkRunStep("keyword research phase started", { keyword: kw, location, language });

  const [overviewRows, serpRaw] = await Promise.all([
    callMCPKeywordOverview([kw], location, language).catch((e) => {
      logger.warn("[Bulk CSV keyword analyze] DataForSEO overview failed:", e);
      return [] as KeywordData[];
    }),
    fetchSerpOrganicRaw(kw, options),
  ]);

  const extractedKeywordData =
    overviewRows.find((row) => row.keyword.toLowerCase().trim() === labsKeyword) ??
    overviewRows[0];

  const formattedPrimaryKeyword = formatKeyword(kw);
  const keywordDataForPipeline: KeywordData = extractedKeywordData?.keyword?.trim()
    ? { ...extractedKeywordData, keyword: formattedPrimaryKeyword }
    : {
        keyword: formattedPrimaryKeyword,
        difficulty: 0,
        searchVolume: 0,
        cpc: 0,
        competition: "LOW",
        intent: "informational",
        relatedKeywords: [],
        serpFeatures: [],
      };

  logBulkRunStep("keyword research DataForSEO legs finished", {
    overviewRows: overviewRows.length,
    serpError: Boolean(serpRaw && typeof serpRaw === "object" && "error" in (serpRaw as object)),
  });

  logBulkRunStep("keyword research skipping OpenRouter (fan-out brief path)");
  const keywordResult: KeywordResearchResult = {
    primaryKeyword: formattedPrimaryKeyword,
    keywordData: keywordDataForPipeline,
    semanticKeywords: [],
    searchIntent: keywordDataForPipeline.intent || "informational",
    entity: entity || undefined,
  };
  return {
    result: keywordResult,
    aiAnalysis: emptyKeywordAiAnalysis(formattedPrimaryKeyword),
    keywordsVolumeData: [],
    paaRawResponse: serpRaw,
  };
}

/** Force CSV primary keyword on a completed analysis payload. */
export function applyCsvPrimaryKeywordToResearch(
  research: KeywordAnalysisComplete,
  csvKeyword: string,
): KeywordAnalysisComplete {
  const primary = csvKeyword.trim();
  return {
    ...research,
    result: {
      ...research.result,
      primaryKeyword: primary,
      keywordData: {
        ...research.result.keywordData,
        keyword: primary,
      },
    },
  };
}
