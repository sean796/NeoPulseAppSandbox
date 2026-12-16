const CONTEXT_LIMIT = 2_000_000;
const RESERVED_FOR_INPUT = 200_000;

/**
 * Ceiling for OpenRouter completion budget.
 * Do not send this on every call: OpenRouter reserves cost for the full max_tokens
 * up front, so a 200k reservation 402s even with a healthy pay-as-you-go balance.
 */
export const MAX_OUTPUT_TOKENS = 200_000;

export type OpenRouterChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** Cap a caller-requested max_tokens to the OpenRouter ceiling (never force 200k). */
export function clampOpenRouterMaxTokens(maxTokens: number): number {
  const ceiling = Math.min(CONTEXT_LIMIT - RESERVED_FOR_INPUT, MAX_OUTPUT_TOKENS);
  if (!Number.isFinite(maxTokens) || maxTokens < 1) return ceiling;
  return Math.min(Math.floor(maxTokens), ceiling);
}

/** Default ceiling when a caller intentionally asks for the max budget. */
export function openRouterMaxOutputTokens(): number {
  return Math.min(CONTEXT_LIMIT - RESERVED_FOR_INPUT, MAX_OUTPUT_TOKENS);
}
