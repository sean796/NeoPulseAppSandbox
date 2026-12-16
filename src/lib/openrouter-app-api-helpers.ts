import { getSessionToken } from "@/lib/auth-device";
import {
  clampOpenRouterMaxTokens,
  openRouterMaxOutputTokens,
} from "@/lib/openrouter-stream-token-limits";
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import type {
  OpenRouterAppImageConfig,
  OpenRouterAppMessage,
  OpenRouterAppReasoning,
  OpenRouterAppResponseFormat,
} from "./openrouter-app-api-types";

/** Matches ACTIVE_WP_SITE_STORAGE_KEY in active-wordpress-site-context. */
const ACTIVE_WP_SITE_STORAGE_KEY = "neo-pulse-active-wp-site-id";

/** Routes that must stay on the workspace OpenRouter key (no active-site attribution). */
const OPENROUTER_GLOBAL_PATH_PREFIXES = [
  "/careers",
  "/changelog",
  "/chat",
  "/vertical-benchmarks",
  "/settings",
] as const;

function isOpenRouterGlobalPath(pathname: string): boolean {
  return OPENROUTER_GLOBAL_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function readActiveWpSiteId(): string {
  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    return "";
  }
  try {
    return (localStorage.getItem(ACTIVE_WP_SITE_STORAGE_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

/**
 * Resolve site id for OpenRouter attribution.
 * - explicit string: use it
 * - explicit null: unscoped (workspace key)
 * - undefined: active site on non-global routes; otherwise unscoped
 */
export function resolveOpenRouterSiteId(siteId?: string | null): string | null {
  if (siteId === null) return null;
  if (typeof siteId === "string") {
    const trimmed = siteId.trim();
    return trimmed !== "" ? trimmed : null;
  }
  if (typeof window === "undefined") return null;
  const pathname = window.location?.pathname ?? "";
  if (isOpenRouterGlobalPath(pathname)) return null;
  const active = readActiveWpSiteId();
  return active !== "" ? active : null;
}

export function openRouterChatCompletionUrl(): string {
  return backendApiUrl("/openrouter/chat-completion");
}

export function openRouterModelsCatalogUrl(): string {
  return backendApiUrl("/openrouter/models");
}

/** Coerce OpenRouter system/user prompt fields to trimmed strings (handles bad runtime types). */
export function openRouterPromptText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

/** Return trimmed string only if it is valid JSON object/array (never leak prose reasoning as content). */
function extractJsonOnlyFromReasoning(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      return "";
    }
  }
  return "";
}

/** Non-stream assistant text when `content` is empty (structured JSON in reasoning or `parsed` only; never prose chain-of-thought). */
export function openRouterAssistantTextFromMessage(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const msg = message as Record<string, unknown>;
  const content = msg.content;
  if (typeof content === "string") {
    const trimmed = content.trim();
    if (trimmed) return trimmed;
  }
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string") {
        const trimmed = text.trim();
        if (trimmed) parts.push(trimmed);
      }
    }
    if (parts.length > 0) return parts.join("\n");
  }
  const parsed = msg.parsed;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    return JSON.stringify(parsed);
  }
  if (typeof msg.reasoning === "string") {
    const jsonOnly = extractJsonOnlyFromReasoning(msg.reasoning);
    if (jsonOnly) return jsonOnly;
  }
  const details = msg.reasoning_details;
  if (Array.isArray(details)) {
    const parts: string[] = [];
    for (const detail of details) {
      if (!detail || typeof detail !== "object") continue;
      const text = (detail as { text?: unknown }).text;
      if (typeof text === "string") {
        const trimmed = text.trim();
        if (trimmed) parts.push(trimmed);
      }
    }
    const joined = parts.join("\n");
    const jsonOnly = extractJsonOnlyFromReasoning(joined);
    if (jsonOnly) return jsonOnly;
  }
  return "";
}

