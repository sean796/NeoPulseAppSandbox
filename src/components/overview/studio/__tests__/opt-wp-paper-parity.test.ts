import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioDocSectionShell } from "../studio-doc-section-shell";
import {
  OPT_PROFILE_CANDY_HEX,
  OPT_SOLID_ICON_REPORT,
  OPT_SOLID_ICON_SHARE,
} from "../opt-solid-neon-btn";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Opt WP paper parity", () => {
  it("ships paper chrome CSS with Lato scope, light tables, dark profile toolbar", () => {
    const css = readFileSync(
      resolve(__dirname, "../opt-wp-paper.css"),
      "utf8",
    );
    expect(css).toContain(".opt-wp-chrome");
    expect(css).toContain(".opt-wp-paper");
    expect(css).toContain('font-family: "Lato"');
    expect(css).toContain(".opt-wp-block-toolbar");
    expect(css).toContain("background: #18181b");
    expect(css).toContain("border: 1px solid #1e1e1e");
    expect(css).toContain("#2271b1");
  });

  it("reuses profile candy button classes (report #4D4215 / share #143D39 wells)", () => {
    expect(OPT_PROFILE_CANDY_HEX.report).toBe("#4D4215");
    expect(OPT_PROFILE_CANDY_HEX.share).toBe("#143D39");
    expect(OPT_SOLID_ICON_REPORT).toContain("bg-orange-500/15");
    expect(OPT_SOLID_ICON_SHARE).toContain("bg-teal-500/15");
    expect(OPT_SOLID_ICON_REPORT).toContain("property-candy-icon-btn");
    expect(OPT_SOLID_ICON_SHARE).toContain("text-white");
  });

  it("renders section shell as a frame only (title/toolbar live in prose editor)", () => {
    const html = renderToStaticMarkup(
      createElement(
        StudioDocSectionShell,
        {
          id: "studio-sec-test",
          ariaLabel: "Test block",
        },
        createElement("p", null, "Body"),
      ),
    );

    expect(html).toContain('id="studio-sec-test"');
    expect(html).toContain("Body");
    expect(html).not.toContain(">H2</span>");
    expect(html).not.toContain(">Copy</span>");
  });

  it("pops a portaled floating toolbar when the section box is focused", () => {
    const src = readFileSync(
      resolve(__dirname, "../../OverviewSectionProseEditor.tsx"),
      "utf8",
    );
    expect(src).toContain("onFocusCapture");
    expect(src).toContain("boxFocused");
    expect(src).toContain("createPortal");
    expect(src).toContain("OptWpBlockToolbar");
  });

  it("pins the floating toolbar to the paper scrollport, not the window top", () => {
    const src = readFileSync(
      resolve(__dirname, "../../OverviewSectionProseEditor.tsx"),
      "utf8",
    );
    expect(src).toContain("getOverflowYScrollParent");
    expect(src).toContain("clip.top");
    expect(src).not.toContain("Math.max(8, rect.top");
  });
});

