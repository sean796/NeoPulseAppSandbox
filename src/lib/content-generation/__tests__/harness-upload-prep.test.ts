import { describe, expect, it, vi, beforeEach } from "vitest";
import type { AgentConfig } from "@/types/agent-config";
import {
  applyProductFactCheckResearchAndHtmlAudit,
  buildFaqPageSchemaJsonFromDetailsHtml,
  extractFaqEntriesFromDetailsHtml,
  prepareHarnessContentForUpload,
} from "../harness-upload-prep";

vi.mock("@/lib/competitor-research/competitor-report-openrouter", () => ({
  callOpenRouterChatCompletion: vi.fn(),
}));

vi.mock("@/lib/content-generation/product-fact-checker", () => ({
  FACT_CHECKER_STEP_LABEL: "Facts, originality, and authority checker",
  NAP_AUDIT_STEP_LABEL: "NAP audit",
  runProductFactChecker: vi.fn(async ({ html }: { html: string }) => html),
}));

const fetchDfsGoogleSearchEvidenceForQueries = vi.hoisted(() =>
  vi.fn(async () => ({
    results: [],
    urls: [
      "https://www.hunterdouglas.com/blinds/wood-blinds",
      "https://energy.gov/energysaver/energy-efficient-window-treatments",
      "https://www.wcaa.org/",
    ],
    formattedBlock: "DATAFORSEO GOOGLE SEARCH EVIDENCE:\n...",
  })),
);

vi.mock("@/lib/content-generation/dfs-google-search-evidence", async () => {
  const actual = await vi.importActual<typeof import("../dfs-google-search-evidence")>(
    "../dfs-google-search-evidence",
  );
  return {
    ...actual,
    fetchDfsGoogleSearchEvidenceForQueries,
  };
});

vi.mock("@/lib/content-generation/ai-weave-section-internal-link", () => ({
  aiWeaveInternalLinkInSectionHtml: vi.fn(async (section: string) => section),
}));

vi.mock("@/lib/content-generation/harness-html-quality-control", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../harness-html-quality-control")>();
  return {
    ...actual,
    runHarnessHtmlQualityControl: vi.fn(async ({ html }: { html: string }) => html),
  };
});

vi.mock("@/lib/content-generation/ensure-links-per-section", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../ensure-links-per-section")>();
  return {
    ...actual,
    applyLinkTargetsPlanToHtml: vi.fn(async ({ htmlContent }: { htmlContent: string }) => htmlContent),
  };
});

import { callOpenRouterChatCompletion } from "@/lib/competitor-research/competitor-report-openrouter";
import { applyLinkTargetsPlanToHtml } from "../ensure-links-per-section";
import { runHarnessHtmlQualityControl } from "../harness-html-quality-control";

beforeEach(() => {
  vi.mocked(callOpenRouterChatCompletion).mockReset();
  vi.mocked(applyLinkTargetsPlanToHtml).mockReset();
  vi.mocked(applyLinkTargetsPlanToHtml).mockImplementation(async ({ htmlContent }) => htmlContent);
  vi.mocked(runHarnessHtmlQualityControl).mockReset();
  vi.mocked(runHarnessHtmlQualityControl).mockImplementation(async ({ html }) => html);
});

const BODY_AGENTS: AgentConfig[] = [
  {
    id: "section-1",
    step: 1,
    title: "Sliding Glass Door Blinds: Your Options",
    description: "Options section",
    features: [],
  },
  {
    id: "section-2",
    step: 2,
    title: "Exploring Styles for Sliding Doors",
    description: "Styles section",
    features: [],
  },
];

const OVERVIEW_AGENT: AgentConfig = {
  id: "ai-overview-summary",
  step: 0,
  title: "Overview",
  description: "Overview",
  features: [],
};

