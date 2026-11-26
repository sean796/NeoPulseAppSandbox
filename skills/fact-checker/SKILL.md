---
name: fact-checker
description: Product and service claim fact-checker for every blog post and service-area page on one Integrations property. The research model saves material quotes from each section. One OpenRouter web model call validates only those saved quotes against manufacturer, government, independent research, and educational sources. Writes claim rows into one Google Sheet named fact-checker and emails sean@neodigital.ca the same rows as a CSV with an AISEO grade. Blog Studio and Optimize use this same path on the progress step. Use when Property Skills Run or Auto should verify product claims for a client profile.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with the local Pulse API reachable. Not a browser script.
metadata:
  author: neo-digital
  version: "1.13"
  assignableId: content.product.fact-check
---

# Fact Checker

One path for property runs, Blog Studio, and Optimize. Act as a **product claim fact-checker**.

1. **Extract (research model, no web):** After each section is written, or for each page on a property run, the research model reads that section or page text and saves at most two exact material quotes per section (specs, prices, safety, energy, warranty, lifespan, named products). No sources. No rewrites.
2. **Validate (online model):** One OpenRouter web call (`openai/gpt-6-sol:online`) receives only the saved quote list. It does not receive the page or article body. It grounds each quote against competitive-neutral external evidence and returns verdict, source URL, and suggested wording.

Property runs write one row per claim into a Google Sheet. The email includes a separate AISEO score. Blog Studio and Optimize apply the same online reply as in-article edits. Market context comes from the profile macro location (city, state, country only). Do not audit streets, phones, or NAP. Do not edit the site on a property run. Do not audit page-sitemap money pages. This is not a proofreading pass.

## Available scripts

- **`scripts/count.mjs`** — Page counts from inventory JSON (posts + service-area)
- **`scripts/validate-claims.mjs`** — Accept or reject a claims JSON against the schema

## Checklist

Progress:

- [ ] Step 1: Count pages
  ```bash
  node skills/fact-checker/scripts/count.mjs --inventory inventory.json
  ```
- [ ] Step 2: If `pageCount` is 0, stop. Do not email.
- [ ] Step 3: Research model saves quotes. Online model validates that list into claims JSON per `references/fact-check-rules.md`
- [ ] Step 4: Validate
  ```bash
  node skills/fact-checker/scripts/validate-claims.mjs --claims claims.json
  ```
- [ ] Step 5: Property Skills **Run** loads inventory, fact-checks pages on the server, and emails the report

## Output

One Google Sheet named fact-checker in the run folder. The same sheet is rewritten after each audited URL, before the next URL. One row per claim. Columns keep Claim link, Category, Verdict, Source title, Source URL, Source type, Qualification, and Suggested wording, plus Evidence and Severity.

Only material claims with competitive-neutral proof appear. No unsupported rows. No duplicate claims. No stylistic noise.

The email reports the average AISEO score and letter, the main factual problems, required corrections, optional improvements, and a publication recommendation.

Status stays on audit progress (`Checking N/total title`). The Drive folder and CSV link live on the run result, not in the step feed.

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site.
- Posts + entity CPT from the entity sitemap only. Skip page-sitemap, product, Hunter Douglas, promotion, shop-by-room, and location money pages.
- Macro location only: city, state, country from Integrations locations and service city. No streets or phones.
- Exact claim match: the source must support the wording, model, and conditions, not only the topic.
- Competitive-neutral sources only: manufacturer docs, government, research, industry associations, educational or news pages. No competitor retailers, affiliate pages, or generic SEO blogs.
- Supported, partially supported, and contradicted need an external http(s) source URL. Homepages do not count.
- Every suggestion needs an external source URL on the same row. No business-confirmation rows. No unsupported rows. If there is no source URL, omit the claim.
- Suggested wording may name a direct evidence source only when that same source URL supports the change. Do not write an HTML anchor in the wording. The app inserts the markdown citation. A kept factual sentence includes a real http(s) sourceUrl and a non-empty anchor on the first reply. Do not return either field empty.
- Editorial voice: write like a careful trade editor. Fold limits into natural prose. Do not stamp every claim with the same "source does not establish" disclaimer.
- Empty inventory: no email. Tasks shows zero pages.
- The online model never receives the page body. If the saved quote list is empty, skip the online call for that page.
- If a page reply has no claims array, call that page once more. If it still has none, skip that page and continue.
- In-article post check: each quote must occur exactly once. If the sentence is repeated, extend it with unique neighboring words and return one edit per copy. A repeated quote is rejected. Rewrite those edits until every quote is unique. Do not fail the post because a sentence was repeated.
- Each tick loads at most one REST page of posts, then checks the next page.
- The site is not edited on a property run. No Neo MCP writes.

## When to read more

Read `references/fact-check-rules.md` only while writing or validating claims.
