import { describe, expect, it } from "vitest";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";
import {
  buildGoogleVerifySearchUrl,
  encodeGoogleUule,
  googleGlForCountry,
} from "@/lib/position-check/google-verify-url";

describe("encodeGoogleUule", () => {
  it("matches Whitespark Edmonton,Alberta,Canada UULE", () => {
    expect(encodeGoogleUule("Edmonton,Alberta,Canada")).toBe(
      "w+CAIQICIXRWRtb250b24sQWxiZXJ0YSxDYW5hZGE",
    );
  });
});

describe("googleGlForCountry", () => {
  it("maps Canada and US", () => {
    expect(googleGlForCountry("Canada")).toBe("ca");
    expect(googleGlForCountry("United States")).toBe("us");
  });
});

describe("buildGoogleVerifySearchUrl", () => {
  it("builds a first-page Google URL from sidebar fields", () => {
    const url = buildGoogleVerifySearchUrl({
      ...POSITION_CHECK_DEFAULT_FORM,
      keyword: "blinds near me",
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
      languageCode: "en",
    });
    expect(url).toBeTruthy();
    const parsed = new URL(url!);
    expect(parsed.hostname).toBe("www.google.com");
    expect(parsed.pathname).toBe("/search");
    expect(parsed.searchParams.get("q")).toBe("blinds near me");
    expect(parsed.searchParams.get("gl")).toBe("ca");
    expect(parsed.searchParams.get("hl")).toBe("en");
    expect(parsed.searchParams.get("uule")).toBe(
      "w+CAIQICIXRWRtb250b24sQWxiZXJ0YSxDYW5hZGE",
    );
    expect(parsed.searchParams.get("start")).toBeNull();
  });

  it("returns null without keyword or city", () => {
    expect(
      buildGoogleVerifySearchUrl({
        ...POSITION_CHECK_DEFAULT_FORM,
        keyword: "",
        locationCity: "Edmonton",
        locationCountry: "Canada",
      }),
    ).toBeNull();
    expect(
      buildGoogleVerifySearchUrl({
        ...POSITION_CHECK_DEFAULT_FORM,
        keyword: "blinds",
        locationCity: "",
        locationCountry: "Canada",
      }),
    ).toBeNull();
  });
});
