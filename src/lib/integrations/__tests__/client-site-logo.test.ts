import { describe, expect, it } from "vitest";
import {
  extractLogoUrlFromHtml,
  preferPlainUploadsIconUrl,
  resolveClientReportLogoUrl,
  resolveClientSiteOrigin,
} from "@/lib/integrations/client-site-logo";

describe("resolveClientSiteOrigin", () => {
  it("prefers productionSiteUrl over siteUrl", () => {
    expect(
      resolveClientSiteOrigin({
        siteUrl: "https://staging.example.com",
        productionSiteUrl: "https://example.com/",
      }),
    ).toBe("https://example.com");
  });
});

describe("extractLogoUrlFromHtml", () => {
  const page = "https://client.example.com/";

  it("reads og:image", () => {
    const html = `<html><head><meta property="og:image" content="/assets/logo.png" /></head></html>`;
    const r = extractLogoUrlFromHtml(html, page);
    expect(r?.source).toBe("og:image");
    expect(r?.logoUrl).toBe("https://client.example.com/assets/logo.png");
  });

  it("reads apple-touch-icon before generic icon", () => {
    const html = `<html><head>
      <link rel="icon" href="/favicon.ico" />
      <link rel="apple-touch-icon" href="/apple.png" />
    </head></html>`;
    const r = extractLogoUrlFromHtml(html, page);
    expect(r?.source).toBe("apple-touch-icon");
    expect(r?.logoUrl).toBe("https://client.example.com/apple.png");
  });

  it("reads JSON-LD Organization logo", () => {
    const html = `<script type="application/ld+json">{"@type":"Organization","logo":{"url":"https://cdn.example.com/logo.webp"}}</script>`;
    const r = extractLogoUrlFromHtml(html, page);
    expect(r?.source).toBe("json-ld");
    expect(r?.logoUrl).toBe("https://cdn.example.com/logo.webp");
  });

  it("returns null when no candidates", () => {
    expect(extractLogoUrlFromHtml("<html></html>", page)).toBeNull();
  });

  it("keeps the JSON-LD wordmark and also saves the largest square icon", () => {
    const html = `<html><head>
      <link rel="icon" href="/favicon-32.png" sizes="32x32" />
      <link rel="apple-touch-icon" href="/apple-180.png" sizes="180x180" />
      <script type="application/ld+json">{"@type":"Organization","logo":"https://cdn.example.com/wordmark.svg"}</script>
    </head></html>`;
    const r = extractLogoUrlFromHtml(html, page);
    expect(r?.source).toBe("json-ld");
    expect(r?.logoUrl).toBe("https://cdn.example.com/wordmark.svg");
    expect(r?.iconUrl).toBe("https://client.example.com/apple-180.png");
  });

  it("prefers a plain uploads path over a cache url", () => {
    const page = "https://client.example.com/";
    const cached =
      "https://client.example.com/wp-content/cache/nitropack/abc/wp-content/uploads/2024/icon.png?rev=9";
    expect(preferPlainUploadsIconUrl(cached, page)).toBe(
      "https://client.example.com/wp-content/uploads/2024/icon.png",
    );
    const plain = "https://client.example.com/wp-content/uploads/2024/icon.png?ver=3";
    expect(preferPlainUploadsIconUrl(plain, page)).toBe(plain);
  });
});

describe("resolveClientReportLogoUrl", () => {
  const logo = "https://client.example.com/wordmark.svg";
  const icon = "https://client.example.com/apple-180.png";

  it("keeps today's logo when the setting is unset", () => {
    expect(resolveClientReportLogoUrl({ clientLogoUrl: logo, clientIconUrl: icon })).toBe(logo);
  });

  it("shows the icon when asked and falls back to the logo when none is saved", () => {
    expect(
      resolveClientReportLogoUrl({ clientLogoUrl: logo, clientIconUrl: icon, prefer: "icon" }),
    ).toBe(icon);
    expect(resolveClientReportLogoUrl({ clientLogoUrl: logo, prefer: "icon" })).toBe(logo);
  });

  it("keeps a hand-set logo", () => {
    expect(
      resolveClientReportLogoUrl({
        clientLogoUrl: logo,
        clientIconUrl: icon,
        clientLogoSource: "manual",
        prefer: "icon",
      }),
    ).toBe(logo);
    expect(
      resolveClientReportLogoUrl({
        clientLogoUrl: logo,
        clientIconUrl: icon,
        clientLogoSource: "upload",
        prefer: "icon",
      }),
    ).toBe(logo);
  });
});
