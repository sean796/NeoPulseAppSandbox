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
    expect(css).toContain(".opt-wp-block-toolbar__row");
    expect(css).toContain("flex-direction: column");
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

  it("expands Opt-only jewel tints so format/AI controls avoid repeating hues", () => {
    const neon = readFileSync(
      resolve(__dirname, "../opt-solid-neon-btn.ts"),
      "utf8",
    );
    expect(neon).toContain("OPT_SOLID_ICON_EMERALD");
    expect(neon).toContain("OPT_SOLID_ICON_VIOLET");
    expect(neon).toContain("OPT_SOLID_ICON_FUCHSIA");
    expect(neon).toContain("OPT_SOLID_ICON_ROSE");
    expect(neon).toContain("OPT_SOLID_PILL_SKY");
    expect(neon).toContain("OPT_SOLID_PILL_PURPLE");
    expect(neon).toContain("OPT_SOLID_PILL_CYAN");

    const toolbar = readFileSync(
      resolve(__dirname, "../opt-wp-block-toolbar.tsx"),
      "utf8",
    );
    expect(toolbar).toContain("OPT_SOLID_ICON_EMERALD");
    expect(toolbar).toContain("OPT_SOLID_ICON_CYAN");
    expect(toolbar).toContain("OPT_SOLID_ICON_INDIGO");
    expect(toolbar).toContain("OPT_SOLID_ICON_VIOLET");
    expect(toolbar).toContain("OPT_SOLID_ICON_FUCHSIA");
    expect(toolbar).toContain("OPT_SOLID_ICON_AMBER");
    expect(toolbar).toContain("OPT_SOLID_ICON_ROSE");
    expect(toolbar).toContain("OPT_SOLID_PILL_SKY");
    expect(toolbar).toContain("OPT_SOLID_PILL_PURPLE");
    expect(toolbar).toContain("OPT_SOLID_PILL_EMERALD");
    expect(toolbar).toContain("OPT_SOLID_PILL_CYAN");
    expect(toolbar).toContain("OPT_SOLID_PILL_MEETING");
    expect(toolbar).toContain("onH3");
    expect(toolbar).toContain(">H3</span>");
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
    expect(src).toContain("opt-wp-block-toolbar-menu");
    expect(src).not.toContain("Math.max(8, rect.top");
  });

  it("keeps the floating toolbar open for the Image dropdown portal", () => {
    const editor = readFileSync(
      resolve(__dirname, "../../OverviewSectionProseEditor.tsx"),
      "utf8",
    );
    expect(editor).toContain("isOptToolbarFocusTarget");
    expect(editor).toContain("opt-wp-block-toolbar-menu");
    expect(editor).toContain("requestAnimationFrame");

    const toolbar = readFileSync(
      resolve(__dirname, "../opt-wp-block-toolbar.tsx"),
      "utf8",
    );
    expect(toolbar).toContain('modal={false}');
    expect(toolbar).toContain("opt-wp-block-toolbar-menu");
    expect(toolbar).toContain("onCloseAutoFocus");
  });

  it("registers OptSection image/video with shared remove chrome for all multimedia", () => {
    const prose = readFileSync(
      resolve(__dirname, "../../OverviewSectionProseEditor.tsx"),
      "utf8",
    );
    expect(prose).toContain("OptSectionVideo");
    expect(prose).toContain("OptSectionImage");
    expect(prose).toContain("opt-section-video-extension");
    expect(prose).toContain("opt-section-image-extension");
    expect(prose).not.toContain('from "@tiptap/extension-image"');

    const videoExt = readFileSync(
      resolve(__dirname, "../opt-section-video-extension.ts"),
      "utf8",
    );
    expect(videoExt).toContain('name: "optSectionVideo"');
    expect(videoExt).toContain("figure.wp-block-video");
    expect(videoExt).toContain('tag: "video[src]"');
    expect(videoExt).toContain("ReactNodeViewRenderer");
    expect(videoExt).toContain("OptSectionVideoNodeView");

    const imageExt = readFileSync(
      resolve(__dirname, "../opt-section-image-extension.ts"),
      "utf8",
    );
    expect(imageExt).toContain("OptSectionImage");
    expect(imageExt).toContain("figure.wp-block-image");
    expect(imageExt).toContain("OptSectionImageNodeView");
    expect(imageExt).toContain("ReactNodeViewRenderer");

    const chrome = readFileSync(
      resolve(__dirname, "../OptSectionMediaBlockChrome.tsx"),
      "utf8",
    );
    expect(chrome).toContain("opt-section-media-block");
    expect(chrome).toContain("onRemove");

    const videoView = readFileSync(
      resolve(__dirname, "../OptSectionVideoNodeView.tsx"),
      "utf8",
    );
    expect(videoView).toContain('removeLabel="Remove video"');
    expect(videoView).toContain("OptSectionMediaBlockChrome");

    const imageView = readFileSync(
      resolve(__dirname, "../OptSectionImageNodeView.tsx"),
      "utf8",
    );
    expect(imageView).toContain('removeLabel="Remove image"');
    expect(imageView).toContain("OptSectionMediaBlockChrome");
  });


  it("exposes Image and Video wands for internal HD/site media", () => {
    const toolbar = readFileSync(
      resolve(__dirname, "../opt-wp-block-toolbar.tsx"),
      "utf8",
    );
    expect(toolbar).toContain('aria-label="Format"');
    expect(toolbar).toContain('aria-label="AI rewrite"');
    expect(toolbar).toContain('aria-label="Edit"');
    expect(toolbar).toContain('label="Undo"');
    expect(toolbar).toContain('label="Redo"');
    expect(toolbar).toContain('label="Paragraph"');
    expect(toolbar).toContain('label="Unlink"');
    expect(toolbar).toContain('label="Strikethrough"');
    expect(toolbar).toContain('label="Horizontal rule"');
    expect(toolbar).toContain('label="Clear formatting"');
    expect(toolbar).toContain("setParagraph");
    expect(toolbar).toContain("unsetLink");
    expect(toolbar).toContain("toggleStrike");
    expect(toolbar).toContain("setHorizontalRule");
    expect(toolbar).toContain("unsetAllMarks");
    expect(toolbar).toContain('aria-label="Extras"');
    expect(toolbar).toContain("opt-wp-block-toolbar__row");
    expect(toolbar).toContain("onImage");
    expect(toolbar).toContain("onLocalImage");
    expect(toolbar).toContain("onVideo");
    expect(toolbar).toContain("DropdownMenu");
    expect(toolbar).toContain(">Image</span>");
    expect(toolbar).toContain(">Video</span>");
    expect(toolbar).toContain("Internal");
    expect(toolbar).toContain("Local image");
    expect(toolbar).toContain("OPT_SOLID_PILL_REPORT");
    expect(toolbar).toContain("Section image options");
    expect(toolbar).toContain("Insert internal section video");

    const body = readFileSync(
      resolve(__dirname, "../OverviewDocBodySections.tsx"),
      "utf8",
    );
    expect(body).toContain("handlePlaceBlogPassageMedia");
    expect(body).toContain("handlePlaceElementorPassageMedia");
    expect(body).toContain("handleSectionLocalImage");
    expect(body).toContain('onImage: () => void handlePlaceBlogPassageMedia(secIdx, "photo")');
    expect(body).toContain("onLocalImage: () => void handleSectionLocalImage(sec.title)");
    expect(body).toContain('onVideo: () => void handlePlaceBlogPassageMedia(secIdx, "video")');

    const lead = readFileSync(
      resolve(__dirname, "../OverviewDocLeadSections.tsx"),
      "utf8",
    );
    expect(lead).toContain('handlePlaceLeadMedia("overview", "photo")');
    expect(lead).toContain('handlePlaceLeadMedia("answer", "video")');
    expect(lead).toContain("onLocalImage: () => void handleSectionLocalImage(title)");

    const hook = readFileSync(
      resolve(__dirname, "../use-overview-doc-section-blocks.ts"),
      "utf8",
    );
    expect(hook).toContain("placeHunterDouglasSectionMedia");
    expect(hook).toContain("prependSectionMediaMarkup");
    expect(hook).toContain("handlePlaceBlogPassageMedia");
    expect(hook).toContain("handlePlaceLeadMedia");
    expect(hook).toContain("handleSectionLocalImage");
    expect(hook).toContain("forcedSectionHeader");

    const api = readFileSync(
      resolve(__dirname, "../../../../lib/hunter-douglas-sitemap/hunter-douglas-sitemap-api.ts"),
      "utf8",
    );
    expect(api).toContain("place-section-media");
    expect(api).toContain("prependSectionMediaMarkup");

    const phpRoute = readFileSync(
      resolve(
        __dirname,
        "../../../../../wordpress-plugins/neo-pulse-app/includes/hunter-douglas-sitemap/class-hd-sitemap-route.php",
      ),
      "utf8",
    );
    expect(phpRoute).toContain("LENIENT semantic fit");
    expect(phpRoute).toContain("[9x16-reel]");
    expect(phpRoute).toContain("CATEGORY_RESEARCH");
    expect(phpRoute).toContain("openrouter_pick_catalog_id");
    expect(phpRoute).toContain("Good enough beats perfect");
  });

  it("places Auto Research (Search) next to Auto SEO on the document bar", () => {
    const canvas = readFileSync(
      resolve(__dirname, "../OverviewVisualDocCanvas.tsx"),
      "utf8",
    );
    expect(canvas).toContain("Auto Research");
    expect(canvas).toContain("handleResearchAll");
    expect(canvas).toContain("PROPERTY_CANDY_ICON_SETTINGS");
    expect(canvas).toContain("<Search");
    expect(canvas).toContain("resolveOverviewActiveOrSelectedScopeUrlKeys");
    expect(canvas).toContain("open document only");
    const actions = canvas.slice(canvas.indexOf("studioTitleActions"));
    expect(actions.indexOf("handleResearchAll")).toBeGreaterThan(-1);
    expect(actions.indexOf("handleAutoSeo")).toBeGreaterThan(
      actions.indexOf("handleResearchAll"),
    );
  });

  it("shows OptWandSplashOverlay for every AI wand action via passageStatus", () => {
    const canvas = readFileSync(
      resolve(__dirname, "../OverviewVisualDocCanvas.tsx"),
      "utf8",
    );
    expect(canvas).toContain("OptWandSplashOverlay");
    expect(canvas).toContain("wandSplashVisible");
    expect(canvas).toContain("uploadSplashVisible");
    expect(canvas).toContain('status === "uploading"');
    expect(canvas).toContain('"publish"');
    expect(canvas).toContain("Uploading to WordPress");
    expect(canvas).toContain("hideBodyUnderSplash");

    const overlay = readFileSync(
      resolve(__dirname, "../OptWandSplashOverlay.tsx"),
      "utf8",
    );
    expect(overlay).toContain("NeoPulseSplashMark");
    expect(overlay).toContain("OptWandSplashVisual");
    expect(overlay).toContain('fontFamily: \'"Lato"');
    expect(overlay).toContain("optWandSplashShimmer");
    expect(overlay).not.toContain("NEO Pulse ·");

    const visual = readFileSync(
      resolve(__dirname, "../OptWandSplashVisual.tsx"),
      "utf8",
    );
    expect(visual).toContain('viewBox="0 0 320 148"');
    expect(visual).toContain("H2Visual");
    expect(visual).toContain("H3Visual");
    expect(visual).toContain("CopyVisual");
    expect(visual).toContain("BothVisual");
    expect(visual).toContain("LinksVisual");
    expect(visual).toContain("ImageVisual");
    expect(visual).toContain("VideoVisual");
    expect(visual).toContain("NapVisual");
    expect(visual).toContain("WikipediaVisual");
    expect(visual).toContain("LocalImageVisual");
    expect(visual).toContain("PublishVisual");
    expect(visual).toContain("publish: PublishVisual");

    const kinds = readFileSync(
      resolve(__dirname, "../opt-wand-splash-kinds.ts"),
      "utf8",
    );
    expect(kinds).toContain("optWandSplashKindFromMode");
    expect(kinds).toContain("optWandSplashKindFromLabel");

    const hook = readFileSync(
      resolve(__dirname, "../use-overview-doc-section-blocks.ts"),
      "utf8",
    );
    expect(hook).toContain("onPassageStatusChange");
    expect(hook).toContain("optWandSplashKindFromMode");
    expect(hook).toContain("visual: optWandSplashKindFromMode(mode)");
    expect(hook).toContain("handleRewriteLeadH3");
    expect(hook).toContain('visual: "local-image"');
    expect(hook).toContain('visual: "wikipedia"');
  });

  it("exposes Links wand on the AI toolbar for section-only link redo", () => {
    const toolbar = readFileSync(
      resolve(__dirname, "../opt-wp-block-toolbar.tsx"),
      "utf8",
    );
    expect(toolbar).toContain("onLinks");
    expect(toolbar).toContain("onWikipediaLinks");
    expect(toolbar).toContain(">Links</span>");
    expect(toolbar).toContain("Wikipedia");

    const body = readFileSync(
      resolve(__dirname, "../OverviewDocBodySections.tsx"),
      "utf8",
    );
    expect(body).toContain('onLinks: () => void handleRewriteBlogPassage(secIdx, "links")');
    expect(body).toContain('onH3: () => void handleRewriteBlogPassage(secIdx, "h3")');
    expect(body).toContain("onWikipediaLinks: handleSectionWikipediaLinks");
    expect(body).toContain("Redo internal links in this section");

    const lead = readFileSync(
      resolve(__dirname, "../OverviewDocLeadSections.tsx"),
      "utf8",
    );
    expect(lead).toContain("handleRewriteLeadLinks");
    expect(lead).toContain("handleRewriteLeadH3");
    expect(lead).toContain('onLinks: () => void handleRewriteLeadLinks("overview")');
    expect(lead).toContain('onLinks: () => void handleRewriteLeadLinks("answer")');
    expect(lead).toContain('onH3: () => void handleRewriteLeadH3("overview")');
    expect(lead).toContain('onH3: () => void handleRewriteLeadH3("answer")');
    expect(lead).toContain("onWikipediaLinks: handleSectionWikipediaLinks");

    const block = readFileSync(
      resolve(__dirname, "../OverviewDocSectionBlock.tsx"),
      "utf8",
    );
    expect(block).toContain("isSapSource ? handleSectionWikipediaLinks : undefined");

    const hook = readFileSync(
      resolve(__dirname, "../use-overview-doc-section-blocks.ts"),
      "utf8",
    );
    expect(hook).toContain("handleSectionWikipediaLinks");
    expect(hook).toContain("isSapSource");
    expect(hook).toContain("onAiWikipediaLink");

    const passage = readFileSync(
      resolve(__dirname, "../../../../lib/overview/overview-blog-passage-sections.ts"),
      "utf8",
    );
    expect(passage).toContain('"links"');
    expect(passage).toContain("Section Links Editor");
  });
});

