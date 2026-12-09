import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
import { DEFAULT_IMAGE_MODEL, IMAGE_MODEL_PRESETS } from "@/lib/image-model-defaults";
import { DEFAULT_VIDEO_MODEL, VIDEO_MODEL_PRESETS } from "@/lib/video-generator/video-model-defaults";
import { coerceOpenRouterModelId } from "@/lib/openrouter-model-id";

/** Snapshot key for legacy Index selected blog model (Manager cloud only). */
export const NEO_PULSE_LLM_MODEL_KEY_ALIAS = "neo-pulse-llm-selected-model";

/** Global Research agent (checklist, blueprint, image planning). */
export const NEO_PULSE_AGENT_RESEARCH_MODEL_KEY = "neo-pulse-agent-research-model";
/** Global Blog agent (harness, title, meta). */
export const NEO_PULSE_AGENT_BLOG_MODEL_KEY = "neo-pulse-agent-blog-model";
/** Global Image agent (image generation). */
export const NEO_PULSE_AGENT_IMAGE_MODEL_KEY = "neo-pulse-agent-image-model";
/** Global Meta agent (SAP/Overview meta, FAQ). */
export const NEO_PULSE_AGENT_META_MODEL_KEY = "neo-pulse-agent-meta-model";
/** Global Report agent (GSC reporting). */
export const NEO_PULSE_AGENT_REPORT_MODEL_KEY = "neo-pulse-agent-report-model";
/** Global Ads agent (PPC reporting). */
export const NEO_PULSE_AGENT_ADS_MODEL_KEY = "neo-pulse-agent-ads-model";
/** Global Video agent (OpenRouter video generation). */
export const NEO_PULSE_AGENT_VIDEO_MODEL_KEY = "neo-pulse-agent-video-model-v3";
/** Global Decision agent (Liquid checker, routing, and scoring). */
export const NEO_PULSE_AGENT_DECISION_MODEL_KEY = "neo-pulse-agent-decision-model";

/** Canonical model IDs. Feature files import these; they never type a model ID inline. */
export const GEMINI_FLASH_MODEL = "google/gemini-2.5-flash";
export const GEMINI_FLASH_LITE_MODEL = "google/gemini-2.5-flash-lite";
export const GEMINI_4_HYDROGEN_MODEL = "google/gemini-4-hydrogen";
export const DEEPSEEK_FLASH_MODEL = "deepseek/deepseek-v4.1-flash";

