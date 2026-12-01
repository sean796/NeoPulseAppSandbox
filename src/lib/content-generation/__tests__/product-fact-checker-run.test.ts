import { beforeEach, describe, expect, it, vi } from "vitest";
import { FACT_CHECK_REWRITE_ATTEMPTS } from "../product-fact-checker";

const postOpenRouterAppChat = vi.hoisted(() => vi.fn());

vi.mock("@/lib/openrouter-app-api", () => ({
  postOpenRouterAppChat,
}));

vi.mock("@/lib/openrouter-api-key-resolve", () => ({
  resolveOpenRouterApiKeyForHarness: vi.fn(async () => "test-key"),
}));

import {
  FACT_CHECKER_STEP_LABEL,
  NAP_AUDIT_STEP_LABEL,
  PRODUCT_FACT_CHECKER_MODEL,
  runProductFactChecker,
  validateProductFactEdit,
} from "../product-fact-checker";

const REPEATED = "Standard three-panel bay windows typically span 126 to 184 inches.";
const UNIQUE = `Framing note. ${REPEATED}`;

function editJson(quote: string): string {
  return JSON.stringify({
    edits: [
      {
        quote,
        verdict: "supported",
        replacement: "Bay span depends on the manufacturer specification.",
        anchor: "manufacturer specification",
        sourceUrl: "https://www.hunterdouglas.com/bay-windows",
        sourceTitle: "Hunter Douglas",
        qualification: "",
      },
    ],
    unhandledQuotes: [],
  });
}

