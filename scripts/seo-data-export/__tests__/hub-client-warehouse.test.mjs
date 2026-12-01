import { describe, expect, it } from "vitest";
import { createHubClient } from "../hub-client.mjs";

describe("hub-client warehouse auth", () => {
  it("sets warehouse scratch headers for getClient/getAccounts", async () => {
    /** @type {RequestInit[]} */
    const calls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    try {
      const hub = createHubClient({
        hubBase: "https://example.test",
        readKey: "read-key",
        syncKey: "sync-key",
        hostToken: "host-token",
      });
      await hub.getClient({ siteId: "wp-1", preset: "custom", startDate: "2026-01-01", endDate: "2026-01-31" });
      await hub.getAccounts({ preset: "last_30" });
      expect(calls).toHaveLength(2);
      for (const call of calls) {
        const headers = call.init?.headers || {};
        expect(headers.Authorization).toBe("Bearer read-key");
        expect(headers["X-Neo-Pulse-Warehouse-Read"]).toBe("1");
        expect(headers["X-Neo-Pulse-Warehouse-Sync"]).toBe("sync-key");
      }
      expect(String(calls[0].url)).toContain("white-label/v1/client");
      expect(String(calls[1].url)).toContain("white-label/v1/accounts");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
