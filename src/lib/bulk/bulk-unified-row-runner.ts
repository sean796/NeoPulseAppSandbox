/**
 * Single canonical row creation path for Creator Studio and Property Skills
 * (posts + entities). Starts featured image, warehouse, and keyword research at t=0.
 */
import type { WordPressSite } from "@/components/integrations/types";
import type { KeywordAnalysisComplete, KeywordAnalysisOptions } from "@/lib/keyword-types";
import { BulkFileManager, type BulkGeneratedFile } from "@/lib/bulk-file-manager";
import type { BulkProcessingOptions } from "@/lib/bulk/bulk-auto-generate-types";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import {
  generateBlueprintAndContent,
  generateRowOutputs,
  addKeywordResearchSnapshotToBulkFiles,
} from "@/lib/bulk-auto-generate";
import { buildBlogImportKeywordResearchStub } from "@/lib/bulk/blog-import-parse";
import {
  runBulkRowFeaturedImageTask,
  resolveBulkRowFeaturedImageFlags,
} from "@/lib/bulk/bulk-row-content-image-phase";
import { loadClientSeoWarehousePromptBlock } from "@/lib/content-optimization/client-seo-warehouse-prompt";
import { loadHunterDouglasRepoPromptBlock } from "@/lib/content-optimization/hunter-douglas-repo-prompt";
import {
  fetchGoogleMapsImageForEntityWithFallback,
} from "@/lib/content-generation/google-maps-image-api";
import { sapMapsImageFileName } from "@/lib/bulk/sap-maps-media-bank";
import { resolveSiteLocationLabel } from "@/lib/llm-audit/resolve-site-location-label";
import { getStoredSites } from "@/components/integrations/storage";
import { getResearchModel, getImageModel } from "@/lib/optimization-settings-storage";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-model-defaults";
import { logger } from "@/lib/logger";

export type UnifiedBulkRowConnectedSite = {
  name: string;
  siteUrl: string;
  id?: string;
};

export type UnifiedBulkRowRunnerArgs = {
  rowIndex: number;
  row: CSVRow;
  options: BulkProcessingOptions;
  fileManager: BulkFileManager;
  connectedSite?: UnifiedBulkRowConnectedSite;
  wordPressPosts?: Array<{
    id: number;
    slug: string;
    title: string;
    excerpt: string;
    link: string;
    date_gmt: string;
  }>;
  analyzeKeyword?: (
    keyword: string,
    analysisOptions: KeywordAnalysisOptions,
  ) => Promise<KeywordAnalysisComplete | null>;
  knowledgeFiles?: Array<{ name: string; content: string }>;
  activeKnowledgeBaseText?: string;
  /** When true, skip DFS keyword research and use import stub (Property Skills default). */
  openRouterOnlyKeywordStub?: boolean;
};

async function stubAnalyzeKeyword(): Promise<KeywordAnalysisComplete | null> {
  return null;
}

function startWarehousePromise(
  options: BulkProcessingOptions,
  connectedSite?: UnifiedBulkRowConnectedSite,
): Promise<string> {
  if (options.prestartedWarehousePromise) return options.prestartedWarehousePromise;
  if (options.clientSeoWarehouseBlock?.trim()) {
    return Promise.resolve(options.clientSeoWarehouseBlock.trim());
  }
  const warehouseSiteId =
    (connectedSite as { id?: string } | undefined)?.id ??
    options.wordPressPosting?.site?.id ??
    "";
  const warehouseSiteName =
    options.wordPressPosting?.site?.name?.trim() ||
    connectedSite?.name?.trim() ||
    "";
  const siteForHd =
    options.wordPressPosting?.site ?? (connectedSite as WordPressSite | undefined);
  return Promise.all([
    loadClientSeoWarehousePromptBlock({ siteId: warehouseSiteId, siteName: warehouseSiteName }),
    loadHunterDouglasRepoPromptBlock(siteForHd),
  ]).then(([warehouseBlock, hunterDouglasRepoBlock]) =>
    [warehouseBlock, hunterDouglasRepoBlock].filter(Boolean).join("\n\n"),
  );
}

