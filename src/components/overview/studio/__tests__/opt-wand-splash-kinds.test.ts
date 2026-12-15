import { describe, expect, it } from "vitest";
import {
  optWandSplashKindFromLabel,
  optWandSplashKindFromMode,
} from "../opt-wand-splash-kinds";

describe("opt wand splash kinds", () => {
  it("maps rewrite modes to unique visuals", () => {
    expect(optWandSplashKindFromMode("header")).toBe("h2");
    expect(optWandSplashKindFromMode("h3")).toBe("h3");
    expect(optWandSplashKindFromMode("copy")).toBe("copy");
    expect(optWandSplashKindFromMode("both")).toBe("both");
    expect(optWandSplashKindFromMode("links")).toBe("links");
    expect(optWandSplashKindFromMode("photo")).toBe("image");
    expect(optWandSplashKindFromMode("video")).toBe("video");
  });

  it("maps status labels to unique visuals", () => {
    expect(optWandSplashKindFromLabel("Links: Blackout and Light-Filtering")).toBe(
      "links",
    );
    expect(optWandSplashKindFromLabel("H2: Skylight Shades")).toBe("h2");
    expect(optWandSplashKindFromLabel("H3: Subheading Pass")).toBe("h3");
    expect(optWandSplashKindFromLabel("Section: Skylight Shades")).toBe("both");
    expect(optWandSplashKindFromLabel("Image: Motorized")).toBe("image");
    expect(optWandSplashKindFromLabel("Local image: Overview")).toBe("local-image");
    expect(optWandSplashKindFromLabel("Wikipedia links")).toBe("wikipedia");
    expect(optWandSplashKindFromLabel("NAP audit")).toBe("nap");
    expect(optWandSplashKindFromLabel("Uploading to WordPress")).toBe("publish");
    expect(optWandSplashKindFromMode("publish")).toBe("publish");
  });
});

