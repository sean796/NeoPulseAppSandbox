import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BulkPromptComposePanel } from "../BulkPromptComposePanel";

describe("BulkPromptComposePanel Universal Layout", () => {
  it("renders Creator Studio list-style per-post idea builder and import fields", () => {
    const html = renderToStaticMarkup(
      createElement(BulkPromptComposePanel, {
        studioMode: "creator",
        generalIntent: "",
        onGeneralIntentChange: () => {},
        ideaItems: ["Motorized shades for west-facing rooms", "", "Blackout bedroom guide"],
        onIdeaItemsChange: () => {},
        numberOfBlogs: 3,
        onNumberOfBlogsChange: () => {},
        optionalPrompt: "Professional",
        onOptionalPromptChange: () => {},
        workspaceBusy: false,
        hasGeneratedChecklist: false,
      }),
    );

    expect(html).toContain("Creator Studio");
    expect(html).toContain("creatorStudioVisualBreathe");
    expect(html).toContain("backdrop-blur-md");
    expect(html).toContain("invisible");
    expect(html).toContain("max-w-7xl");
    expect(html).toContain("bg-zinc-900/70");
    expect(html).toContain("Post ideas list");
    expect(html).toContain("Post 1 idea or topic (optional)");
    expect(html).toContain("Post 2 idea or topic (optional)");
    expect(html).toContain("Post 3 idea or topic (optional)");
    expect(html).toContain("Motorized shades for west-facing rooms");
    expect(html).toContain("Blackout bedroom guide");
    expect(html).toContain("Add idea");
    expect(html).toContain("Remove post 1");
    expect(html).toContain("Articles in batch:");
    expect(html).toContain("Tone, audience, or angle");
    expect(html).toContain("Template");
    expect(html).toContain("Browse files");
    expect(html).toContain("rounded-none bg-black");
    expect(html).toContain(">CSV<");
    expect(html).toContain(">DOCX<");
    expect(html).toContain(">MD<");
    expect(html).toContain(">HTML<");
    expect(html).toContain(">TXT<");
  });

  it("renders Industry verticals as a square black toggle that stays inline (no modal)", () => {
    const html = renderToStaticMarkup(
      createElement(BulkPromptComposePanel, {
        studioMode: "creator",
        generalIntent: "",
        onGeneralIntentChange: () => {},
        numberOfBlogs: 1,
        onNumberOfBlogsChange: () => {},
        optionalPrompt: "",
        onOptionalPromptChange: () => {},
        workspaceBusy: false,
        hasGeneratedChecklist: false,
        verticalBenchmark: {
          contentTypeFilter: "post",
          onContentTypeFilterChange: () => {},
          tagFilter: "",
          onTagFilterChange: () => {},
          tagFilterOptions: [],
          rosterSites: [],
          selectedSiteIds: new Set<string>(),
          clientTagLabelBySiteId: {},
          onToggleSite: () => {},
          onSelectAllChange: () => {},
          blogCount: 1,
          onBlogCountChange: () => {},
          gridCsvContext: null,
          gridCsvFileName: null,
          gridCsvParsing: false,
          onGridCsvFile: () => {},
          onClearGridCsv: () => {},
          generating: false,
          workspaceBusy: false,
          hasGeneratedChecklist: false,
          canDownloadCsv: false,
          onGenerateIdeas: () => {},
          onApprove: () => {},
          onDownloadCsv: () => {},
        },
      }),
    );
    expect(html).toContain("Industry verticals (0/0)");
    expect(html).toContain("rounded-none bg-black");
    expect(html).not.toContain("rounded-full bg-black");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Show industry verticals");
    expect(html).toContain("Post 1 idea or topic (optional)");
    expect(html).not.toContain("Remove post 1");
    expect(html).not.toContain('role="dialog"');
  });

  it("renders Press Release mode with matching topic area and universal 4-tier slot structure", () => {
    const html = renderToStaticMarkup(
      createElement(BulkPromptComposePanel, {
        studioMode: "press-release",
        generalIntent: "",
        onGeneralIntentChange: () => {},
        numberOfBlogs: 1,
        onNumberOfBlogsChange: () => {},
        optionalPrompt: "",
        onOptionalPromptChange: () => {},
        workspaceBusy: false,
        hasGeneratedChecklist: false,
        pressRelease: {
          keyword: "Acme product launch",
          onKeywordChange: () => {},
          title: "New 2026 Release",
          onTitleChange: () => {},
          isProcessing: false,
          canRun: true,
          onRun: () => {},
          onClear: () => {},
          resultMarkdown: null,
        },
      }),
    );

    expect(html).toMatch(/min-h-\[(5|7\.5)rem\]/);
    expect(html).toContain("max-w-5xl");
    expect(html).toContain("Press release topic, news angle");
    expect(html).toContain("Headline override (optional)");
    expect(html).not.toContain("Generate PR");
  });

  it("keeps press-release on max-w-5xl and creator on max-w-7xl without decorative borders", () => {
    const creator = renderToStaticMarkup(
      createElement(BulkPromptComposePanel, {
        studioMode: "creator",
        generalIntent: "Test",
        onGeneralIntentChange: () => {},
        numberOfBlogs: 1,
        onNumberOfBlogsChange: () => {},
        optionalPrompt: "",
        onOptionalPromptChange: () => {},
        workspaceBusy: false,
        hasGeneratedChecklist: false,
      }),
    );
    expect(creator).toContain("max-w-7xl");
    expect(creator).toContain("Add idea");

    const press = renderToStaticMarkup(
      createElement(BulkPromptComposePanel, {
        studioMode: "press-release",
        generalIntent: "Test",
        onGeneralIntentChange: () => {},
        numberOfBlogs: 1,
        onNumberOfBlogsChange: () => {},
        optionalPrompt: "",
        onOptionalPromptChange: () => {},
        workspaceBusy: false,
        hasGeneratedChecklist: false,
        pressRelease: {
          keyword: "PR topic",
          onKeywordChange: () => {},
          title: "",
          onTitleChange: () => {},
          isProcessing: false,
          canRun: true,
          onRun: () => {},
          onClear: () => {},
          resultMarkdown: null,
        },
      }),
    );
    expect(press).toContain("max-w-5xl");
    expect(press).toMatch(/min-h-\[(5|7\.5)rem\]/);
  });
});