function countBodyH2(html: string): number {
  return (html.match(/<h2[^>]+id="(?!overview)[^"]+"/gi) ?? []).length;
}

describe("prepareHarnessContentForUpload", () => {
  it("aligns Overview scroll links to injected body H2 ids without OpenRouter", async () => {
    const markdown = `## Overview

Lead paragraph about blinds for sliding glass doors.

- **Options:** Review several [[SCROLL:#sliding-glass-door-blinds-your-options|blind options]] for your home.
- **Styles:** Explore [[SCROLL:#exploring-styles-for-sliding-doors|popular styles]] in this guide.

## Sliding Glass Door Blinds: Your Options

Body content about vertical blinds and panel tracks.

## Exploring Styles for Sliding Doors

More body content about roller shades.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [OVERVIEW_AGENT, ...BODY_AGENTS],
      keyword: "sliding glass door blinds",
      articleTitle: "Sliding Glass Door Blinds Guide",
    });

    expect(html).toContain('href="#sliding-glass-door-blinds-your-options"');
    expect(html).toContain('href="#exploring-styles-for-sliding-doors"');
    expect(html).not.toContain("[[SCROLL:");
    expect(html).not.toContain("].");
    expect(countBodyH2(html)).toBe(2);
  });

  it("does not duplicate body sections (server-style overview without flo-overview wrapper)", async () => {
    const markdown = `## Overview

Lead about smart blinds.

- **What Are Smart Blinds?:** Learn [[SCROLL:#what-are-smart-blinds|smart blind basics]] in this guide.
- **Benefits:** Review [[SCROLL:#benefits-of-smart-blinds-for-your-home|key home benefits]] in this section.

## What Are Smart Blinds?

Body one paragraph.

## Benefits of Smart Blinds for Your Home

Body two paragraph.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [
        OVERVIEW_AGENT,
        { id: "section-1", step: 1, title: "What Are Smart Blinds?", description: "", features: [] },
        {
          id: "section-2",
          step: 2,
          title: "Benefits of Smart Blinds for Your Home",
          description: "",
          features: [],
        },
      ],
    });

    expect(html).toContain('href="#what-are-smart-blinds"');
    expect(html).toContain('href="#benefits-of-smart-blinds-for-your-home"');
    expect(countBodyH2(html)).toBe(2);
    expect(html.match(/Body one paragraph/g)?.length).toBe(1);
    expect(html.match(/Body two paragraph/g)?.length).toBe(1);
  });

  it("ships when Overview bullets are missing", async () => {
    const markdown = `## Overview

Lead paragraph only.

## Sliding Glass Door Blinds: Your Options

Body section.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [OVERVIEW_AGENT, BODY_AGENTS[0]!],
    });
    expect(html).toContain("Lead paragraph only");
    expect(html).toContain("Body section");
  });

  it("ships when bullet copy lacks a hash link", async () => {
    const markdown = `## Overview

Lead paragraph only.

- **Options:** Plain text without a scroll link.

## Sliding Glass Door Blinds: Your Options

Body section.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [OVERVIEW_AGENT, BODY_AGENTS[0]!],
      keyword: "sliding glass door blinds",
      articleTitle: "Sliding Glass Door Blinds",
    });
    expect(html).toContain("Plain text without a scroll link");
    expect(html).toContain("Body section");
  });

  it("keeps Answer before Overview when fixing scroll links", async () => {
    const markdown = `## Answer

Solar panel efficiency is how well a panel converts sunlight into electricity under standard test conditions.

## Overview

Lead paragraph about solar efficiency.

- **Choosing Panels:** Compare [[SCROLL:#choosing-the-right-solar-panels-for-your-home|panel options]] for your roof.
- **Real-World Example:** See a [[SCROLL:#choosing-the-right-solar-panels-for-your-home|worked comparison]] in this guide.

## Choosing the Right Solar Panels for Your Home

Body with decision table.

## Ridgeline Solar: Your Partner

Contact section.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [
        OVERVIEW_AGENT,
        {
          id: "section-1",
          step: 1,
          title: "Choosing the Right Solar Panels for Your Home",
          description: "",
          features: ["[ILLUSTRATIVE]: scenario", "[BLOCKQUOTE]: quote"],
        },
        {
          id: "section-2",
          step: 2,
          title: "Ridgeline Solar: Your Partner",
          description: "",
          features: [],
        },
      ],
    });

    const answerPos = html.toLowerCase().indexOf('id="answer"');
    const overviewPos = html.toLowerCase().indexOf('id="overview"');
    expect(answerPos).toBeGreaterThanOrEqual(0);
    expect(overviewPos).toBeGreaterThan(answerPos);
    expect(html).toContain('href="#choosing-the-right-solar-panels-for-your-home"');
  });

  it("resolves [[LINK:query|anchor]] placeholders when wordPressPosts are provided", async () => {
    const markdown = `## What We Offer

| Service/Product Name | Description |
| --- | --- |
| [[LINK:motorized blinds|Motorized Blinds]] | Automated blinds for your home. |
`;

    vi.mocked(callOpenRouterChatCompletion).mockResolvedValueOnce({
      raw: {},
      content: JSON.stringify({ matches: [{ id: "1", numbers: [1] }] }),
    });

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [
        OVERVIEW_AGENT,
        { id: "section-1", step: 1, title: "What We Offer", description: "", features: [] },
      ],
      siteId: "site-1",
      siteUrl: "https://example.com",
      apiKey: "test-key",
      skipHtmlQualityControl: true,
      wordPressPosts: [
        {
          id: 42,
          slug: "motorized-blinds",
          title: "Motorized Blinds",
          excerpt: "Smart blinds",
          link: "https://example.com/motorized-blinds/",
          date_gmt: "2026-01-01",
          collection: "pages",
        },
      ],
    });

    expect(html).toContain('href="https://example.com/motorized-blinds/"');
    expect(html).toContain("Motorized Blinds");
    expect(html).not.toContain("[[LINK:");
  });

  it("keeps Answer before Overview on onePassOptimize when order is reversed", async () => {
    const markdown = `## Answer

Smart blinds automation costs more upfront but saves energy over time.

## Overview

Lead paragraph about blinds.

- **Cost:** See [[SCROLL:#cost-comparison|cost comparison]] below.

## Cost Comparison

Body section with details.
`;

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [
        OVERVIEW_AGENT,
        { id: "section-1", step: 1, title: "Cost Comparison", description: "", features: [] },
      ],
      onePassOptimize: true,
      skipHtmlQualityControl: true,
    });

    const answerPos = html.toLowerCase().indexOf('id="answer"');
    const overviewPos = html.toLowerCase().indexOf('id="overview"');
    expect(answerPos).toBeGreaterThanOrEqual(0);
    expect(overviewPos).toBeGreaterThan(answerPos);
  });

  it("resolves brand [[LINK]] queries to page hrefs on one pass", async () => {
    const markdown = `## Hunter Douglas Product Lines

Compare [[LINK:Hunter Douglas|Hunter Douglas shades]] with other options.

## Energy Efficiency Features

Review [[LINK:Energy Efficiency|energy efficiency]] before you buy.
`;

    vi.mocked(callOpenRouterChatCompletion).mockResolvedValueOnce({
      raw: {},
      content: JSON.stringify({
        matches: [
          { id: "1", numbers: [1] },
          { id: "2", numbers: [2] },
        ],
      }),
    });

    const html = await prepareHarnessContentForUpload({
      markdownContent: markdown,
      blueprintAgents: [
        OVERVIEW_AGENT,
        { id: "section-1", step: 1, title: "Hunter Douglas Product Lines", description: "", features: [] },
        { id: "section-2", step: 2, title: "Energy Efficiency Features", description: "", features: [] },
      ],
      siteId: "site-1",
      siteUrl: "https://blindmagic.com",
      apiKey: "test-key",
      onePassOptimize: true,
      skipHtmlQualityControl: true,
      wordPressPosts: [
        {
          id: 21,
          slug: "hunter-douglas",
          title: "Hunter Douglas",
          excerpt: "",
          link: "https://blindmagic.com/hunter-douglas/",
          date_gmt: "2026-09-01",
          collection: "pages",
          postType: "page",
        },
        {
          id: 22,
          slug: "energy-efficiency",
          title: "Energy Efficiency",
          excerpt: "",
          link: "https://blindmagic.com/technology/energy-efficiency/",
          date_gmt: "2026-09-01",
          collection: "pages",
          postType: "page",
        },
        {
          id: 12,
          slug: "powerview-guide",
          title: "PowerView Guide",
          excerpt: "",
          link: "https://blindmagic.com/blog/powerview-guide/",
          date_gmt: "2026-01-01",
          collection: "posts",
          postType: "post",
        },
      ],
    });

    expect(html).toContain('href="https://blindmagic.com/hunter-douglas/"');
    expect(html).toContain('href="https://blindmagic.com/technology/energy-efficiency/"');
    expect(html).not.toContain("[[LINK:");
    expect(html).not.toContain("/blog/powerview-guide/");
  });

  it("keeps only the first id=answer paragraph", async () => {
    const htmlIn = [
      `<p id="answer">Edmonton homes swing between bright afternoons and cold evenings.</p>`,
      `<h2 id="overview">Overview</h2>`,
      `<p>Lead.</p>`,
      `<ul><li><strong>Options</strong>: Review <a href="#cost-guide">cost guide</a> details.</li></ul>`,
      `<h2 id="cost-guide">Cost Guide</h2>`,
      `<p id="answer">Edmonton homes swing between bright afternoons and cold evenings.</p>`,
      `<p>Body copy about pricing.</p>`,
      `<table><thead><tr><th>Service Factor</th><th>Detail</th></tr></thead><tbody><tr><td>Install</td><td>Same day</td></tr></tbody></table>`,
    ].join("\n");

    const html = await prepareHarnessContentForUpload({
      markdownContent: htmlIn,
      blueprintAgents: [
        OVERVIEW_AGENT,
        { id: "section-1", step: 1, title: "Cost Guide", description: "", features: [] },
      ],
    });

    expect((html.match(/id="answer"/g) ?? []).length).toBe(1);
    expect(html).toContain('<th scope="col">Service Factor</th>');
    expect(html).toContain('<th scope="col">Detail</th>');
  });
});

describe("applyProductFactCheckResearchAndHtmlAudit Research References", () => {
  it("fills mandatory Research References from DataForSEO when the article has no source links", async () => {
    fetchDfsGoogleSearchEvidenceForQueries.mockClear();
    const html = [
      "<p>Intro about wood blinds repair.</p>",
      '<h2 id="research">Research</h2>',
      "<p>Hardware and material requirements for wood blinds repair were evaluated against Hunter Douglas Parkland wood blinds operating mechanisms.</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Should I repair?</summary><p>Often yes.</p></details></div>',
    ].join("\n");

    const out = await applyProductFactCheckResearchAndHtmlAudit({
      html,
      site: {
        id: "intheshade",
        name: "In the Shade",
        siteUrl: "https://intheshadeflorida.com",
      } as never,
      keyword: "wood blinds repair",
      articleTitle: "How to Repair Wood Blinds",
      skipHtmlQualityControl: true,
    });

    expect(fetchDfsGoogleSearchEvidenceForQueries).toHaveBeenCalled();
    expect(out).toContain('<h2 id="research">Research</h2>');
    expect(out).toContain("Hardware and material requirements for wood blinds repair");
    expect(out).toContain("<strong>References</strong>");
    expect(out).toContain('href="https://www.hunterdouglas.com/blinds/wood-blinds"');
    expect(out).toContain(
      'href="https://energy.gov/energysaver/energy-efficient-window-treatments"',
    );
    const researchParagraphAt = out.indexOf("Hardware and material requirements");
    const referencesAt = out.indexOf("<strong>References</strong>");
    const attributionAt = out.indexOf("In the Shade Product &amp; Installation Specialists");
    expect(referencesAt).toBeGreaterThan(researchParagraphAt);
    expect(attributionAt).toBeGreaterThan(referencesAt);
  });

  it("rebuilds References after QC so own-site URLs cannot remain", async () => {
    vi.mocked(runHarnessHtmlQualityControl).mockImplementation(async ({ html }) => {
      return html.replace(
        "</ul>",
        '<li><a href="https://intheshadeflorida.com/blinds-repairs/">In the Shade repair page</a></li>\n</ul>',
      );
    });
    const html = [
      "<p>Intro about wood blinds repair.</p>",
      '<p>See <a href="https://www.hunterdouglas.com/blinds/wood-blinds" data-fact-source="1">Hunter Douglas wood blinds</a>.</p>',
      '<h2 id="research">Research</h2>',
      "<p>Hardware and material requirements for wood blinds repair were evaluated against Hunter Douglas Parkland wood blinds operating mechanisms.</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Should I repair?</summary><p>Often yes.</p></details></div>',
    ].join("\n");

    const out = await applyProductFactCheckResearchAndHtmlAudit({
      html,
      site: {
        id: "intheshade",
        name: "In the Shade",
        siteUrl: "https://intheshadeflorida.com",
      } as never,
      keyword: "wood blinds repair",
      articleTitle: "How to Repair Wood Blinds",
    });

    expect(runHarnessHtmlQualityControl).toHaveBeenCalled();
    expect(out).toContain('href="https://www.hunterdouglas.com/blinds/wood-blinds"');
    expect(out).not.toContain("https://intheshadeflorida.com/blinds-repairs/");
  });
});

describe("applyProductFactCheckResearchAndHtmlAudit post-QC floor", () => {
  it("runs a post-QC applyLinkTargetsPlanToHtml pass when inventory exists", async () => {
    const html = [
      "<h2>Body Topic</h2>",
      "<p>Compare banded shades and sheer shades for living rooms.</p>",
    ].join("\n");
    const posts = [
      {
        id: 1,
        slug: "banded-shades",
        title: "Banded Shades",
        excerpt: "",
        link: "https://shutterspot.com/banded-shades/",
        date_gmt: "2026-01-01",
        collection: "pages",
      },
      {
        id: 2,
        slug: "sheer-shades",
        title: "Sheer Shades",
        excerpt: "",
        link: "https://shutterspot.com/sheer-shades/",
        date_gmt: "2026-01-01",
        collection: "pages",
      },
    ];

    vi.mocked(applyLinkTargetsPlanToHtml).mockResolvedValueOnce(
      `${html}<p><a href="https://shutterspot.com/banded-shades/">banded shades</a> and <a href="https://shutterspot.com/sheer-shades/">sheer shades</a>.</p>`,
    );

    const out = await applyProductFactCheckResearchAndHtmlAudit({
      html,
      siteUrl: "https://shutterspot.com",
      wordPressPosts: posts,
      postsForInternalLinks: posts,
      skipProductFactCheck: true,
      apiKey: "test-key",
    });

    expect(runHarnessHtmlQualityControl).toHaveBeenCalled();
    expect(applyLinkTargetsPlanToHtml).toHaveBeenCalledWith(
      expect.objectContaining({
        siteUrl: "https://shutterspot.com",
        apiKey: "test-key",
        wordPressPosts: posts,
      }),
    );
    expect(out).toContain("banded-shades");
    expect(out).toContain("sheer-shades");
  });
});

describe("buildFaqPageSchemaJsonFromDetailsHtml", () => {
  it("builds FAQPage JSON 1:1 from finalized details accordions", () => {
    const html = [
      '<div class="flo-faq">',
      '<h2 id="faq">FAQ</h2>',
      "<details open><summary>Do cellular shades fit french doors?</summary>",
      "<p>Yes, low-profile mounts clear handles.</p></details>",
      "<details open><summary>How long does install take?</summary>",
      "<p>Most rooms finish the same day.</p></details>",
      "</div>",
    ].join("\n");
    const entries = extractFaqEntriesFromDetailsHtml(html);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.question).toBe("Do cellular shades fit french doors?");
    const json = buildFaqPageSchemaJsonFromDetailsHtml(html);
    expect(json).toContain('"@type":"FAQPage"');
    const parsed = JSON.parse(json) as {
      "@type": string;
      mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
    };
    expect(parsed["@type"]).toBe("FAQPage");
    expect(parsed.mainEntity).toHaveLength(2);
    expect(parsed.mainEntity[0]?.name).toBe("Do cellular shades fit french doors?");
    expect(parsed.mainEntity[0]?.acceptedAnswer.text).toBe(
      "Yes, low-profile mounts clear handles.",
    );
  });

  it("returns empty string when there are no usable FAQ details", () => {
    expect(buildFaqPageSchemaJsonFromDetailsHtml("<p>No FAQ here.</p>")).toBe("");
    expect(extractFaqEntriesFromDetailsHtml("")).toEqual([]);
  });
});
