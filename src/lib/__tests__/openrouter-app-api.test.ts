import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOpenRouterAppChatRequestBody,
  openRouterPromptText,
  postOpenRouterAppChat,
} from "@/lib/openrouter-app-api";
import {
  openRouterAppApiHeaders,
  resolveOpenRouterSiteId,
} from "@/lib/openrouter-app-api-helpers";
import {
  clampOpenRouterMaxTokens,
  MAX_OUTPUT_TOKENS,
  openRouterMaxOutputTokens,
} from "@/lib/openrouter-stream-token-limits";
import { beginPromptTrace, endPromptTrace } from "@/lib/openrouter-prompt-trace";

describe("openRouterPromptText", () => {
  it("coerces non-string values without throwing", () => {
    expect(openRouterPromptText({ role: "system" })).toBe("[object Object]");
    expect(openRouterPromptText(42)).toBe("42");
  });
});

describe("buildOpenRouterAppChatRequestBody", () => {
  it("uses system and user when messages are omitted and honors requested maxTokens", () => {
    const body = buildOpenRouterAppChatRequestBody({
      model: "test/model",
      system: "sys",
      user: "usr",
      maxTokens: 100,
    });
    expect(body.system).toBe("sys");
    expect(body.user).toBe("usr");
    expect(body.messages).toBeUndefined();
    expect(body.maxTokens).toBe(100);
    expect(clampOpenRouterMaxTokens(512)).toBe(512);
    expect(clampOpenRouterMaxTokens(MAX_OUTPUT_TOKENS + 1)).toBe(openRouterMaxOutputTokens());
  });

  it("prefers non-empty messages over empty system/user", () => {
    const body = buildOpenRouterAppChatRequestBody({
      model: "test/model",
      messages: [{ role: "user", content: "hello" }],
      system: "",
      user: "",
    });
    expect(body.messages).toEqual([{ role: "user", content: "hello" }]);
    expect(body.system).toBeUndefined();
  });

  it("throws when there is no message content", () => {
    expect(() =>
      buildOpenRouterAppChatRequestBody({
        model: "test/model",
        messages: [{ role: "user", content: "   " }],
        system: "",
        user: "",
      }),
    ).toThrow(/no message content/i);
  });

  it("sends exactly one model and no fallback models array", () => {
    const body = buildOpenRouterAppChatRequestBody({
      model: "openai/gpt-5",
      messages: [{ role: "user", content: "hello" }],
    }) as Record<string, unknown>;
    expect(body.model).toBe("openai/gpt-5");
    expect(body.models).toBeUndefined();
  });

  it("includes explicit siteId and omits explicit null", () => {
    const withSite = buildOpenRouterAppChatRequestBody({
      model: "test/model",
      messages: [{ role: "user", content: "hello" }],
      siteId: "wp-1791924906059-1",
    }) as Record<string, unknown>;
    expect(withSite.siteId).toBe("wp-1791924906059-1");

    const unscoped = buildOpenRouterAppChatRequestBody({
      model: "test/model",
      messages: [{ role: "user", content: "hello" }],
      siteId: null,
    }) as Record<string, unknown>;
    expect(unscoped.siteId).toBeUndefined();
  });

  it("includes agentCategory for server-side Manager model stamp", () => {
    const body = buildOpenRouterAppChatRequestBody({
      model: "google/gemini-4-neon",
      messages: [{ role: "user", content: "hello" }],
      agentCategory: "blog",
    }) as Record<string, unknown>;
    expect(body.agentCategory).toBe("blog");
    expect(body.model).toBe("google/gemini-4-hydrogen");
  });
});

describe("resolveOpenRouterSiteId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses explicit siteId and treats null as unscoped", () => {
    expect(resolveOpenRouterSiteId("wp-1")).toBe("wp-1");
    expect(resolveOpenRouterSiteId(null)).toBeNull();
  });

  it("does not attach active site on global chat route", () => {
    vi.stubGlobal("window", {
      location: { pathname: "/chat" },
    });
    vi.stubGlobal("localStorage", {
      getItem: () => "wp-active",
    });
    expect(resolveOpenRouterSiteId(undefined)).toBeNull();
  });

  it("attaches active site on non-global routes when siteId is omitted", () => {
    vi.stubGlobal("window", {
      location: { pathname: "/overview" },
    });
    vi.stubGlobal("localStorage", {
      getItem: () => "wp-active",
    });
    expect(resolveOpenRouterSiteId(undefined)).toBe("wp-active");
  });
});

describe("openRouterAppApiHeaders site scoping", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets X-Neo-Pulse-Site-Id for explicit siteId", () => {
    vi.stubGlobal("window", { location: { pathname: "/chat" } });
    const headers = openRouterAppApiHeaders(undefined, "wp-1791924906059-1");
    expect(headers.get("X-Neo-Pulse-Site-Id")).toBe("wp-1791924906059-1");
  });

  it("omits X-Neo-Pulse-Site-Id when siteId is null", () => {
    vi.stubGlobal("window", { location: { pathname: "/overview" } });
    vi.stubGlobal("localStorage", { getItem: () => "wp-active" });
    const headers = openRouterAppApiHeaders(undefined, null);
    expect(headers.get("X-Neo-Pulse-Site-Id")).toBeNull();
  });
});

describe("postOpenRouterAppChat served model trace", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    endPromptTrace();
  });

  it("records the model the provider actually served", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          content: "hello back",
          finishReason: "stop",
          raw: {
            model: "google/gemini-2.5-flash",
            choices: [{ message: { content: "hello back" } }],
          },
        }),
      }) as unknown as Response),
    );

    beginPromptTrace("test run");
    await postOpenRouterAppChat({
      model: "google/gemini-2.5-flash",
      messages: [{ role: "user", content: "hello" }],
    });
    const trace = endPromptTrace();
    expect(trace?.calls).toHaveLength(1);
    expect(trace?.calls[0]?.model).toBe("google/gemini-2.5-flash");
    expect(trace?.calls[0]?.servedModel).toBe("google/gemini-2.5-flash");
  });

  it("retries HTTP 504 then fails after transient attempts are exhausted", async () => {
    vi.stubGlobal("window", {});
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 504,
      json: async () => ({
        ok: false,
        error: "Gateway Timeout",
      }),
    }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    const pending = postOpenRouterAppChat({
      model: "deepseek/deepseek-v4.1-flash",
      messages: [{ role: "user", content: "blueprint json" }],
      reasoning: { effort: "none", exclude: true },
    });
    const expectation = expect(pending).rejects.toThrow(
      /Gateway Timeout|OpenRouter error \(504\)/i,
    );
    await vi.runAllTimersAsync();
    await expectation;
    expect(fetchMock).toHaveBeenCalledTimes(4);
    vi.useRealTimers();
  });

  it("succeeds on a later attempt after HTTP 504", async () => {
    vi.stubGlobal("window", {});
    vi.useFakeTimers();
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls < 3) {
        return {
          ok: false,
          status: 504,
          json: async () => ({
            ok: false,
            error: "Gateway Timeout",
          }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          content: '{"quotes":[]}',
          finishReason: "stop",
          raw: { model: "deepseek/deepseek-v4.1-flash" },
        }),
      } as unknown as Response;
    });
    vi.stubGlobal("fetch", fetchMock);

    const pending = postOpenRouterAppChat({
      model: "deepseek/deepseek-v4.1-flash",
      messages: [{ role: "user", content: "claims" }],
    });
    const resultPromise = pending.then((r) => r);
    await vi.runAllTimersAsync();
    const result = await resultPromise;
    expect(result.content).toBe('{"quotes":[]}');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
