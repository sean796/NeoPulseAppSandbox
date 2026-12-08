---
name: aiseo-blog-audit
description: Grade Auto SEO and live blog posts against the universal A1-G2 AISEO checklist via Neo MCP, surgically fix all failing checks in WordPress via Neo MCP, and publish a concise Fix Brief Google Doc listing what changed. Use after Auto SEO / Creator Studio batches and from Property Skills Off/Auto/Run.
compatibility: Requires Neo Pulse hub with Neo MCP credentials, OpenRouter, and Google Drive OAuth. Not a browser script.
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: content.aiseo.audit
---

# AISEO Blog Audit

Grade each target blog post against checklist rows A1-G2. Apply surgical Neo MCP edits for every Fail row (HTML, SEO title/meta, FAQPage schema) across up to 2 fix passes, purge page cache, and re-read the saved post for the verified After score. Upload one concise Markdown Fix Brief as a native Google Doc showing ONLY what Neo MCP changed and any remaining fails (never dump passing rows; no email step).

## Triggers

- Auto SEO batch finish: Pulse POSTs revised `postId` / `url` / `title` / `beforeHtml` snapshots to `/api/aiseo-audit/run`.
- Property Skills **Run**: audits published blog posts for that Integrations site.
- Property Skills **Auto**: hourly cron when the site skill schedule is due.

## Checklist

Progress:

- [ ] Step 1: Resolve site + posts (explicit Auto SEO list, or published `post` inventory via Neo MCP)
- [ ] Step 2: Read live `post_content`, title, meta description, and FAQ meta (`faq`, `seo_faq`, `neo_pulse_seo_schema_FAQPage`)
- [ ] Step 3: Grade Pre snapshot (beforeHtml when provided) and live Post HTML with OpenRouter + A1-G2 schema
- [ ] Step 4: Apply surgical Neo MCP edits for every Fail row (HTML, SEO title/meta, FAQPage schema) across up to 2 fix passes; purge cache
- [ ] Step 5: Re-read saved HTML via Neo MCP and re-grade for verified After scores
- [ ] Step 6: Write concise Fix Brief Markdown to Google Drive as a native Doc (changes applied + any remaining fails only; no email step)

## Output

One Google Doc named `aiseo-fix-brief` in the run Drive folder. Starts with a summary score table, then per-post sections listing ONLY **What Neo MCP Changed** (row id, summary, before/after snippet) and **Still Needs Attention** (only if any check still fails). Passing checks are never dumped.

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site for Skill Run.
- Blog posts only for inventory mode. Auto SEO / Creator Studio may pass an explicit post list.
- Brand name and geo come from the Integrations site profile. Do not invent prices, warranties, or installer stories.
- Surgical edits only. Preserve tables, TOC, FAQ accordion, and answer blocks that already pass.
- Per-post Neo MCP or OpenRouter failures become error notes in the Doc. Do not claim Pass without a re-read.
- Missing Drive OAuth fails the Agent Run visibly; Markdown is still kept on the run result.

## When to read more

Read `references/checklist-rules.md` while grading or planning surgical fixes. Validate model output against `assets/audit-report.schema.json`.
