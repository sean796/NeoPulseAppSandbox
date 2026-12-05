---
name: aiseo-blog-audit
description: Grade Auto SEO and live blog posts against the universal A1-G2 AISEO checklist via Neo MCP, surgically fix remaining fails, publish a Pre/Post Google Doc snapshot, and email sean@neodigital.ca. Use after Auto SEO batches and from Property Skills Off/Auto/Run.
compatibility: Requires Neo Pulse hub with Neo MCP credentials, OpenRouter, Google Drive OAuth, and AgentMail. Not a browser script.
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: content.aiseo.audit
---

# AISEO Blog Audit

Grade each target blog post Pre and Post against checklist rows A1-G2. Apply surgical Neo MCP edits only for Fail rows. Sync `neo_pulse_seo_schema_FAQPage` from on-page FAQ accordions. Purge page cache. Re-read the saved post for the final score. Upload one Markdown report as a native Google Doc and email `sean@neodigital.ca` with the score summary and Doc link.

## Triggers

- Auto SEO batch finish: Pulse POSTs revised `postId` / `url` / `title` / `beforeHtml` snapshots to `/api/aiseo-audit/run`.
- Property Skills **Run**: audits published blog posts for that Integrations site.
- Property Skills **Auto**: hourly cron when the site skill schedule is due.

## Checklist

Progress:

- [ ] Step 1: Resolve site + posts (explicit Auto SEO list, or published `post` inventory via Neo MCP)
- [ ] Step 2: Read live `post_content`, title, meta description, and FAQ meta (`faq`, `seo_faq`, `neo_pulse_seo_schema_FAQPage`)
- [ ] Step 3: Grade Pre snapshot (beforeHtml when provided) and live Post HTML with OpenRouter + A1-G2 schema
- [ ] Step 4: Apply surgical search/replace fixes for Fail rows only; sync FAQ schema; purge cache
- [ ] Step 5: Re-read saved HTML and re-grade for verified After scores
- [ ] Step 6: Write Markdown report to Google Drive as a native Doc; email Sean

## Output

One Google Doc named aiseo-blog-audit in the run Drive folder. Each post section lists Pre score, After score, checklist ids fixed, and any per-post errors. AgentMail sends the summary plus the Doc link to `sean@neodigital.ca`.

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site for Skill Run.
- Blog posts only for inventory mode. Auto SEO may pass an explicit post list.
- Brand name and geo come from the Integrations site profile. Do not invent prices, warranties, or installer stories.
- Surgical edits only. Preserve tables, TOC, FAQ accordion, and answer blocks that already pass.
- Per-post Neo MCP or OpenRouter failures become error rows in the Doc. Do not claim Pass without a re-read.
- Missing Drive OAuth or AgentMail key fails the Agent Run visibly; Markdown is still kept on the run result.

## When to read more

Read `references/checklist-rules.md` while grading or planning surgical fixes. Validate model output against `assets/audit-report.schema.json`.
