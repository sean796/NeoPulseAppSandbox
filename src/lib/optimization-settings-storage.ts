import { logger } from "@/lib/logger";
import type { OptimizationSettings } from "@/lib/optimization-settings-defaults";
import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-model-defaults";
import { DEFAULT_VIDEO_MODEL } from "@/lib/video-generator/video-model-defaults";
import {
  readGlobalAdsAgentModel,
  readGlobalBlogAgentModel,
  readGlobalDecisionAgentModel,
  readGlobalImageAgentModel,
  readGlobalMetaAgentModel,
  readGlobalReportAgentModel,
  readGlobalResearchAgentModel,
  readGlobalVideoAgentModel,
  writeGlobalResearchAgentModel,
} from "@/lib/global-agent-models";
import { coerceOpenRouterModelId } from "@/lib/openrouter-model-id";

const SETTINGS_STORAGE_KEY_PREFIX = "optimization_settings_";
const MODE_STORAGE_KEY_PREFIX = "optimization_mode_";

const SITE_MODEL_FIELDS = [
  "model",
  "researchModel",
  "metaModel",
  "reportModel",
  "adsModel",
  "imageModel",
  "videoModel",
  "decisionModel",
] as const;

function globalDefaultSettings(): OptimizationSettings {
  return {
    ...DEFAULT_SETTINGS,
    model: readGlobalBlogAgentModel(),
    researchModel: readGlobalResearchAgentModel(),
    metaModel: readGlobalMetaAgentModel(),
    reportModel: readGlobalReportAgentModel(),
    adsModel: readGlobalAdsAgentModel(),
    imageModel: readGlobalImageAgentModel(),
    videoModel: readGlobalVideoAgentModel(),
    decisionModel: readGlobalDecisionAgentModel(),
  };
}

function withServerModels(settings: OptimizationSettings): OptimizationSettings {
  const defaults = globalDefaultSettings();
  return {
    ...settings,
    model: defaults.model,
    researchModel: defaults.researchModel,
    metaModel: defaults.metaModel,
    reportModel: defaults.reportModel,
    adsModel: defaults.adsModel,
    imageModel: defaults.imageModel,
    videoModel: defaults.videoModel,
    decisionModel: defaults.decisionModel,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
    topP: settings.topP,
    customModels: settings.customModels,
  };
}

function stripModelFieldsForSiteStorage(settings: OptimizationSettings): Record<string, unknown> {
  const out: Record<string, unknown> = { ...settings };
  for (const field of SITE_MODEL_FIELDS) {
    delete out[field];
  }
  return out;
}

export function getOptimizationSettings(siteId: string): OptimizationSettings {
  const defaults = globalDefaultSettings();
  if (typeof window === "undefined") return defaults;
  try {
    const stored = localStorage.getItem(`${SETTINGS_STORAGE_KEY_PREFIX}${siteId}`);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<OptimizationSettings>;
      return withServerModels({ ...defaults, ...parsed });
    }
  } catch (e) {
    logger.error("[OptimizationSettings] Failed to parse stored settings:", e);
  }
  return defaults;
}

export function saveOptimizationSettings(siteId: string, settings: OptimizationSettings): void {
  if (typeof window === "undefined") return;
  try {
    // Never persist model fields on the site blob; models live in Manager cloud only.
    localStorage.setItem(
      `${SETTINGS_STORAGE_KEY_PREFIX}${siteId}`,
      JSON.stringify(stripModelFieldsForSiteStorage(settings)),
    );
  } catch (e) {
    logger.error("[OptimizationSettings] Failed to save settings:", e);
  }
}

export function getOptimizationMode(siteId: string): "quick" | "standard" | "full" {
  if (typeof window === "undefined") return "standard";
  try {
    const stored = localStorage.getItem(`${MODE_STORAGE_KEY_PREFIX}${siteId}`);
    if (stored === "quick" || stored === "standard" || stored === "full") {
      return stored;
    }
  } catch (e) {
    logger.error("[OptimizationMode] Failed to parse stored mode:", e);
  }
  return "standard";
}

export function saveOptimizationMode(siteId: string, mode: "quick" | "standard" | "full"): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${MODE_STORAGE_KEY_PREFIX}${siteId}`, mode);
  } catch (e) {
    logger.error("[OptimizationMode] Failed to save mode:", e);
  }
}

export function getResearchModel(_siteId?: string): string {
  return coerceOpenRouterModelId(readGlobalResearchAgentModel(), DEFAULT_SETTINGS.researchModel);
}

export function getBlogModel(_siteId?: string | null): string {
  return getProductionModel(_siteId);
}

export function getProductionModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalBlogAgentModel(), DEFAULT_SETTINGS.model);
}

export function getImageModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalImageAgentModel(), DEFAULT_IMAGE_MODEL);
}

export function getVideoModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalVideoAgentModel(), DEFAULT_VIDEO_MODEL);
}

export function getMetaModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalMetaAgentModel(), DEFAULT_SETTINGS.metaModel);
}

export function getReportModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalReportAgentModel(), DEFAULT_SETTINGS.reportModel);
}

export function getAdsModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalAdsAgentModel(), DEFAULT_SETTINGS.adsModel);
}

export function getDecisionModel(_siteId?: string | null): string {
  return coerceOpenRouterModelId(readGlobalDecisionAgentModel(), DEFAULT_SETTINGS.decisionModel);
}

export function setGlobalResearchModel(model: string): void {
  writeGlobalResearchAgentModel(model);
}

export type { OptimizationSettings } from "@/lib/optimization-settings-defaults";
export { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
