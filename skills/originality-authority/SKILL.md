---
name: originality-authority
description: Originality and authority audit for every blog post and service-area page on one Integrations property. Each sheet row is a passage and the replacement text. Writes a Google Sheet named originality-authority and emails sean@neodigital.ca. Use when Property Skills Run or Auto should say what to change it to.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with the local Pulse API reachable. Not a browser script.
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: content.editorial.originality
---

# Originality and Authority

Read every published, scheduled, and draft blog post plus every service-area (entity) page for one Integrations site. For each weak passage, return that passage and the replacement text the editor pastes in. If the passage should be deleted, the replacement is Cut. Do not explain. Do not grade. Do not write editing instructions. Do not rewrite the rest of the article. Do not invent problems. Facts are already approved. Do not fact-check. Do not edit the site. Do not audit page-sitemap money pages.

## Available scripts

- **`scripts/count.mjs`** — Page counts from inventory JSON (posts + service-area)
- **`scripts/validate-review.mjs`** — Accept or reject a page-review JSON against the schema

## Checklist

Progress:

- [ ] Step 1: Count pages
  ```bash
  node skills/originality-authority/scripts/count.mjs --inventory inventory.json
  ```
- [ ] Step 2: If `pageCount` is 0, stop. Do not email.
- [ ] Step 3: Read `references/originality-authority-rules.md` and review each page into review JSON
- [ ] Step 4: Validate
  ```bash
  node skills/originality-authority/scripts/validate-review.mjs --review review.json
  ```
- [ ] Step 5: Property Skills **Run** loads inventory, grades pages on the server, and emails the report

## Output

One Google Sheet named originality-authority in the run folder. The same sheet is rewritten after each audited URL, before the next URL. One row per change: passage and the replacement text. No scores, reasons, or proof columns.

Status stays on review progress (`Reviewing N/total title`). The Drive folder and CSV link live on the run result, not in the step feed.

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site.
- Posts + entity CPT from the entity sitemap only. Skip page-sitemap, product, Hunter Douglas, promotion, shop-by-room, and location money pages.
- Macro location only: city, state, country from Integrations locations and service city. No streets or phones.
- Facts are already approved. Do not invent sources, jobs, measurements, or customer stories.
- Preserve approved facts, internal links, and conversion intent. Do not rewrite good paragraphs only to sound different.
- Empty inventory: no email. Tasks shows zero pages.
- If a page reply has no findings array, call that page once more. If it still fails, skip that page and continue. An empty findings array is valid when the page needs no change. replacement must be paste-ready text or Cut.
- Each tick loads at most one REST page of posts, then reviews the next page.
- The site is not edited. No Neo MCP writes. Suggested wording stays in the sheet so an editor can accept or reject each statement.

## When to read more

Read `references/originality-authority-rules.md` only while writing or validating a page review.
