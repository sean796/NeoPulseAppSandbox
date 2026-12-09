/**
 * OpenRouter AI-first schema auditor and implementation planner.
 * Two passes per site:
 *  1) Site-level pass (business details, locations, post-type schema rules, settings)
 *  2) Batched page-level pass (all URLs, 18 pages per OpenRouter call)
 */
import { callOpenRouterJson, DEFAULT_MODEL } from "./lib-env.mjs";

export const ALLOWED_PAGE_SCHEMA_TYPES = new Set([
  "off",
  "default",
  "WebPage",
  "Article",
  "BlogPosting",
  "NewsArticle",
]);

export const ALLOWED_SITE_OPS = new Set([
  "update-business-details",
  "update-location",
  "set-type-rules",
  "update-settings",
]);

export const ALLOWED_PAGE_OPS = new Set([
  "set-page-schema",
  "set-page-faqs",
  "clear-page-video-schemas",
  "set-custom-schema-meta",
]);

const SITE_SYSTEM_PROMPT = `You are a senior technical SEO and Schema.org architect auditing a live WordPress client site for Neo Digital.

Analyze the site's current Neo Pulse SEO settings, business details, locations, built-in audit findings, and homepage JSON-LD, then emit ONLY valid, grounded site-wide schema fixes.

STRICT RULES:
1. Never invent phone numbers, addresses, coordinates, hours, prices, ratings, reviews, or social URLs. Use ONLY facts present in the supplied seed NAP, locations, or existing site data.
2. Respect any client policy notes verbatim (for example: canonical brand name "Blind Spot" for shutterspot.com).
3. Content-type schema rules:
   - "post" should default to "BlogPosting" (or "Article").
   - "page" should default to "off" (so static pages emit WebPage, not Article).
   - "location" and "service-area" should default to "off" (Neo Pulse prints LocalBusiness / areaServed automatically).
4. Allowed site_actions operations ONLY:
   - "update-business-details": args matching neo-pulse/write update-business-details (name, legal_name, business_type [letters only e.g. HomeGoodsStore], url, email, price_range, address, phones, social). Never send address/phones/hours/geo if locations === "several".
   - "update-location": args { post_id, address?, phone?, kind?, type? }.
   - "set-type-rules": args { rules: { [post_type]: { schema: "off"|"Article"|"BlogPosting"|"NewsArticle" } } }.
   - "update-settings": args { enabled?: true, behaviour?: object }.

Return valid JSON only:
{
  "site_grade": "A+" | "A" | "B" | "C" | "D" | "F",
  "summary": "2-3 concise sentences summarizing site-wide schema health and missing pieces",
  "site_issues": ["short issue string"],
  "site_actions": [
    { "operation": "set-type-rules" | "update-business-details" | "update-location" | "update-settings", "reason": "short reason", "arguments": {} }
  ]
}`;

const PAGE_BATCH_SYSTEM_PROMPT = `You are a senior technical SEO and Schema.org architect auditing live WordPress pages in batches and producing exact schema implementation actions for any page with missing, broken, or wrong schema.

STRICT RULES:
1. Evaluate EVERY URL in the batch. Return one entry in "pages" per input URL.
2. Expected schema by page kind:
   - Blog posts ("post"): MUST have BlogPosting or Article + WebPage. If missing or wrong, emit "set-page-schema" with type "BlogPosting".
   - Standard pages ("page"): Should be WebPage (NOT Article/BlogPosting). If Article/BlogPosting is wrongly present on a non-article page, emit "set-page-schema" with type "off".
   - Service/product/commercial pages (e.g., "service-area", "hunter-douglas", "shop-by-room", "window-shape", "tent-rentals", "service"): Should have WebPage (and LocalBusiness/areaServed for locations/service-area). If a Service or Product schema is clearly missing and the page describes a real service or product, you may emit "set-custom-schema-meta" with schema_type "Service" or "Product" and a clean JSON-LD object grounded ONLY in the page's title, description, URL, and canonical brand name.
   - FAQPage: ONLY emit "set-page-faqs" when the supplied page headings/excerpt clearly contain real Q&A pairs AND FAQPage is missing from detectedTypes. Never invent Q&As.
   - Broken/stale VideoObject: emit "clear-page-video-schemas" only if VideoObject is invalid/broken.
3. Never invent prices, ratings, reviews, phone numbers, or fake FAQs.
4. Respect any client policy notes verbatim (e.g., "Blind Spot" for shutterspot.com).

Return valid JSON only (keep issues/reasons ultra-concise; for "ok" pages use "issues": [] and "actions": []):
{
  "pages": [
    {
      "url": "exact input URL",
      "status": "ok" | "missing" | "incomplete" | "broken" | "wrong_type",
      "expected_types": ["WebPage", "BlogPosting"],
      "issues": ["short issue string"],
      "actions": [
        {
          "operation": "set-page-schema" | "set-page-faqs" | "clear-page-video-schemas" | "set-custom-schema-meta",
          "reason": "short reason (under 10 words)",
          "arguments": {}
        }
      ]
    }
  ]
}`;

