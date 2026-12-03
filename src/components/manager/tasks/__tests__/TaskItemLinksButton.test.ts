import { describe, expect, it } from "vitest";
import {
  formatTaskLinkDisplay,
  normalizeTaskLinkUrl,
} from "../TaskItemLinksButton";

describe("normalizeTaskLinkUrl", () => {
  it("accepts valid https and http URLs", () => {
    expect(
      normalizeTaskLinkUrl(
        "https://docs.google.com/document/d/1dv-hGmY55lx4HNXkKbBCKRn3Er/edit",
      ),
    ).toBe("https://docs.google.com/document/d/1dv-hGmY55lx4HNXkKbBCKRn3Er/edit");
    expect(normalizeTaskLinkUrl("http://example.com/path?a=1")).toBe(
      "http://example.com/path?a=1",
    );
  });

  it("prepends https:// for bare domains and host:port", () => {
    expect(normalizeTaskLinkUrl("docs.google.com/spreadsheets/d/abc")).toBe(
      "https://docs.google.com/spreadsheets/d/abc",
    );
    expect(normalizeTaskLinkUrl("  www.customshadesoflondon.ca/blog/  ")).toBe(
      "https://www.customshadesoflondon.ca/blog/",
    );
    expect(normalizeTaskLinkUrl("example.com:8080/test")).toBe(
      "https://example.com:8080/test",
    );
  });

  it("rejects empty, whitespace, non-http schemes, and invalid hosts", () => {
    expect(normalizeTaskLinkUrl("")).toBeNull();
    expect(normalizeTaskLinkUrl("   ")).toBeNull();
    expect(normalizeTaskLinkUrl("not a url")).toBeNull();
    expect(normalizeTaskLinkUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeTaskLinkUrl("data:text/html,hi")).toBeNull();
    expect(normalizeTaskLinkUrl("mailto:test@example.com")).toBeNull();
    expect(normalizeTaskLinkUrl("ftp://files.example.com/a")).toBeNull();
    expect(normalizeTaskLinkUrl("localhost")).toBeNull();
  });
});

describe("formatTaskLinkDisplay", () => {
  it("strips www. and trailing root slash and truncates long paths", () => {
    expect(formatTaskLinkDisplay("https://www.blindmagic.com/")).toBe(
      "blindmagic.com",
    );
    expect(formatTaskLinkDisplay("https://blindmagic.com/blog/shades")).toBe(
      "blindmagic.com/blog/shades",
    );
    const longUrl =
      "https://docs.google.com/document/d/1dv-hGmY55lx4HNXkKbBCKRn3Er-YbMt7NJW_m7WDVwo/edit";
    const formatted = formatTaskLinkDisplay(longUrl);
    expect(formatted.startsWith("docs.google.com/document/d/")).toBe(true);
    expect(formatted.endsWith("...")).toBe(true);
    expect(formatted.length).toBeLessThanOrEqual(42);
  });
});
