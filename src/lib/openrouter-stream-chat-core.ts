/**
 * Worker-safe OpenRouter streaming chat (no window/document).
 * Shared by main-thread api.ts and harness Web Workers.
 * Posts to this app's /api/openrouter/chat-completion (server talks to OpenRouter).
 */

import { logger } from "@/lib/logger";
import {
  openRouterAppApiHeaders,
  openRouterChatCompletionUrl,
  postOpenRouterAppChat,
} from "@/lib/openrouter-app-api";
import { resolveOpenRouterSiteId } from "@/lib/openrouter-app-api-helpers";
import { getOpenRouterApiKeyForApp } from "@/lib/openrouter-api-key-resolve";
import {
  clampOpenRouterMaxTokens,
  openRouterMaxOutputTokens,
  type OpenRouterChatMessage,
} from "@/lib/openrouter-stream-token-limits";

export type { OpenRouterChatMessage };
export { clampOpenRouterMaxTokens };

export interface StreamOpenRouterCoreParams {
  apiKey: string;
  model: string;
  messages: OpenRouterChatMessage[];
  temperature: number;
  maxTokens: number;
  topP: number;
  /** Unused; kept so existing callers compile. Server sets OpenRouter referer. */
  httpReferer: string;
  signal?: AbortSignal;
  siteId?: string | null;
  agentCategory?: string | null;
  onContentChunk: (chunk: string) => void;
  onFinishReason?: (reason: string) => void;
}

function processSseDataLine(
  data: string,
  onContentChunk: (chunk: string) => void,
  onFinishReason: ((reason: string) => void) | undefined,
  acc: { fullContent: string; lastFinishReason: string | null },
): void {
  if (data === "[DONE]") return;
  try {
    const json = JSON.parse(data);
    const delta = json.choices[0]?.delta;
    const contentChunk =
      typeof delta?.content === "string" && delta.content.length > 0 ? delta.content : "";
    const finishReason = json.choices[0]?.finish_reason;

    if (contentChunk) {
      acc.fullContent += contentChunk;
      onContentChunk(contentChunk);
    }

    if (finishReason) {
      acc.lastFinishReason = finishReason;
      onFinishReason?.(finishReason);
    }
  } catch (e) {
    logger.error("Error parsing streaming chunk:", e, { preview: data.slice(0, 120) });
  }
}

export async function streamOpenRouterChatCompletionCore({
  apiKey,
  model,
  messages,
  temperature,
  maxTokens,
  topP,
  signal,
  siteId,
  agentCategory,
  onContentChunk,
  onFinishReason,
}: StreamOpenRouterCoreParams): Promise<{ content: string; isGenerating: boolean; finishReason?: string }> {
  const safeMaxTokens = openRouterMaxOutputTokens();
  void maxTokens;
  const resolvedKey = (apiKey.trim() || getOpenRouterApiKeyForApp()).trim();
  const category =
    typeof agentCategory === "string" && agentCategory.trim() ? agentCategory.trim() : undefined;

  if (typeof window !== "undefined") {
    const res = await postOpenRouterAppChat({
      apiKey: resolvedKey || undefined,
      model,
      messages,
      temperature,
      maxTokens: safeMaxTokens,
      topP,
      reasoning: { effort: "low" },
      siteId,
      agentCategory: category,
      signal,
    });
    const content = (res.content ?? "").trim();
    if (content) {
      onContentChunk(content);
    }
    if (res.finishReason) {
      onFinishReason?.(res.finishReason);
    }
    return {
      content,
      isGenerating: false,
      finishReason: res.finishReason || undefined,
    };
  }

  const acc = { fullContent: "", lastFinishReason: null as string | null };
  let response: Response | undefined;
  const resolvedSiteId = resolveOpenRouterSiteId(siteId);
  for (let attempt = 1; attempt <= 3; attempt++) {
    response = await fetch(openRouterChatCompletionUrl(), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: openRouterAppApiHeaders(resolvedKey, siteId),
      body: JSON.stringify({
        model,
        messages,
        temperature,
        maxTokens: safeMaxTokens,
        topP,
        reasoning: { effort: "low" },
        stream: true,
        ...(resolvedSiteId ? { siteId: resolvedSiteId } : {}),
        ...(category ? { agentCategory: category } : {}),
      }),
      signal,
    });
    if (
      attempt < 3 &&
      (response.status === 502 || response.status === 503 || response.status === 504)
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      continue;
    }
    break;
  }
  if (!response) {
    throw new Error("OpenRouter stream request failed");
  }

  if (!response.ok) {
    try {
      const errorText = await response.text();
      throw new Error(`API Error: ${response.statusText} (${response.status}). Body: ${errorText}`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('API Error:')) throw err;
      throw new Error(`API Error: ${response.statusText} (${response.status})`);
    }
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Failed to get response reader for streaming.');
  }

  const decoder = new TextDecoder('utf-8');
  let sseLineBuffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    sseLineBuffer += decoder.decode(value, { stream: true });

    const lines = sseLineBuffer.split("\n");
    sseLineBuffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      processSseDataLine(line.substring(6).trim(), onContentChunk, onFinishReason, acc);
    }
  }

  sseLineBuffer += decoder.decode();
  if (sseLineBuffer.trim()) {
    for (const line of sseLineBuffer.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      processSseDataLine(line.substring(6).trim(), onContentChunk, onFinishReason, acc);
    }
  }

  return {
    content: acc.fullContent.trim(),
    isGenerating: false,
    finishReason: acc.lastFinishReason || undefined,
  };
}

