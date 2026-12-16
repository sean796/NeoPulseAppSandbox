import { resolveModelForAgentCategory, type AgentOpenRouterCategory } from "@/lib/openrouter-agent-category-api";
import type { PulseAgentDomain, PulseAgentMetadata } from "@/lib/agent-pipeline";

export type PulseRegisteredAgentEntry = PulseAgentMetadata & {
  sourceModule: string;
};

/**
 * Canonical catalog of every OpenRouter LLM agent across Neo Pulse.
 * Every agent resolves its model dynamically via `resolveModelForAgentCategory(entry.category, siteId)`.
 */
export const PULSE_AGENT_REGISTRY: readonly PulseRegisteredAgentEntry[] = [
  // 1. AISEO (Content Optimizer)
  {
    id: "aiseo.meta.all-meta-batch",
    label: "AISEO All Meta Batch Agent",
    category: "meta",
    domain: "aiseo",
    reason: "Generates coordinated SEO Title (50-60 chars) and Meta Description (130-150 chars) grounded in the row research brief.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-ai-all-meta-batch-agent.ts",
  },
  {
    id: "aiseo.meta.title",
    label: "AISEO Title Optimizer",
    category: "meta",
    domain: "aiseo",
    reason: "Rewrites a single page or post title in Title Case with natural focus-keyword weaving and zero colons or brand prefixes.",
    useMasterInstructions: true,
    sourceModule: "src/hooks/overview/use-overview-ai-optimize.ts",
  },
  {
    id: "aiseo.meta.description",
    label: "AISEO Meta Description Optimizer",
    category: "meta",
    domain: "aiseo",
    reason: "Writes a 130-150 character SERP meta description in proper English, with the topic woven naturally and no raw keyword paste.",
    useMasterInstructions: true,
    sourceModule: "src/hooks/overview/use-overview-ai-optimize.ts",
  },
  {
    id: "aiseo.meta.faq",
    label: "AISEO FAQ & Schema Writer",
    category: "meta",
    domain: "aiseo",
    reason: "Generates conversational buyer Q&A pairs for ACF FAQ schema and appends the open-accordion FAQ section.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-faq-harness-run.ts",
  },
  {
    id: "aiseo.research.keywords-content",
    label: "AISEO Content Focus Keyword Deriver",
    category: "meta",
    domain: "aiseo",
    reason: "Derives a 2-5 word short-tail primary focus keyword (`keyword_focus`) from URL path hint, title, meta, and research brief.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-keyword-batch-agent.ts",
  },
  {
    id: "aiseo.research.keywords-entity",
    label: "AISEO Entity SAP Keyword Deriver",
    category: "meta",
    domain: "aiseo",
    reason: "Derives a localized service-area focus keyword (`[Service] [Neighborhood/City] [ST]`) from URL, title, and NAP context.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-keyword-batch-agent.ts",
  },
  {
    id: "aiseo.research.topic-fanout-planner",
    label: "Topic Fan-Out Query Planner",
    category: "research",
    domain: "aiseo",
    reason: "Plans localized buyer research questions and named government/utility programs for SERP and QFO web audits.",
    sourceModule: "src/lib/content-optimization/topic-research-fanout-orchestration.ts",
  },
  {
    id: "aiseo.research.factual-verification",
    label: "Factual Verification Planner & Extractor",
    category: "research",
    domain: "aiseo",
    reason: "Extracts checkable claims from page copy and verifies dollar amounts, rates, and program status against official government domains.",
    sourceModule: "src/lib/content-optimization/topic-research-fanout-verification.ts",
  },
  {
    id: "aiseo.research.first-party-claims",
    label: "First-Party Authority Claims Extractor",
    category: "research",
    domain: "aiseo",
    reason: "Extracts verifiable first-party business facts from ChatGPT authority responses, SWOT notes, and GBP Master Rules.",
    sourceModule: "src/lib/content-optimization/topic-research-fanout-orchestration.ts",
  },
  {
    id: "aiseo.research.illustrative-persona",
    label: "Illustrative Scenario Persona Extractor",
    category: "research",
    domain: "aiseo",
    reason: "Extracts a named buyer persona, decision hook, blockquote narrative, and site-first recommendation for `[ILLUSTRATIVE]` sections.",
    sourceModule: "src/lib/content-optimization/topic-research-fanout-illustrative.ts",
  },
  {
    id: "aiseo.research.authority-links",
    label: "LLM Audit Authority Link Classifier",
    category: "research",
    domain: "aiseo",
    reason: "Classifies non-competing government, municipal, education, and news URLs from the LLM audit for external citation weaving.",
    sourceModule: "src/lib/llm-audit/llm-audit-authority-links.ts",
  },
  {
    id: "aiseo.content.headers",
    label: "AISEO Blog Headers Planner",
    category: "blog",
    domain: "aiseo",
    reason: "Audits existing H2 headings against GSC queries and SERP brief to replace generic or weak H2s in place.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-blog-headers-plan-stream.ts",
  },
  {
    id: "aiseo.content.links",
    label: "AISEO Internal Links Intent Agent",
    category: "blog",
    domain: "aiseo",
    reason: "Selects contextual internal link destinations and natural 2-5 word anchors from verified site inventory.",
    useMasterInstructions: true,
    sourceModule: "src/lib/overview/overview-blog-links-link-intent.ts",
  },
  {
    id: "aiseo.content.answer",
    label: "AISEO Direct Answer Section Writer",
    category: "blog",
    domain: "aiseo",
    reason: "Writes or replaces the leading answer paragraph for AI Overviews and featured snippets. No Answer heading.",
    useWordBlacklist: true,
    sourceModule: "src/lib/overview/overview-blog-overview-prepend.ts",
  },
  {
    id: "aiseo.content.overview",
    label: "AISEO Overview & Scroll Citations Writer",
    category: "blog",
    domain: "aiseo",
    reason: "Writes the `<h2>Overview</h2>` summary and bold-label key-point bullets with `#anchor` jump links to body H2s.",
    useWordBlacklist: true,
    sourceModule: "src/lib/overview/overview-blog-overview-prepend.ts",
  },
  {
    id: "aiseo.content.scenario-placement",
    label: "AISEO Scenario Placement Analyzer",
    category: "research",
    domain: "aiseo",
    reason: "Selects which existing body H2 the `[ILLUSTRATIVE]` scenario should follow and generates its topical `Scenario:` H2 title.",
    sourceModule: "src/lib/overview/overview-blog-scenario-placement-agent.ts",
  },
  {
    id: "aiseo.content.scenario-writer",
    label: "AISEO Scenario Section Writer",
    category: "blog",
    domain: "aiseo",
    reason: "Writes the HTML `Scenario:` H2 section with general decision hook, persona blockquote, and `Recommendation:` H3.",
    useWordBlacklist: true,
    sourceModule: "src/lib/overview/overview-blog-scenario-section.ts",
  },
  {
    id: "aiseo.content.extra-text",
    label: "AISEO Page Extra Text Writer",
    category: "research",
    domain: "aiseo",
    reason: "Generates staged `<h2>` + `<h3>` supplementary HTML with internal links for the `seo_extra_text` ACF field.",
    useWordBlacklist: true,
    sourceModule: "src/lib/content-generation/page-extra-content-generator.ts",
  },

  // 2. Blog Generator & Bulk Pipeline
  {
    id: "blog.checklist.generator",
    label: "Blog Template Checklist Generator",
    category: "research",
    domain: "blog-generator",
    reason: "Builds a numbered, intent-ordered section checklist from SERP PAA, Semrush clusters, and research brief.",
    useWordBlacklist: true,
    sourceModule: "src/lib/blog-template-checklist-generate.ts",
  },
  {
    id: "blog.blueprint.generator",
    label: "Blog Multi-Agent Blueprint Generator",
    category: "research",
    domain: "blog-generator",
    reason: "Transforms a section checklist into a structured JSON blueprint of section writer agents with H2/H3 counts and link assignments.",
    useWordBlacklist: true,
    sourceModule: "src/lib/blog-template-blueprint-generate.ts",
  },
  {
    id: "blog.harness.section-writer",
    label: "Blog Harness Section Writer (Worker)",
    category: "blog",
    domain: "blog-generator",
    reason: "Streams HTML or Markdown for each blueprint section in parallel Web Workers with strict word-blacklist and link-marker rules.",
    useMasterInstructions: true,
    useWordBlacklist: true,
    sourceModule: "src/lib/bulk/bulk-markdown-content-harness.ts",
  },
  {
    id: "blog.harness.html-qc",
    label: "Harness HTML Quality Control Agent",
    category: "blog",
    domain: "blog-generator",
    reason: "Repairs leaked markdown or malformed tags in stitched harness HTML before WordPress upload.",
    sourceModule: "src/lib/content-generation/harness-html-quality-control.ts",
  },
  {
    id: "blog.ideas.prompt-bulk",
    label: "Prompt Bulk Ideas & Keyword Focus Agent",
    category: "research",
    domain: "blog-generator",
    reason: "Generates and refines non-cannibalizing blog ideas, titles, and focus keywords from a seed prompt and site inventory.",
    sourceModule: "src/lib/bulk/prompt-bulk-ideas-refine-agent.ts",
  },
  {
    id: "blog.slug.seo-generator",
    label: "SEO URL Slug Generator",
    category: "meta",
    domain: "blog-generator",
    reason: "Generates short, keyword-focused URL slugs for new WordPress posts and SAP pages.",
    sourceModule: "src/lib/seo-slug-generator.ts",
  },

  // 3. Entity / SAP Generator
  {
    id: "entity.sap.strategy-from-grid",
    label: "Local SEO SAP Strategy & Row Generator",
    category: "research",
    domain: "entity-sap",
    reason: "Builds service-area page (SAP) rows, geographic entities, and localized titles from Local Dominator grid data and Wikipedia pools.",
    useMasterInstructions: true,
    sourceModule: "src/lib/local-seo-strategy-from-grid.ts",
  },
  {
    id: "entity.sap.title-agent",
    label: "Entity SAP Title Agent",
    category: "meta",
    domain: "entity-sap",
    reason: "Generates localized SAP titles weaving service keyword and neighborhood/city entity.",
    useMasterInstructions: true,
    sourceModule: "src/lib/local-analysis/entity-sap-title-agent.ts",
  },
  {
    id: "entity.sap.meta-agent",
    label: "Entity SAP Meta Description Agent",
    category: "meta",
    domain: "entity-sap",
    reason: "Generates localized 130-150 character meta descriptions for service-area pages.",
    useMasterInstructions: true,
    sourceModule: "src/lib/local-analysis/entity-sap-meta-agent.ts",
  },

  // 4. Image Pipeline
  {
    id: "image.checklist.planner",
    label: "Image Requirements Checklist Planner",
    category: "research",
    domain: "aiseo",
    reason: "Analyzes article or section copy to produce visual scene requirements and physical plausibility constraints.",
    sourceModule: "src/lib/image-generator/run-image-checklist.ts",
  },
  {
    id: "image.reference.vision-picker",
    label: "Google Images Reference Vision Picker",
    category: "research",
    domain: "aiseo",
    reason: "Scores DataForSEO Google Images candidates via multimodal vision to ground AI image generation in real place/product photos.",
    sourceModule: "src/lib/image-reference-research.ts",
  },
  {
    id: "image.generator.openrouter",
    label: "OpenRouter Multimodal Image Generator",
    category: "image",
    domain: "aiseo",
    reason: "Generates 16:9 or 1:1 featured, in-content, and local place images using the configured Image agent model.",
    sourceModule: "src/lib/image-api.ts",
  },
  {
    id: "image.filename.seo-slug",
    label: "SEO Image Filename Slug Generator",
    category: "meta",
    domain: "aiseo",
    reason: "Generates a clean 3-8 word hyphenated SEO filename slug for uploaded WordPress media.",
    sourceModule: "src/lib/image-filename-generator.ts",
  },

  // 5. Sitemap Optimizer
  {
    id: "sitemap.optimizer.cluster",
    label: "Sitemap Semantic Cluster & Merge Agent",
    category: "research",
    domain: "sitemap-optimizer",
    reason: "Clusters site URLs by topic/entity, detects keyword cannibalization, and proposes 301 consolidation/merge plans.",
    sourceModule: "src/lib/sitemap-optimizer/sitemap-optimizer-cluster-agent.ts",
  },

  // 6. Competitor Research
  {
    id: "competitor.research.cluster",
    label: "Competitor Keyword Semantic Cluster Agent",
    category: "research",
    domain: "competitor-research",
    reason: "Clusters seed and competitor keywords into non-overlapping buyer intent groups.",
    sourceModule: "src/lib/competitor-research/competitor-keyword-cluster-openrouter.ts",
  },
  {
    id: "competitor.research.report",
    label: "Competitor Strategy Report Writer",
    category: "research",
    domain: "competitor-research",
    reason: "Synthesizes competitor keyword gaps, traffic tiers, and backlink profiles into an executive SEO strategy report.",
    sourceModule: "src/lib/competitor-research/competitor-report-agent.ts",
  },

  // 7. Reporting (GSC & Organic)
  {
    id: "reporting.gsc.section-writer",
    label: "GSC Performance Report Agent",
    category: "report",
    domain: "reporting",
    reason: "Plans and writes month-over-month Google Search Console executive report sections and query cluster insights.",
    sourceModule: "src/lib/gsc-reporting/gsc-reporting-agent-harness.ts",
  },
  {
    id: "reporting.chat.call-summary",
    label: "Workplace Call Transcript Summarizer",
    category: "report",
    domain: "reporting",
    reason: "Summarizes speaker-labeled call transcripts into concise notes and owner-assigned action items.",
    sourceModule: "src/lib/chat-call-summary.ts",
  },

  // 8. Ads Reporting
  {
    id: "ads.ppc.reporting",
    label: "Google Ads & PPC Reporting Agent",
    category: "ads",
    domain: "ppc-ads",
    reason: "Analyzes Google Ads campaign, ad group, and conversion metrics to write PPC performance reports.",
    sourceModule: "src/lib/ads-reporting/ads-reporting-agent-harness.ts",
  },

  // 9. Video Generator
  {
    id: "video.storyboard.director",
    label: "Video Brainstorm, Director & Cinematographer Agents",
    category: "research",
    domain: "video",
    reason: "Plans multi-scene video storyboards, camera directions, and narration scripts before HeyGen video rendering.",
    sourceModule: "src/lib/video-generator/video-director-agent.ts",
  },
  {
    id: "video.render.heygen",
    label: "HeyGen Storyboard-to-Video Agent",
    category: "video",
    domain: "video",
    reason: "Renders storyboard scenes and voice narration into video clips using the configured Video agent model.",
    sourceModule: "src/components/video-generator/useVideoGenerator.ts",
  },

  // 10. Wikipedia & Knowledge Graph
  {
    id: "wikipedia.entity.resolver",
    label: "Wikipedia Place & Entity Validation Agent",
    category: "research",
    domain: "wikipedia",
    reason: "Validates MediaWiki pages and extracts structured geographic/community facts for local SEO grounding.",
    sourceModule: "src/lib/wikipedia/validate-wikipedia-place-page-openrouter.ts",
  },

  // 12. Automation & delivery agents
  {
    id: "reporting.automation.email-intro",
    label: "Automation Email Intro & Meeting Notes Agent",
    category: "report",
    domain: "reporting",
    reason: "Generates executive email intro copy, metric highlights, talking points, and client Q&A from completed automation deliverables.",
    sourceModule: "src/lib/automation-email-intro.ts",
  },
  {
    id: "reporting.overview.portfolio-brief",
    label: "Reporting Portfolio Overview Brief",
    category: "decision",
    domain: "reporting",
    reason:
      "Synthesizes portfolio-wide highlights, anomalies, warnings, immediate actions, recommendations, and 1-sentence site callouts from weekly summary metrics.",
    sourceModule: "src/lib/reporting/reporting-overview-brief.ts",
  },
  {
    id: "reporting.overview.recent-trend",
    label: "Reporting Recent Trend Decision Engine",
    category: "decision",
    domain: "reporting",
    reason:
      "Writes a news-bulletin ticker for each client under a locked multi-horizon Trending up, Trending down, or Holding verdict (direction is scored in code from d7, d14, 4-week slope, d28, and month family votes).",
    sourceModule: "src/lib/reporting/reporting-recent-trend.ts",
  },
  {
    id: "reporting.overview.site-highlights",
    label: "Reporting Site Highlights Refresh",
    category: "decision",
    domain: "reporting",
    reason:
      "Regenerates one client's meeting-note highlights and next-month focus so the Highlights panel can show a new set.",
    sourceModule: "src/lib/reporting/reporting-site-highlights.ts",
  },
  {
    id: "reporting.overview.fix-plan",
    label: "Reporting Priority Fix Plan",
    category: "decision",
    domain: "reporting",
    reason:
      "Expands a single portfolio Priority Fix into a detailed, executable Cursor-style plan with ordered todos and verification steps.",
    sourceModule: "src/lib/reporting/reporting-fix-plan.ts",
  },
  {
    id: "reporting.tasks.weekly-summary-email",
    label: "Weekly Task Summary Email Writer",
    category: "blog",
    domain: "reporting",
    reason:
      "Turns completed and in-progress Manager Tasks plus Task Manager runs into a grounded Neo Digital Weekly JSON draft.",
    sourceModule: "src/lib/task-summary-email/task-summary-email-agent.ts",
  },
  {
    id: "tasks.studio.combined-title",
    label: "Task Studio Combined Card Title Writer",
    category: "meta",
    domain: "reporting",
    reason:
      "Synthesizes a concise parent card title from multiple subtasks combined in Task Studio.",
    sourceModule: "src/lib/tasks-title-agent.ts",
  },
  {
    id: "tasks.meeting-import.extract",
    label: "Email & Meeting Task Extractor",
    category: "report",
    domain: "tasks",
    reason:
      "Extracts concrete actionable Manager Tasks that Sean needs to do from Gmail inbox emails and Gemini meeting transcripts.",
    sourceModule: "src/lib/task-meeting-import/meeting-import-agent.ts",
  },
  {
    id: "workflow.agentmail.intake-classifier",
    label: "AgentMail Inbound Blog Request Classifier",
    category: "research",
    domain: "blog-generator",
    reason: "Classifies inbound AgentMail messages and attachments into blog creation requests, draft sources, and context briefs.",
    sourceModule: "src/lib/agentmail/agentmail-email-intake.ts",
  },
  {
    id: "workflow.drive.folder-disambiguator",
    label: "Google Drive Folder Disambiguation Agent",
    category: "research",
    domain: "reporting",
    reason: "Selects the matching client and purpose Google Drive destination folder from multiple candidate folders.",
    sourceModule: "src/lib/google-drive/disambiguate-drive-folder.ts",
  },
  {
    id: "reporting.changelog.app-update-log",
    label: "App Changelog Writer",
    category: "research",
    domain: "reporting",
    reason:
      "Turns git commits since the last archived entry into one plain-language changelog entry for the Neo Pulse web app, grouped into themes with highlights.",
    sourceModule: "src/lib/changelog/changelog-agent.ts",
  },
  {
    id: "reporting.semrush.safe-fix",
    label: "Semrush Safe Fix Agent",
    category: "meta",
    domain: "reporting",
    reason:
      "Applies no-approval Semrush Site Audit fixes (missing title/meta/alt, broken internal links and images) via Neo MCP, then rescans for HTTP 200.",
    sourceModule: "src/lib/semrush-safe-fix/semrush-safe-fix-agent.ts",
  },
  {
    id: "content.posts.gap-check",
    label: "Posts Content Gap Check",
    category: "blog",
    domain: "blog-generator",
    reason:
      "Counts next-month published and scheduled blog posts for one site, and when short of the site blog quota starts Blog Ideas (GSC) until WordPress upload finishes.",
    sourceModule: "skills/posts-content-gap-check/SKILL.md",
  },
  {
    id: "content.entities.gap-check",
    label: "Entities Content Gap Check",
    category: "research",
    domain: "entity-sap",
    reason:
      "Counts next-month published and scheduled service-area pages for one site, and when short of the site SAP quota runs the locations grid, builds the entity CSV, and creates the missing pages.",
    sourceModule: "skills/entities-content-gap-check/SKILL.md",
  },
  {
    id: "content.internal-links.money-pages",
    label: "Money Page Internal Links",
    category: "blog",
    domain: "aiseo",
    reason:
      "Loads GSC-ranked page-sitemap money pages, plans top-down AISEO links from those money pages to supporting blogs and related money pages, applies via Neo MCP, and emails sean@neodigital.ca a follow-up report.",
    sourceModule: "skills/money-page-internal-links/SKILL.md",
  },
  {
    id: "content.editorial.audit",
    label: "Editorial Content Audit",
    category: "research",
    domain: "reporting",
    reason:
      "Reads every blog post and service-area page on one Integrations property, writes the errors into one Google Sheet, and emails sean@neodigital.ca.",
    sourceModule: "skills/editorial-content-audit/SKILL.md",
  },
  {
    id: "content.product.fact-check",
    label: "Fact Checker",
    category: "research",
    domain: "reporting",
    reason:
      "Reads every blog post and service-area page on one Integrations property, grounds product and service claims with an OpenRouter web model, writes claim rows into one Google Sheet named fact-checker, and emails sean@neodigital.ca.",
    sourceModule: "skills/fact-checker/SKILL.md",
  },
  {
    id: "content.html.proof",
    label: "HTML Proof",
    category: "research",
    domain: "reporting",
    reason:
      "Proofs published posts, pages, and public CPTs on one Integrations property: fixes broken HTML, rewrites only later duplicate H2 sections, patches Overview anchors when a later heading changes, writes a Google Sheet named html-proof, and emails sean@neodigital.ca.",
    sourceModule: "skills/html-proof/SKILL.md",
  },
  {
    id: "content.editorial.originality",
    label: "Originality and Authority",
    category: "blog",
    domain: "aiseo",
    reason:
      "Reads every blog post and service-area page on one Integrations property, grades originality and authority, writes one scorecard row plus a revised article into a Google Sheet named originality-authority, and emails sean@neodigital.ca. Does not edit the site.",
    sourceModule: "skills/originality-authority/SKILL.md",
  },
  {
    id: "content.aiseo.audit",
    label: "AISEO Blog Audit",
    category: "blog",
    domain: "aiseo",
    reason:
      "Grades blog posts against the A1-G2 AISEO checklist via Neo MCP, surgically fixes remaining fails, publishes a Pre/Post Google Doc snapshot, and emails sean@neodigital.ca. Runs after Auto SEO batches and from Property Skills.",
    sourceModule: "skills/aiseo-blog-audit/SKILL.md",
  },
  {
    id: "content.blog.cannibalization-audit",
    label: "Cannibalization Audit",
    category: "research",
    domain: "aiseo",
    reason:
      "Asks that site's Neo MCP which published /blog/ posts should redirect and which one URL each group keeps, writes one Pulse Redirect sheet (id, source, matching, destination, type, category, status, ignore), and emails sean@neodigital.ca. Suggests only; does not apply 301s until accepted.",
    sourceModule: "skills/cannibalization-audit/SKILL.md",
  },
  {
    id: "content.press-release.draft",
    label: "Press Release",
    category: "blog",
    domain: "blog-generator",
    reason:
      "Opens focused Press Release compose for the active property (topic to markdown via the existing harness). Assigned on client profiles; Run does not start a background job.",
    sourceModule: "skills/press-release/SKILL.md",
  },
  {
    id: "content.research.brief",
    label: "Research",
    category: "research",
    domain: "aiseo",
    reason:
      "Profile skill for citation and backlink research. Tools SEO no longer lists a Research page. Run opens Creator Studio.",
    sourceModule: "skills/research/SKILL.md",
  },
  {
    id: "seo.google.updates",
    label: "Google SEO Updates",
    category: "research",
    domain: "system",
    reason:
      "Searches official Google Search Central sources every Monday and on Generate, appends one dated archive entry of major SEO changes that affect post writing, and rewrites the standing livePrompt injected beside the word blacklist on content actions. Profile agnostic.",
    sourceModule: "skills/google-seo-updates/SKILL.md",
  },
  {
    id: "vertical.window-treatments.guide",
    label: "Window Treatments Vertical",
    category: "blog",
    domain: "aiseo",
    reason:
      "Standing Hunter Douglas dealer rules for blinds clients. Injected on every content run for Window treatments clients plus Tailored Interiors and Interiors by Laura. Skills Library only; not assigned on profiles.",
    sourceModule: "skills/window-treatments-vertical/SKILL.md",
  },
  {
    id: "vertical.window-treatments.sitemap-optimizer",
    label: "Hunter Douglas",
    category: "blog",
    domain: "aiseo",
    reason:
      "Walks the blog and service-area sitemaps of one blinds client over WordPress REST, makes surgical copy, trademark, dealer fit, and Canada/US region lineup fixes, places region-matched Hunter Douglas photos and videos (never PDFs or product-guide specifications), writes a Google Doc report, and emails sean@neodigital.ca. Shows on window treatments clients only.",
    sourceModule: "skills/hunter-douglas-sitemap-optimizer/SKILL.md",
  },
  {
    id: "content.blog.table-usage",
    label: "Blog Table Usage",
    category: "blog",
    domain: "aiseo",
    reason:
      "Standing table rules for every blog post. Injected on content runs and blog idea generation. A table is used only when the article type needs a comparison. Skills Library only; not assigned on profiles.",
    sourceModule: "skills/blog-table-usage/SKILL.md",
  },
] as const;

export function getPulseAgentById(id: string): PulseRegisteredAgentEntry | undefined {
  return PULSE_AGENT_REGISTRY.find((entry) => entry.id === id);
}

export function listPulseAgentsByCategory(
  category: AgentOpenRouterCategory,
): PulseRegisteredAgentEntry[] {
  return PULSE_AGENT_REGISTRY.filter((entry) => entry.category === category);
}

export function listPulseAgentsByDomain(
  domain: PulseAgentDomain,
): PulseRegisteredAgentEntry[] {
  return PULSE_AGENT_REGISTRY.filter((entry) => entry.domain === domain);
}

export function resolveModelForRegisteredAgent(
  agentId: string,
  siteId?: string | null,
): string {
  const entry = getPulseAgentById(agentId);
  if (!entry) {
    throw new Error(`Unknown Pulse agent id: "${agentId}"`);
  }
  return resolveModelForAgentCategory(entry.category, siteId);
}
