import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildWhiteLabelAccountsPath,
  buildWhiteLabelClientPath,
  buildWhiteLabelClientShareUrl,
  fetchWhiteLabelClientReport,
  getCachedWhiteLabelClientReport,
  isWhiteLabelCustomHost,
  isWhiteLabelOk,
  issueWhiteLabelShareLink,
  readWhiteLabelCustomHost,
  readWhiteLabelPublicOrigin,
  readWhiteLabelTokenFromSearch,
  WHITE_LABEL_CLIENT_SHARE_PARAM,
  WHITE_LABEL_TOKEN_PARAM,
} from "@/lib/white-label-report/white-label-report-api";
import type { WhiteLabelApiError, WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";

describe("white-label-report-api", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("builds /white-label client and accounts paths when no custom host is set", () => {
    vi.stubEnv("VITE_WHITE_LABEL_CUSTOM_HOST", "");
    expect(readWhiteLabelCustomHost()).toBe("");
    expect(isWhiteLabelCustomHost("neo-pulse-static.onrender.com")).toBe(false);
    expect(buildWhiteLabelClientPath("blind-magic")).toBe("/white-label/blind-magic");
    expect(buildWhiteLabelAccountsPath()).toBe("/white-label");
  });

  it("detects custom DNS host and shortens paths", () => {
    vi.stubEnv("VITE_WHITE_LABEL_CUSTOM_HOST", "seo.neodigital.ca");
    expect(readWhiteLabelCustomHost()).toBe("seo.neodigital.ca");
    expect(isWhiteLabelCustomHost("seo.neodigital.ca")).toBe(true);
    expect(isWhiteLabelCustomHost("neo-pulse-static.onrender.com")).toBe(false);
  });

  it("reads wlk token and legacy k from search", () => {
    expect(readWhiteLabelTokenFromSearch("wlk=abc&startDate=2026-01-01")).toBe("abc");
    expect(readWhiteLabelTokenFromSearch("?k=legacy")).toBe("legacy");
    expect(readWhiteLabelTokenFromSearch("")).toBe("");
  });

  it("builds share URLs with wlk token on the current origin", () => {
    vi.stubEnv("VITE_WHITE_LABEL_CUSTOM_HOST", "");
    vi.stubEnv("VITE_WHITE_LABEL_PUBLIC_ORIGIN", "http://127.0.0.1:8080");

    const url = buildWhiteLabelClientShareUrl({
      siteDisplayName: "Blind Magic",
      token: "tok_abc",
      startDate: "2026-03-01",
      endDate: "2026-03-07",
      adsUrl: "https://ads.example.com/blind-magic",
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe("http://127.0.0.1:8080");
    expect(parsed.pathname).toBe("/white-label/blind-magic");
    expect(parsed.searchParams.get(WHITE_LABEL_TOKEN_PARAM)).toBe("tok_abc");
    expect(parsed.searchParams.get("k")).toBeNull();
    expect(parsed.searchParams.get("startDate")).toBe("2026-03-01");
    expect(parsed.searchParams.get("endDate")).toBe("2026-03-07");
    expect(parsed.searchParams.get("adsUrl")).toBe("https://ads.example.com/blind-magic");
    expect(parsed.searchParams.get(WHITE_LABEL_CLIENT_SHARE_PARAM)).toBe("1");
  });

  it("rebuilds issued links onto the browser origin with the returned token", async () => {
    vi.stubEnv("VITE_WHITE_LABEL_PUBLIC_ORIGIN", "");
    vi.stubGlobal("window", {
      location: {
        protocol: "http:",
        host: "127.0.0.1:8080",
        hostname: "127.0.0.1",
        origin: "http://127.0.0.1:8080",
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            shareUrl: "https://neo-pulse-static.onrender.com/white-label/blind-magic?k=server-tok",
            accountsUrl: "https://neo-pulse-static.onrender.com/white-label?k=agency",
            clientSlug: "blind-magic",
            siteId: "wp-1",
            siteName: "Blind Magic",
            token: "client-tok",
            agencyToken: "agency-tok",
            adsUrl: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const result = await issueWhiteLabelShareLink({
      siteId: "wp-1",
      startDate: "2026-03-01",
      endDate: "2026-03-07",
    });
    expect(isWhiteLabelOk(result)).toBe(true);
    if (isWhiteLabelOk(result)) {
      expect(result.shareUrl).toBe(
        "http://127.0.0.1:8080/white-label/blind-magic?wlk=client-tok&clientShare=1&startDate=2026-03-01&endDate=2026-03-07",
      );
      expect(result.accountsUrl).toBe(
        "http://127.0.0.1:8080/white-label?wlk=agency-tok&startDate=2026-03-01&endDate=2026-03-07",
      );
    }
  });

  it("forwards the share token on client report fetch and parses ok payloads", async () => {
    const payload: WhiteLabelClientReport = {
      ok: true,
      site: {
        id: "wp-1",
        name: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        slug: "blind-magic",
        clientLogoUrl: null,
      },
      period: { startDate: "2026-03-01", endDate: "2026-03-07" },
      promptwatch: { skipped: true, reason: "missing_project" },
      gsc: { skipped: true, reason: "missing_site_url" },
      ndusLeads: { skipped: true, reason: "ndus_unavailable" },
      ga4: { skipped: true, reason: "missing_ga4_property_id" },
      sources: {
        promptwatch: "skipped",
        gsc: "skipped",
        ndusLeads: "skipped",
        ga4: "skipped",
      },
      fetchedAt: "2026-03-08T00:00:00Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(url).toContain("/organic-dashboard/white-label/client?");
      expect(url).toContain("wlk=secret-token");
      expect(url).toContain("clientSlug=blind-magic");
      expect(init?.headers).toMatchObject({
        Accept: "application/json",
        "X-White-Label-Token": "secret-token",
      });
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchWhiteLabelClientReport({
      token: "secret-token",
      clientSlug: "blind-magic",
      startDate: "2026-03-01",
      endDate: "2026-03-07",
    });

    expect(isWhiteLabelOk(result)).toBe(true);
    if (isWhiteLabelOk(result)) {
      expect(result.site.slug).toBe("blind-magic");
      expect(result.promptwatch.skipped).toBe(true);
    }
  });

  it("seeds ai/seo/spend caches when fetching tab=all", async () => {
    const payload: WhiteLabelClientReport = {
      ok: true,
      site: {
        id: "wp-1",
        name: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        slug: "blind-magic",
        clientLogoUrl: null,
      },
      period: { startDate: "2026-03-01", endDate: "2026-03-07" },
      promptwatch: { skipped: true, reason: "missing_project" },
      gsc: { skipped: true, reason: "missing_site_url" },
      ndusLeads: { skipped: true, reason: "ndus_unavailable" },
      ga4: { skipped: true, reason: "missing_ga4_property_id" },
      sources: {
        promptwatch: "skipped",
        gsc: "skipped",
        ndusLeads: "skipped",
        ga4: "skipped",
      },
      fetchedAt: "2026-03-08T00:00:00Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await fetchWhiteLabelClientReport({
      token: "secret-token",
      clientSlug: "blind-magic",
      startDate: "2026-03-01",
      endDate: "2026-03-07",
      tab: "all",
    });

    expect(
      getCachedWhiteLabelClientReport({
        token: "secret-token",
        clientSlug: "blind-magic",
        startDate: "2026-03-01",
        endDate: "2026-03-07",
        tab: "seo",
      })?.site.slug,
    ).toBe("blind-magic");
    expect(
      getCachedWhiteLabelClientReport({
        token: "secret-token",
        clientSlug: "blind-magic",
        startDate: "2026-03-01",
        endDate: "2026-03-07",
        tab: "ai",
      })?.promptwatch?.skipped,
    ).toBe(true);
  });

  it("sends a single tab and caches only that tab, so other tabs still fetch their own sections", async () => {
    const payload: WhiteLabelClientReport = {
      ok: true,
      site: {
        id: "wp-1",
        name: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        slug: "blind-magic",
        clientLogoUrl: null,
      },
      period: { startDate: "2026-04-01", endDate: "2026-04-07" },
      promptwatch: { skipped: true, reason: "missing_project" },
      ndusLeads: { skipped: true, reason: "ndus_unavailable" },
      sources: { promptwatch: "skipped", ndusLeads: "skipped" },
      fetchedAt: "2026-04-08T00:00:00Z",
    } as WhiteLabelClientReport;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(new URL(String(input), "http://x").searchParams.get("tab")).toBe("ai");
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const args = {
      siteId: "wp-1",
      clientSlug: "blind-magic",
      startDate: "2026-04-01",
      endDate: "2026-04-07",
    };
    await fetchWhiteLabelClientReport({ ...args, tab: "ai" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getCachedWhiteLabelClientReport({ ...args, tab: "ai" })?.site.slug).toBe("blind-magic");
    expect(getCachedWhiteLabelClientReport({ ...args, tab: "seo" })).toBeNull();
    expect(getCachedWhiteLabelClientReport({ ...args, tab: "ppc" })).toBeNull();
  });

  it("surfaces unauthorized errors without fabricating a report", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ ok: false, error: "Invalid share token for this client." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const result = await fetchWhiteLabelClientReport({
      token: "bad",
      clientSlug: "blind-magic",
    });

    expect(isWhiteLabelOk(result)).toBe(false);
    expect((result as WhiteLabelApiError).error).toContain("Invalid share token");
  });
});