function startFeaturedImagePromise(args: {
  rowIndex: number;
  row: CSVRow;
  options: BulkProcessingOptions;
  fileManager: BulkFileManager;
  timestamp: number;
  generatedFiles: BulkGeneratedFile[];
  connectedSite?: UnifiedBulkRowConnectedSite;
}): Promise<void> {
  const { rowIndex, row, options, fileManager, timestamp, generatedFiles, connectedSite } = args;
  if (options.prestartedFeaturedImagePromise) return options.prestartedFeaturedImagePromise;

  const enrichedRow = row;
  const flags = resolveBulkRowFeaturedImageFlags(row, enrichedRow, options.featuredImageType);
  const siteId = connectedSite?.id ?? options.wordPressPosting?.site?.id;
  const keywordStub = buildBlogImportKeywordResearchStub(row);

  if (flags.useGoogleMaps && flags.entityForImage) {
    // Creator Studio may already own googleMapsImagePromise (with harness UI + file persist).
    if (options.googleMapsImagePromise) {
      return options.googleMapsImagePromise;
    }
    const entity = flags.entityForImage;
    const seedForLocation =
      row.keyword?.trim() || row.keyword_focus?.trim() || "";
    const storedSite = connectedSite
      ? getStoredSites().find(
          (s) =>
            s.siteUrl.replace(/\/+$/, "").toLowerCase() ===
            connectedSite.siteUrl.replace(/\/+$/, "").toLowerCase(),
        )
      : undefined;
    const cityLabel = resolveSiteLocationLabel(storedSite, seedForLocation) || "";
    const cityToken = cityLabel.split(",")[0]?.trim().toLowerCase() || "";
    const serpLocation =
      cityLabel && cityToken && !entity.toLowerCase().includes(cityToken)
        ? `${entity}, ${cityLabel}`
        : cityLabel || undefined;

    const mapsPromise = fetchGoogleMapsImageForEntityWithFallback(entity, serpLocation)
      .then((mapsPayload) => {
        if (!mapsPayload?.imageBase64?.trim()) return;
        const mimeType = mapsPayload.mimeType || "image/jpeg";
        const extension = mimeType === "image/jpeg" ? "jpg" : "png";
        const imageFile: BulkGeneratedFile = {
          id: BulkFileManager.createFileId(rowIndex, "image", timestamp),
          rowIndex,
          fileName: sapMapsImageFileName(entity, extension),
          content: `data:${mimeType};base64,${mapsPayload.imageBase64}`,
          mimeType,
          status: "completed",
          timestamp,
          rowData: row,
        };
        fileManager.addFile(imageFile);
        generatedFiles.push(imageFile);
      })
      .catch((err) => {
        logger.warn("[Unified row] Google Maps featured image failed (non-fatal):", err);
      });

    options.googleMapsImagePromise = mapsPromise;
    options.googleMapsImageSerpLocation = serpLocation;
    return mapsPromise;
  }

  if (!flags.useAiImagePath) {
    return Promise.resolve();
  }

  return runBulkRowFeaturedImageTask({
    rowIndex,
    row,
    enrichedRow,
    keywordData: keywordStub.keywordData,
    options,
    fileManager,
    timestamp,
    generatedFiles,
    siteId,
    pipelineResearchModel: options.selectedModel?.trim() || getResearchModel(siteId),
    pipelineImageModel: getImageModel(siteId) || DEFAULT_IMAGE_MODEL,
    entityForImage: flags.entityForImage,
    useGoogleMaps: false,
    useAiImagePath: true,
  });
}

/**
 * Canonical per-row creation: image + warehouse + keyword research at t=0, then blueprint/content/publish.
 */
export async function runUnifiedBulkRowCreation(
  args: UnifiedBulkRowRunnerArgs,
): Promise<BulkGeneratedFile[]> {
  const {
    rowIndex,
    row,
    fileManager,
    connectedSite,
    wordPressPosts,
    knowledgeFiles = [],
    activeKnowledgeBaseText = "",
  } = args;

  const timestamp = Date.now();
  const earlyGeneratedFiles: BulkGeneratedFile[] = [];
  const options: BulkProcessingOptions = { ...args.options };

  const warehousePromise = startWarehousePromise(options, connectedSite);
  options.prestartedWarehousePromise = warehousePromise;

  const featuredImagePromise = startFeaturedImagePromise({
    rowIndex,
    row,
    options,
    fileManager,
    timestamp,
    generatedFiles: earlyGeneratedFiles,
    connectedSite,
  });
  options.prestartedFeaturedImagePromise = featuredImagePromise;
  options.prestartedGeneratedFiles = earlyGeneratedFiles;

  const analyzeKeyword = args.analyzeKeyword ?? stubAnalyzeKeyword;
  const useStub =
    Boolean(args.openRouterOnlyKeywordStub) || Boolean(options.openRouterOnly);

  let keywordResearch: KeywordAnalysisComplete | null = null;
  if (useStub) {
    options.openRouterOnly = true;
    const { files } = await generateRowOutputs(
      rowIndex,
      row,
      options,
      fileManager,
      analyzeKeyword,
    );
    void files;
    const stub = buildBlogImportKeywordResearchStub(row);
    keywordResearch = {
      result: {
        primaryKeyword: stub.primaryKeyword,
        keywordData: stub.keywordData,
        semanticKeywords: [],
        searchIntent: stub.keywordData.intent || "informational",
        entity: row.entity || undefined,
      },
      aiAnalysis: stub.aiAnalysis,
      keywordsVolumeData: [],
      paaRawResponse: null,
    };
  } else {
    const { research } = await generateRowOutputs(
      rowIndex,
      row,
      options,
      fileManager,
      analyzeKeyword,
    );
    keywordResearch = research;
  }

  const stub = buildBlogImportKeywordResearchStub(row);
  const finalKeywordData = keywordResearch?.result?.keywordData ?? stub.keywordData;
  const finalAiAnalysis = keywordResearch?.aiAnalysis ?? stub.aiAnalysis;
  const volumeData = keywordResearch?.keywordsVolumeData ?? [];

  addKeywordResearchSnapshotToBulkFiles(
    rowIndex,
    row,
    fileManager,
    options,
    Date.now(),
    {
      keywordData: finalKeywordData,
      aiAnalysis: finalAiAnalysis,
      keywordsVolumeData: volumeData,
      paaRawResponse: keywordResearch?.paaRawResponse ?? null,
      primaryKeyword: row.keyword?.trim() || stub.primaryKeyword,
      semrush: null,
      intelligentMerge: null,
      primaryExternalCitationUrl: null,
    },
  );

  const blueprintFiles = await generateBlueprintAndContent(
    rowIndex,
    row,
    finalKeywordData,
    finalAiAnalysis,
    volumeData,
    keywordResearch?.paaRawResponse ?? null,
    options,
    fileManager,
    knowledgeFiles,
    activeKnowledgeBaseText,
    connectedSite,
    wordPressPosts,
    null,
  );

  return [...earlyGeneratedFiles, ...blueprintFiles];
}