export function validateSiteActions(actions) {
  if (!Array.isArray(actions)) return [];
  const valid = [];
  for (const act of actions) {
    if (!act || !ALLOWED_SITE_OPS.has(act.operation) || !act.arguments || typeof act.arguments !== "object") {
      continue;
    }
    if (act.operation === "update-business-details" && act.arguments.business_type) {
      if (!/^[A-Za-z]+$/.test(String(act.arguments.business_type))) continue;
    }
    valid.push({
      operation: act.operation,
      reason: String(act.reason || ""),
      arguments: act.arguments,
    });
  }
  return valid;
}

export function validatePageActions(actions, url) {
  if (!Array.isArray(actions)) return [];
  const valid = [];
  for (const act of actions) {
    if (!act || !ALLOWED_PAGE_OPS.has(act.operation) || !act.arguments || typeof act.arguments !== "object") {
      continue;
    }
    if (act.operation === "set-page-schema") {
      const t = String(act.arguments.type || "").trim();
      if (!ALLOWED_PAGE_SCHEMA_TYPES.has(t)) continue;
      valid.push({
        operation: "set-page-schema",
        reason: String(act.reason || ""),
        arguments: { url, type: t },
      });
    } else if (act.operation === "set-page-faqs") {
      const faqs = Array.isArray(act.arguments.faqs)
        ? act.arguments.faqs
            .map((f) => ({
              question: String(f?.question || f?.q || "").trim(),
              answer: String(f?.answer || f?.a || "").trim(),
            }))
            .filter((f) => f.question.length >= 6 && f.answer.length >= 12)
        : [];
      if (faqs.length === 0) continue;
      valid.push({
        operation: "set-page-faqs",
        reason: String(act.reason || ""),
        arguments: { url, faqs },
      });
    } else if (act.operation === "clear-page-video-schemas") {
      valid.push({
        operation: "clear-page-video-schemas",
        reason: String(act.reason || ""),
        arguments: { url },
      });
    } else if (act.operation === "set-custom-schema-meta") {
      const schemaType = String(act.arguments.schema_type || act.arguments.schema?.["@type"] || "").trim();
      const schemaObj = act.arguments.schema;
      if (!/^[A-Za-z]+$/.test(schemaType) || !schemaObj || typeof schemaObj !== "object") continue;
      if (schemaObj.aggregateRating || schemaObj.review) continue;
      valid.push({
        operation: "set-custom-schema-meta",
        reason: String(act.reason || ""),
        arguments: { url, schema_type: schemaType, schema: { ...schemaObj, "@type": schemaType } },
      });
    }
  }
  return valid;
}