describe("runProductFactChecker", () => {
  beforeEach(() => {
    postOpenRouterAppChat.mockReset();
  });

  it("sends saved quotes only, not the article body", async () => {
    const quote = "Cellular shades can reduce heat loss through windows.";
    const html = `<p>${quote}</p><p>Lifestyle filler that must not reach the online model.</p>`;
    postOpenRouterAppChat.mockResolvedValueOnce({ content: editJson(quote) });

    await runProductFactChecker({
      html,
      keyword: "cellular shades",
      title: "Cellular shades guide",
      savedClaims: [{ quote }],
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(1);
    const call = postOpenRouterAppChat.mock.calls[0][0];
    expect(call.model).toBe(PRODUCT_FACT_CHECKER_MODEL);
    expect(call.reasoning).toEqual({ effort: "none", exclude: true });
    const user = String(call.user);
    expect(user).toContain("SAVED QUOTES:");
    expect(user).toContain(quote);
    expect(user).not.toContain("Lifestyle filler");
    expect(user).not.toContain("ARTICLE HTML");
    expect(user).not.toContain(html);
  });

  it("omits a saved quote that left the HTML and skips online when none remain", async () => {
    const html = `<p>Only lifestyle copy remains.</p>`;
    postOpenRouterAppChat.mockResolvedValueOnce({ content: JSON.stringify({ quotes: [] }) });
    const out = await runProductFactChecker({
      html,
      savedClaims: [{ quote: "Battery lasts 30 days." }],
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(0);
    expect(out).toContain("Only lifestyle copy remains.");
  });

  it("extracts claims when savedClaims is omitted, then validates that list", async () => {
    const quote = "SoftTouch wands control the headrail.";
    const html = `<p>${quote}</p>`;
    postOpenRouterAppChat
      .mockResolvedValueOnce({ content: JSON.stringify({ quotes: [quote] }) })
      .mockResolvedValueOnce({ content: editJson(quote) });

    await runProductFactChecker({ html, title: "SoftTouch" });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(2);
    const extractUser = String(postOpenRouterAppChat.mock.calls[0][0].user);
    expect(extractUser).toContain("SECTION TEXT:");
    expect(extractUser).toContain(quote);
    const onlineUser = String(postOpenRouterAppChat.mock.calls[1][0].user);
    expect(onlineUser).toContain("SAVED QUOTES:");
    expect(onlineUser).toContain(quote);
    expect(onlineUser).not.toContain("SECTION TEXT:");
  });

  it("rewrites a repeated quote once and finishes the post", async () => {
    const html = `<p>${REPEATED}</p><p>${UNIQUE}</p>`;
    const progress: string[] = [];
    postOpenRouterAppChat.mockResolvedValueOnce({ content: editJson(REPEATED) });

    const out = await runProductFactChecker({
      html,
      keyword: "bay window blinds",
      title: "Framing the perfect bay window blinds visual",
      savedClaims: [{ quote: REPEATED }, { quote: UNIQUE }],
      onProgress: (message) => progress.push(message),
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(1);
    expect(out).toContain("manufacturer specification");
    expect(out).not.toContain(REPEATED);
    expect(progress).toContain(FACT_CHECKER_STEP_LABEL);
    expect(progress).toContain(NAP_AUDIT_STEP_LABEL);
  });

  it("still finishes when every rewrite repeats the same quote", async () => {
    const html = `<p>${REPEATED}</p><p>Later. ${REPEATED}</p>`;
    postOpenRouterAppChat.mockResolvedValue({ content: editJson(REPEATED) });

    const out = await runProductFactChecker({
      html,
      savedClaims: [{ quote: REPEATED }],
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(FACT_CHECK_REWRITE_ATTEMPTS);
    expect(out.match(/manufacturer specification/g)).toHaveLength(2);
    expect(out).not.toContain(REPEATED);
  });

  it("soft-finishes after qualification mismatches instead of gating the blog", async () => {
    const quote =
      "Steel measuring tapes provide the required accuracy when recording window dimensions.";
    const html = `<p>${quote} Nearby stays.</p>`;
    const badJson = JSON.stringify({
      edits: [
        {
          quote,
          verdict: "partially_supported",
          replacement: "Steel measuring tapes are used for window openings.",
          anchor: "Steel measuring tapes",
          sourceUrl: "https://www.nist.gov/pml/owm",
          sourceTitle: "NIST",
          qualification: "accuracy depends on tape class and technique",
        },
      ],
      unhandledQuotes: [],
    });
    postOpenRouterAppChat.mockResolvedValue({ content: badJson });
    const progress: string[] = [];

    const out = await runProductFactChecker({
      html,
      savedClaims: [{ quote }],
      onProgress: (message) => progress.push(message),
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(FACT_CHECK_REWRITE_ATTEMPTS);
    expect(out).not.toContain("Steel measuring tapes");
    expect(out).toContain("Nearby stays.");
    expect(progress).toContain(`${FACT_CHECKER_STEP_LABEL}: omitting unverified claims`);
    expect(progress).toContain(NAP_AUDIT_STEP_LABEL);
  });

  it("uses OpenRouter :online web search and rejects Google goto redirect URLs", () => {
    expect(PRODUCT_FACT_CHECKER_MODEL).toBe("openai/gpt-6-sol:online");
    expect(() =>
      validateProductFactEdit(
        {
          quote: "Cellular shades trap air in honeycomb pockets.",
          verdict: "supported",
          replacement: "Cellular shades trap air in honeycomb pockets.",
          anchor: "Cellular shades",
          sourceUrl: "https://google.com/goto?url=CAESegHEIkXXq5",
          sourceTitle: "Google",
          qualification: "",
        },
        "intheshadeflorida.com",
      ),
    ).toThrow(/Google redirect/i);
  });

  it("extracts per-H2 claims from final HTML when savedClaims is omitted", async () => {
    const q1 = "Honeycomb air pockets slow heat gain at sunny glass.";
    const q2 = "PowerView Gen 3 automation pairs with a gateway or remote.";
    const html = `<h2>Energy Control</h2><p>${q1}</p><h2>Motorized Controls</h2><p>${q2}</p>`;
    postOpenRouterAppChat
      .mockResolvedValueOnce({ content: JSON.stringify({ edits: [] }) })
      .mockResolvedValueOnce({ content: JSON.stringify({ quotes: [q1] }) })
      .mockResolvedValueOnce({ content: JSON.stringify({ quotes: [q2] }) })
      .mockResolvedValueOnce({
        content: JSON.stringify({
          edits: [
            {
              quote: q1,
              verdict: "supported",
              replacement: q1,
              anchor: "Honeycomb air pockets",
              sourceUrl: "https://www.energy.gov/energysaver/energy-efficient-window-coverings",
              sourceTitle: "Energy.gov",
              qualification: "",
            },
            {
              quote: q2,
              verdict: "supported",
              replacement: q2,
              anchor: "PowerView Gen 3",
              sourceUrl: "https://www.hunterdouglas.com/operating-systems/motorized/powerview-automation",
              sourceTitle: "Hunter Douglas",
              qualification: "",
            },
          ],
          unhandledQuotes: [],
        }),
      });

    const out = await runProductFactChecker({ html, title: "Shades Guide" });

    expect(postOpenRouterAppChat).toHaveBeenCalledTimes(4);
    expect(out).toContain("https://www.energy.gov/energysaver/energy-efficient-window-coverings");
    expect(out).toContain("https://www.hunterdouglas.com/operating-systems/motorized/powerview-automation");
  });
});
