import { describe, expect, it, vi } from "vitest";
import { openRouterAssistantTextFromMessage } from "@/lib/openrouter-app-api";
import { streamOpenRouterChatCompletionCore } from "@/lib/openrouter-stream-chat-core";

describe("openRouterAssistantTextFromMessage", () => {
  it("uses string content when present", () => {
    expect(openRouterAssistantTextFromMessage({ content: " hello " })).toBe("hello");
  });

  it("falls back to reasoning only when reasoning is valid JSON", () => {
    expect(
      openRouterAssistantTextFromMessage({
        content: "",
        reasoning: '{"keywords":["solar panels"]}',
      }),
    ).toBe('{"keywords":["solar panels"]}');
  });

  it("never leaks prose chain-of-thought reasoning into assistant content", () => {
    expect(
      openRouterAssistantTextFromMessage({
        content: "",
        reasoning:
          "My immediate goal is to ensure every output strictly adheres to the HTML-only format.",
      }),
    ).toBe("");
    expect(
      openRouterAssistantTextFromMessage({
        content: "",
        reasoning_details: [{ text: "The core task involves creating a concise HTML paragraph." }],
      }),
    ).toBe("");
  });

  it("joins reasoning_details text parts only when they form valid JSON", () => {
    expect(
      openRouterAssistantTextFromMessage({
        content: "",
        reasoning_details: [{ text: '{"a":1,' }, { text: '"b":2}' }],
      }),
    ).toBe('{"a":1,\n"b":2}');
  });
});

describe("streamOpenRouterChatCompletionCore", () => {
  it("ignores delta.reasoning chunks and only emits delta.content", async () => {
    const ssePayload = [
      `data: ${JSON.stringify({ choices: [{ delta: { content: "", reasoning: "**Exploring Title Case Nuances** I'm analyzing..." } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Moving Away From Grey Blinds " } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Toward Warmer Color Palettes" }, finish_reason: "stop" }] })}\n\n`,
      "data: [DONE]\n\n",
    ].join("");

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    );

    const chunks: string[] = [];
    const res = await streamOpenRouterChatCompletionCore({
      apiKey: "sk-or-test",
      model: "google/gemma-4-31b-it",
      messages: [{ role: "user", content: "Write a title" }],
      temperature: 0.3,
      maxTokens: 500,
      topP: 0.9,
      httpReferer: "http://localhost:8080",
      onContentChunk: (chunk) => chunks.push(chunk),
    });

    expect(chunks.join("")).toBe("Moving Away From Grey Blinds Toward Warmer Color Palettes");
    expect(res.content).toBe("Moving Away From Grey Blinds Toward Warmer Color Palettes");
    expect(res.finishReason).toBe("stop");
    fetchSpy.mockRestore();
  });
});