export const TEXT_AGENT_MODEL_PRESETS: { value: string; label: string }[] = [
  { value: GEMINI_4_HYDROGEN_MODEL, label: "Gemini 4 Hydrogen" },
  { value: GEMINI_FLASH_LITE_MODEL, label: "Gemini 2.5 Flash Lite" },
  { value: GEMINI_FLASH_MODEL, label: "Gemini 2.5 Flash" },
  { value: DEEPSEEK_FLASH_MODEL, label: "DeepSeek V4.1 Flash" },
  { value: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { value: "openai/gpt-5-mini", label: "GPT-5 Mini" },
  { value: "openai/gpt-5", label: "GPT-5" },
];

export const DECISION_AGENT_MODEL_PRESETS: { value: string; label: string }[] = [
  { value: GEMINI_4_HYDROGEN_MODEL, label: "Gemini 4 Hydrogen (Decision & Router)" },
  { value: GEMINI_FLASH_LITE_MODEL, label: "Gemini 2.5 Flash Lite" },
  { value: GEMINI_FLASH_MODEL, label: "Gemini 2.5 Flash" },
  { value: DEEPSEEK_FLASH_MODEL, label: "DeepSeek V4.1 Flash" },
  { value: "liquid/lfm-2.5-24b-a2b", label: "Liquid LFM2.5 24B (Checker & Router)" },
];

export { IMAGE_MODEL_PRESETS, VIDEO_MODEL_PRESETS };

export type AgentModelCategory =
  | "research"
  | "blog"
  | "image"
  | "meta"
  | "report"
  | "ads"
  | "video"
  | "decision";

type AgentModelCache = {
  research: string;
  blog: string;
  image: string;
  meta: string;
  report: string;
  ads: string;
  video: string;
  decision: string;
};

const DEFAULT_CACHE: AgentModelCache = {
  research: DEFAULT_SETTINGS.researchModel,
  blog: DEFAULT_SETTINGS.model,
  image: DEFAULT_IMAGE_MODEL,
  meta: DEFAULT_SETTINGS.metaModel,
  report: DEFAULT_SETTINGS.reportModel,
  ads: DEFAULT_SETTINGS.adsModel,
  video: DEFAULT_VIDEO_MODEL,
  decision: DEFAULT_SETTINGS.decisionModel,
};

/** Sole client-side model store: hydrated from Manager cloud settings, never from site localStorage. */
let agentModelCache: AgentModelCache = { ...DEFAULT_CACHE };

function setCacheField(field: keyof AgentModelCache, model: string, fallback: string): void {
  const id = coerceOpenRouterModelId(model, fallback);
  if (!id) return;
  agentModelCache = { ...agentModelCache, [field]: id };
}

/**
 * Hydrate the in-memory agent model cache from a Manager cloud settings key map.
 * Call after Manager cloud load/save. This is the only client hydrate path for models.
 */
export function hydrateAgentModelsFromManagerKeys(keys: Record<string, unknown> | null | undefined): void {
  if (!keys || typeof keys !== "object") return;
  const str = (k: string): string | undefined => {
    const v = keys[k];
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const blog =
    str(NEO_PULSE_AGENT_BLOG_MODEL_KEY) ??
    str(NEO_PULSE_LLM_MODEL_KEY_ALIAS) ??
    agentModelCache.blog;
  setCacheField("blog", blog, DEFAULT_SETTINGS.model);
  setCacheField(
    "research",
    str(NEO_PULSE_AGENT_RESEARCH_MODEL_KEY) ?? agentModelCache.research,
    DEFAULT_SETTINGS.researchModel,
  );
  setCacheField(
    "meta",
    str(NEO_PULSE_AGENT_META_MODEL_KEY) ?? agentModelCache.meta,
    DEFAULT_SETTINGS.metaModel,
  );
  setCacheField(
    "report",
    str(NEO_PULSE_AGENT_REPORT_MODEL_KEY) ?? agentModelCache.report,
    DEFAULT_SETTINGS.reportModel,
  );
  setCacheField(
    "ads",
    str(NEO_PULSE_AGENT_ADS_MODEL_KEY) ?? agentModelCache.ads,
    DEFAULT_SETTINGS.adsModel,
  );
  setCacheField(
    "image",
    str(NEO_PULSE_AGENT_IMAGE_MODEL_KEY) ?? agentModelCache.image,
    DEFAULT_IMAGE_MODEL,
  );
  setCacheField(
    "video",
    str(NEO_PULSE_AGENT_VIDEO_MODEL_KEY) ?? agentModelCache.video,
    DEFAULT_VIDEO_MODEL,
  );
  setCacheField(
    "decision",
    str(NEO_PULSE_AGENT_DECISION_MODEL_KEY) ?? agentModelCache.decision,
    DEFAULT_SETTINGS.decisionModel,
  );
}

/** Export current in-memory models into a Manager cloud keys object for save. */
export function agentModelsToManagerKeys(): Record<string, string> {
  return {
    [NEO_PULSE_AGENT_BLOG_MODEL_KEY]: agentModelCache.blog,
    [NEO_PULSE_LLM_MODEL_KEY_ALIAS]: agentModelCache.blog,
    [NEO_PULSE_AGENT_RESEARCH_MODEL_KEY]: agentModelCache.research,
    [NEO_PULSE_AGENT_META_MODEL_KEY]: agentModelCache.meta,
    [NEO_PULSE_AGENT_REPORT_MODEL_KEY]: agentModelCache.report,
    [NEO_PULSE_AGENT_ADS_MODEL_KEY]: agentModelCache.ads,
    [NEO_PULSE_AGENT_IMAGE_MODEL_KEY]: agentModelCache.image,
    [NEO_PULSE_AGENT_VIDEO_MODEL_KEY]: agentModelCache.video,
    [NEO_PULSE_AGENT_DECISION_MODEL_KEY]: agentModelCache.decision,
  };
}

export function readGlobalResearchAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.research, DEFAULT_SETTINGS.researchModel);
}

export function readGlobalBlogAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.blog, DEFAULT_SETTINGS.model);
}

export function readGlobalImageAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.image, DEFAULT_IMAGE_MODEL);
}

export function readGlobalVideoAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.video, DEFAULT_VIDEO_MODEL);
}

export function readGlobalMetaAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.meta, DEFAULT_SETTINGS.metaModel);
}

export function readGlobalReportAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.report, DEFAULT_SETTINGS.reportModel);
}

export function readGlobalAdsAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.ads, DEFAULT_SETTINGS.adsModel);
}

export function readGlobalDecisionAgentModel(): string {
  return coerceOpenRouterModelId(agentModelCache.decision, DEFAULT_SETTINGS.decisionModel);
}

export function writeGlobalVideoAgentModel(model: string): void {
  setCacheField("video", model, DEFAULT_VIDEO_MODEL);
}

export function writeGlobalResearchAgentModel(model: string): void {
  setCacheField("research", model, DEFAULT_SETTINGS.researchModel);
}

export function writeGlobalBlogAgentModel(model: string): void {
  setCacheField("blog", model, DEFAULT_SETTINGS.model);
}

export function writeGlobalImageAgentModel(model: string): void {
  setCacheField("image", model, DEFAULT_IMAGE_MODEL);
}

export function writeGlobalMetaAgentModel(model: string): void {
  setCacheField("meta", model, DEFAULT_SETTINGS.metaModel);
}

export function writeGlobalReportAgentModel(model: string): void {
  setCacheField("report", model, DEFAULT_SETTINGS.reportModel);
}

export function writeGlobalAdsAgentModel(model: string): void {
  setCacheField("ads", model, DEFAULT_SETTINGS.adsModel);
}

export function writeGlobalDecisionAgentModel(model: string): void {
  setCacheField("decision", model, DEFAULT_SETTINGS.decisionModel);
}

/** Test helper: reset in-memory cache to code defaults. */
export function resetAgentModelCacheForTests(): void {
  agentModelCache = { ...DEFAULT_CACHE };
}
