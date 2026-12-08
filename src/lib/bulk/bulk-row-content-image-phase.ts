import type { AgentConfig } from "@/types/agent-config";
import type { ImageChecklistItem } from "@/lib/image-checklist-builder";
import { buildImagePrompt } from "@/lib/image-prompt-builder";
import { generateSEOImageFilename } from "@/lib/image-filename-generator";
import { BulkFileManager, type BulkGeneratedFile } from "@/lib/bulk-file-manager";
import { recordPeerFeaturedImageOutcome } from "@/lib/bulk/peer-featured-image-report";
import { loadApiKey } from "@/lib/api";
import type { BulkProcessingOptions } from "@/lib/bulk/bulk-auto-generate-types";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import type { KeywordData } from "@/lib/keyword-types";
import { runFeaturedImage } from "@/lib/image-generator/run-featured-image";
import { runImageChecklist } from "@/lib/image-generator/run-image-checklist";
import type {
  ImageGeneratorOptions,
  ImageGeneratorRunContext,
} from "@/lib/image-generator/image-generator-options";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-model-defaults";
import { GEMINI_FLASH_LITE_MODEL } from "@/lib/global-agent-models";
import { getImageModel, getResearchModel } from "@/lib/optimization-settings-storage";
import { logger } from "@/lib/logger";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";
import { buildFocusedArticlePurpose } from "@/lib/content-generation/article-length-policy";
import { rowUsesGoogleImageFeatured } from "@/lib/overview/overview-content-optimize-pipeline";

export type BulkRowFeaturedImageTaskArgs = {
  rowIndex: number;
  row: CSVRow;
  enrichedRow: CSVRow;
  keywordData: KeywordData;
  options: BulkProcessingOptions;
  fileManager: BulkFileManager;
  timestamp: number;
  generatedFiles: BulkGeneratedFile[];
  siteId?: string;
  pipelineResearchModel?: string;
  pipelineImageModel?: string;
  flowTitleForBlueprint?: string;
  flowPurposeResolved?: string;
  outlineTextForImage?: string;
  blueprintAgents?: AgentConfig[];
  entityForImage?: string;
  useGoogleMaps?: boolean;
  useAiImagePath?: boolean;
  /** @deprecated Image checklist always runs in this task at t=0; ignored when present. */
  precomputedImageChecklist?: ImageChecklistItem[] | null;
};

/** Resolve AI vs Maps image flags from row inputs known at t=0. */
export function resolveBulkRowFeaturedImageFlags(
  row: CSVRow,
  enrichedRow: CSVRow,
  featuredImageType?: BulkProcessingOptions["featuredImageType"],
): {
  entityForImage: string | undefined;
  useGoogleMaps: boolean;
  useAiImagePath: boolean;
} {
  const entityForImage =
    enrichedRow.entity?.trim() && enrichedRow.entity.trim() !== "N/A"
      ? enrichedRow.entity.trim()
      : row.entity?.trim() && row.entity.trim() !== "N/A"
        ? row.entity.trim()
        : undefined;
  const useGoogleMaps =
    rowUsesGoogleImageFeatured(row, featuredImageType) && Boolean(entityForImage);
  const useAiImagePath = row.featuredImage !== "n" && !useGoogleMaps;
  return { entityForImage, useGoogleMaps, useAiImagePath };
}

