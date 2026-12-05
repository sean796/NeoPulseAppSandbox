import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/wordpress-api/connection", () => ({
  backendApiUrl: (path: string) => `http://neopulse.local/api${path}`,
}));

vi.mock("@/lib/neo-pulse-api-headers", () => ({
  neoPulseApiHeaders: (extra?: Record<string, string>) => ({
    Accept: "application/json",
    ...(extra || {}),
  }),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    start: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    done: vi.fn(),
  },
}));

import { runAiseoAudit } from "@/lib/aiseo-audit/aiseo-audit-api";

describe("runAiseoAudit", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("posts site + posts payload and returns runId on 202", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ ok: true, started: true, runId: 44, runIds: [44] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runAiseoAudit({
      siteId: "site-1",
      siteName: "Blind Magic",
      siteUrl: "https://blindmagic.com",
      username: "neo",
      appPassword: "pass",
      posts: [
        {
          postId: 99,
          url: "https://blindmagic.com/blog/test/",
          title: "Test",
          beforeHtml: "<p>before</p>",
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.started).toBe(true);
    expect(result.runId).toBe(44);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://neopulse.local/api/aiseo-audit/run");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body.siteId).toBe("site-1");
    expect(body.posts).toHaveLength(1);
    expect(body.posts[0].postId).toBe(99);
    expect(body.posts[0].beforeHtml).toBe("<p>before</p>");
  });

  it("returns ok false with HTTP error message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ error: "Drive missing" }),
      }),
    );

    const result = await runAiseoAudit({
      siteId: "site-1",
      siteUrl: "https://blindmagic.com",
      username: "neo",
      appPassword: "pass",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Drive missing");
  });
});