export async function auditSiteWithOpenRouter(site, crawlData, { apiKey, model = DEFAULT_MODEL, batchSize = 10 } = {}) {
  const homePage = crawlData.pages.find((p) => p.sitemapKind === "home") || crawlData.pages[0] || null;
  const sitePayload = {
    client: {
      canonicalName: site.name,
      host: site.host,
      siteUrl: site.siteUrl,
      serviceCity: site.serviceCity,
      serviceState: site.serviceState,
      serviceCountry: site.serviceCountry,
      extraNotes: site.extraNotes,
      napInfo: site.napInfo,
      locations: site.locations,
    },
    mcpAvailable: crawlData.mcpState.available,
    outputActive: crawlData.mcpState.outputActive ?? null,
    settings: crawlData.mcpState.settings || null,
    businessDetails: crawlData.mcpState.business || null,
    wpLocations: crawlData.mcpState.locations || null,
    builtInAudit: crawlData.mcpState.audit || null,
    homeDetectedTypes: homePage?.detectedTypes || [],
    homeJsonLd: homePage?.jsonLdBlocks || [],
  };

  const siteResult = await callOpenRouterJson({
    apiKey,
    model,
    systemPrompt: SITE_SYSTEM_PROMPT,
    userPayload: sitePayload,
    maxTokens: 4096,
  });

  const siteAudit = {
    site_grade: String(siteResult.site_grade || "C"),
    summary: String(siteResult.summary || ""),
    site_issues: Array.isArray(siteResult.site_issues) ? siteResult.site_issues.map(String) : [],
    site_actions: validateSiteActions(siteResult.site_actions),
  };

  const validPages = crawlData.pages.filter((p) => !p.error && p.httpStatus >= 200 && p.httpStatus < 400);
  const chunks = [];
  for (let i = 0; i < validPages.length; i += batchSize) {
    chunks.push(validPages.slice(i, i + batchSize));
  }

  const batchOutputs = new Array(chunks.length);
  let nextIdx = 0;
  const runBatch = async () => {
    while (nextIdx < chunks.length) {
      const idx = nextIdx++;
      const chunk = chunks[idx];
      const batchPayload = {
        client: {
          canonicalName: site.name,
          host: site.host,
          siteUrl: site.siteUrl,
          extraNotes: site.extraNotes,
        },
        pages: chunk.map((p) => ({
          url: p.url,
          sitemapKind: p.sitemapKind,
          title: p.title,
          metaDescription: p.metaDescription,
          h1: p.h1,
          headings: p.headings,
          hasFaqHeading: p.hasFaqHeading,
          detectedTypes: p.detectedTypes,
          jsonLdCount: p.jsonLdCount,
          invalidJsonLdCount: p.invalidJsonLdCount,
          bodyExcerpt: p.bodyExcerpt.slice(0, 800),
        })),
      };

      const res = await callOpenRouterJson({
        apiKey,
        model,
        systemPrompt: PAGE_BATCH_SYSTEM_PROMPT,
        userPayload: batchPayload,
        maxTokens: 12000,
      });

      const returned = Array.isArray(res.pages) ? res.pages : [];
      const byUrl = new Map(returned.map((r) => [String(r.url || ""), r]));
      batchOutputs[idx] = chunk.map((p) => {
        const r = byUrl.get(p.url) || {
          url: p.url,
          status: p.jsonLdCount === 0 ? "missing" : "ok",
          expected_types: [],
          issues: p.jsonLdCount === 0 ? ["No JSON-LD found on page"] : [],
          actions: [],
        };
        return {
          url: p.url,
          sitemapKind: p.sitemapKind,
          detectedTypes: p.detectedTypes,
          jsonLdCount: p.jsonLdCount,
          invalidJsonLdCount: p.invalidJsonLdCount,
          status: String(r.status || "ok"),
          expected_types: Array.isArray(r.expected_types) ? r.expected_types.map(String) : [],
          issues: Array.isArray(r.issues) ? r.issues.map(String) : [],
          actions: validatePageActions(r.actions, p.url),
        };
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, Math.max(1, chunks.length)) }, runBatch));
  const pageResults = batchOutputs.flat();

  return {
    auditedAt: new Date().toISOString(),
    model,
    siteAudit,
    pageResults,
  };
}
