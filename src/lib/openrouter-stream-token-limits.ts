const CONTEXT_LIMIT = 2_000_000;
const RESERVED_FOR_INPUT = 200_000;

/** OpenRouter max completion budget (no low hardcaps that truncate JSON). */
export const MAX_OUTPUT_TOKENS = 200_000;

export type OpenRouterChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** Never throttle OpenRouter completions below MAX_OUTPUT_TOKENS. */
export function clampOpenRouterMaxTokens(_maxTokens: number): number {
  void _maxTokens;
  return Math.min(CONTEXT_LIMIT - RESERVED_FOR_INPUT, MAX_OUTPUT_TOKENS);
}

/** Always max out OpenRouter output tokens so reasoning and JSON never truncate. */
export function openRouterMaxOutputTokens(): number {
  return Math.min(CONTEXT_LIMIT - RESERVED_FOR_INPUT, MAX_OUTPUT_TOKENS);
}