export async function runBulkRowFeaturedImageTask(
  args: BulkRowFeaturedImageTaskArgs,
): Promise<void> {
  const {
    rowIndex,
    row,
    enrichedRow,
    keywordData,
    options,
    fileManager,
    timestamp,
    generatedFiles,
    siteId,
  } = args;

  const pipelineResearchModel =
    args.pipelineResearchModel?.trim() || getResearchModel(siteId);
  const pipelineImageModel =
    args.pipelineImageModel?.trim() || getImageModel(siteId) || DEFAULT_IMAGE_MODEL;
  const flowTitleForBlueprint =
    args.flowTitleForBlueprint?.trim() ||
    enrichedRow.title?.trim() ||
    row.title?.trim() ||
    keywordData.keyword?.trim() ||
    row.keyword?.trim() ||
    "Featured image";
  const flowPurposeResolved =
    args.flowPurposeResolved?.trim() ||
    options.flowPurpose?.trim() ||
    buildFocusedArticlePurpose(keywordData.keyword || row.keyword || flowTitleForBlueprint);
  const outlineTextForImage =
    args.outlineTextForImage?.trim() ||
    [
      `Title: ${flowTitleForBlueprint}`,
      `Keyword: ${keywordData.keyword || row.keyword || ""}`,
      enrichedRow.prompt_modifier?.trim() || row.prompt_modifier?.trim() || "",
    ]
      .filter(Boolean)
      .join("\n");
  const blueprintAgents = args.blueprintAgents ?? [];

  const flags = resolveBulkRowFeaturedImageFlags(row, enrichedRow, options.featuredImageType);
  const entityForImage = args.entityForImage ?? flags.entityForImage;
  const useGoogleMaps = args.useGoogleMaps ?? flags.useGoogleMaps;
  const useAiImagePath = args.useAiImagePath ?? flags.useAiImagePath;

  const peerRowLabel = (enrichedRow.title || keywordData.keyword || "").trim();
  const peerMatchKey = useGoogleMaps
    ? entityForImage!
    : (keywordData.keyword || enrichedRow.keyword || "").trim();

  if (row.featuredImage === "n") {
    if (options.peerFeaturedReport) {
      recordPeerFeaturedImageOutcome(options.peerFeaturedReport, {
        action: "none",
        rowIndex,
        rowLabel: peerRowLabel,
      });
    }
    return;
  }

  if (useGoogleMaps) return;

  if (options.peerFeaturedReport) {
    recordPeerFeaturedImageOutcome(options.peerFeaturedReport, {
      action: "generated",
      rowIndex,
      rowLabel: peerRowLabel,
      matchKey: peerMatchKey,
      mode: "blog",
      generator: "ai",
    });
  }

  if (!useAiImagePath) return;

  const openRouterKey = options.openRouterApiKey || loadApiKey();
  const featuredImageModel = pipelineImageModel;

  const bulkFeaturedImageOptions: ImageGeneratorOptions = {
    userPrompt: (enrichedRow.prompt_modifier || enrichedRow.modifier || "").trim(),
    imageSourceMode: "featured",
    selectedSection: null,
    includeText: false,
    includePeople: false,
    includeAnimals: false,
    includeCars: false,
    isInfographic: false,
    aspectRatio: "16:9",
    style: "professional",
    colorScheme: "vibrant",
    colorForeground: "",
    colorBackground: "",
    imageModel: featuredImageModel,
  };

  const bulkFeaturedImageContext: ImageGeneratorRunContext = {
    apiKey: openRouterKey,
    flowTitle: flowTitleForBlueprint,
    flowPurpose: flowPurposeResolved,
    agents: blueprintAgents,
    finalOutput: outlineTextForImage,
    selectedModel: pipelineResearchModel,
    temperature: options.temperature ?? 1.0,
    maxTokens: openRouterMaxOutputTokens(),
    topP: options.topP ?? 0.9,
    availableSections: [],
  };

  const persistAiFeaturedImageResult = async (
    imageResult: { imageBase64: string },
    imageChecklistUsed: ImageChecklistItem[],
    pregeneratedImageFileName?: string,
  ) => {
    let imageBase64 = imageResult.imageBase64;
    const mimeType = "image/png";
    if (imageBase64.includes(",")) {
      imageBase64 = imageBase64.split(",")[1];
    }

    const imageFileName =
      pregeneratedImageFileName ||
      (await generateSEOImageFilename(
        flowTitleForBlueprint,
        options.openRouterApiKey,
        GEMINI_FLASH_LITE_MODEL,
        "featured",
      ));

    const fileNameWithoutExt = imageFileName.replace(/\.(png|jpg|jpeg)$/i, "");
    const finalImageFileName = `${fileNameWithoutExt}.png`;

    const imageFile: BulkGeneratedFile = {
      id: BulkFileManager.createFileId(rowIndex, "image", timestamp),
      rowIndex,
      fileName: finalImageFileName,
      content: `data:${mimeType};base64,${imageBase64}`,
      mimeType,
      status: "completed",
      timestamp,
      rowData: row,
    };

    fileManager.addFile(imageFile);
    generatedFiles.push(imageFile);

    const featuredImageChecklistFile: BulkGeneratedFile = {
      id: BulkFileManager.createFileId(rowIndex, "featured-image-checklist", timestamp),
      rowIndex,
      fileName: BulkFileManager.generateFileName(
        enrichedRow,
        "featured-image-checklist",
        timestamp,
      ),
      content: JSON.stringify(
        {
          title: flowTitleForBlueprint,
          purpose: flowPurposeResolved,
          keyword: keywordData.keyword,
          entity: enrichedRow.entity,
          imageChecklist: imageChecklistUsed.map((item) => ({
            title: item.title,
            description: item.description,
          })),
          imagePrompt:
            buildImagePrompt(
              {
                flowTitle: flowTitleForBlueprint,
                flowPurpose: flowPurposeResolved,
                agents: blueprintAgents,
                finalOutput: outlineTextForImage,
              },
              {
                includeText: false,
                includePeople: false,
                includeAnimals: false,
                includeCars: false,
                isInfographic: false,
                aspectRatio: "16:9",
                style: "professional",
                colorScheme: "vibrant",
              },
            ) +
            "\n\nImage Generation Checklist:\n" +
            imageChecklistUsed
              .map((item, idx) => `${idx + 1}. ${item.title}\n   ${item.description}`)
              .join("\n"),
          metadata: {
            aspectRatio: "16:9",
            style: "professional",
            colorScheme: "vibrant",
            generatedAt: new Date().toISOString(),
          },
        },
        null,
        2,
      ),
      mimeType: "application/json",
      status: "completed",
      timestamp,
      rowData: enrichedRow,
    };

    fileManager.addFile(featuredImageChecklistFile);
    generatedFiles.push(featuredImageChecklistFile);
    options.onProgress?.(rowIndex, 0, "Featured image checklist JSON generated");
  };

  try {
    options.onProgress?.(rowIndex, 0, "Image Generator: checklist + featured image...");
    // Parallel pre-image wave: checklist LLM + SEO filename (mature check + ref research run inside runFeaturedImage).
    const [imageChecklistForRun, pregeneratedImageFileName] = await Promise.all([
      runImageChecklist(bulkFeaturedImageOptions, bulkFeaturedImageContext),
      generateSEOImageFilename(
        flowTitleForBlueprint,
        options.openRouterApiKey,
        GEMINI_FLASH_LITE_MODEL,
        "featured",
      ).catch(() => undefined),
    ]);
    if (imageChecklistForRun.length > 0) {
      const imageResult = await runFeaturedImage(
        bulkFeaturedImageOptions,
        bulkFeaturedImageContext,
        imageChecklistForRun,
      );
      const imageBase64 =
        imageResult.previewUrl?.trim() ||
        imageResult.imageBase64?.trim() ||
        imageResult.imageUrl?.trim();
      if (!imageResult.error?.trim() && imageBase64) {
        await persistAiFeaturedImageResult(
          { imageBase64 },
          imageChecklistForRun,
          pregeneratedImageFileName,
        );
      } else {
        logger.warn(
          "[Bulk Auto-Generate] Featured image generation skipped (non-fatal):",
          imageResult.error,
        );
      }
    }
  } catch (imgErr) {
    logger.warn("[Bulk Auto-Generate] Featured image pipeline failed (non-fatal):", imgErr);
  }
}