export function openRouterAppApiHeaders(
  _apiKey?: string,
  siteId?: string | null,
): Headers {
  // Wave 0: no key leaves the browser. Session Bearer only; the server
  // resolves its own OpenRouter key. The apiKey argument is accepted and
  // ignored so existing callers keep compiling.
  void _apiKey;
  const headers = new Headers({ "Content-Type": "application/json" });
  const token = getSessionToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const resolvedSiteId = resolveOpenRouterSiteId(siteId);
  if (resolvedSiteId) {
    headers.set("X-Neo-Pulse-Site-Id", resolvedSiteId);
  }
  return headers;
}

function messageContentNonEmpty(content: OpenRouterAppMessage["content"]): boolean {
  if (typeof content === "string") return content.trim().length > 0;
  if (Array.isArray(content)) return content.length > 0;
  return false;
}

function filterOpenRouterAppMessages(messages: OpenRouterAppMessage[] | undefined): OpenRouterAppMessage[] {
  if (!messages?.length) return [];
  return messages.filter((msg) => {
    const role = openRouterPromptText(msg.role);
    return role.length > 0 && messageContentNonEmpty(msg.content);
  });
}

export function normalizeOpenRouterChatModel(model: string): string {
  if (
    model === "liquid/d1.1" ||
    model === "liquid/lfm-2.5-2.6b" ||
    model === "liquid/lfm-2.5-2.6b:free"
  ) {
    return "liquid/lfm-2.5-24b-a2b";
  }
  if (model === "google/gemini-4-neon" || model === "google/gemini-4-argon") {
    return "google/gemini-4-hydrogen";
  }
  return model;
}

/** Wire JSON for POST /openrouter/chat-completion (messages or system+user, never an empty mix). */
export function buildOpenRouterAppChatRequestBody(args: {
  apiKey?: string;
  model: string;
  messages?: OpenRouterAppMessage[];
  system?: string;
  user?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  responseFormat?: OpenRouterAppResponseFormat;
  modalities?: string[];
  imageConfig?: OpenRouterAppImageConfig;
  tools?: unknown[];
  toolChoice?: unknown;
  webSearchOptions?: Record<string, unknown>;
  reasoning?: OpenRouterAppReasoning;
  /** Integrations site id for server-side vertical inject (stripped before OpenRouter). */
  siteId?: string | null;
  /**
   * When set, the WordPress chat-completion route stamps model from Manager cloud settings
   * and ignores the client-sent model for that category.
   */
  agentCategory?: string | null;
}): Record<string, unknown> {
  const system = openRouterPromptText(args.system);
  const user = openRouterPromptText(args.user);
  const filteredMessages = filterOpenRouterAppMessages(args.messages);

  const effectiveModel = normalizeOpenRouterChatModel(args.model);

  // One model per call. No silent fallback: if the requested model fails,
  // the call fails visibly and the prompt trace shows what was requested.
  const siteId = resolveOpenRouterSiteId(args.siteId);
  const agentCategory =
    typeof args.agentCategory === "string" && args.agentCategory.trim()
      ? args.agentCategory.trim()
      : undefined;
  const base: Record<string, unknown> = {
    model: effectiveModel,
    temperature: args.temperature,
    maxTokens: clampOpenRouterMaxTokens(
      typeof args.maxTokens === "number" && Number.isFinite(args.maxTokens) && args.maxTokens > 0
        ? args.maxTokens
        : openRouterMaxOutputTokens(),
    ),
    topP: args.topP,
    stream: false,
    responseFormat: args.responseFormat,
    modalities: args.modalities,
    image_config: args.imageConfig,
    tools: args.tools,
    tool_choice: args.toolChoice,
    webSearchOptions: args.webSearchOptions,
    reasoning: args.reasoning ?? { effort: "low" },
    ...(siteId ? { siteId } : {}),
    ...(agentCategory ? { agentCategory } : {}),
  };

  if (filteredMessages.length > 0) {
    return { ...base, messages: filteredMessages };
  }
  if (system !== "" && user !== "") {
    return { ...base, system, user };
  }
  if (user !== "") {
    return { ...base, user };
  }
  if (system !== "") {
    return { ...base, system };
  }

  throw new Error("OpenRouter chat request has no message content.");
}
