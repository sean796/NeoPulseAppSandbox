---
name: hunter-douglas-sitemap-optimizer
description: >-
  Walks every blog (post-sitemap.xml) and service-area (entity sitemap) page on a
  Hunter Douglas dealer site and makes surgical copy fixes for trademarks,
  dealer fit, and Canada vs US region lineup rules, then inserts region-matched
  Hunter Douglas Web Compressed photography and videos. Never uploads or links
  PDFs or leaks product-guide-specific specifications. Use when Property Skills
  Run or Auto should bring a blinds client's pages in line with the
  neodigitalca/hunter-douglas photography, videos, and region lineup.
compatibility: Requires Node 20+ from the Neo Pulse repo root. Catalog sync needs the gh CLI with access to neodigitalca/hunter-douglas and an OpenRouter key. Not a browser script.
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: vertical.window-treatments.sitemap-optimizer
---

# Hunter Douglas sitemap optimizer

For one blinds client in Integrations: read `post-sitemap.xml` and the property entity sitemap, load each page through WordPress REST, and ask OpenRouter for one page plan per page. The plan holds exact find/replace edits and at most two photo placements from the client's region. The hub validates the plan, applies the edits, uploads the photo to the WordPress media library once, and records every page in a Google Doc emailed to sean@neodigital.ca.

Region comes from the property `serviceCountry`, then the default location country. Never infer the country from the domain (Advance Blinds, Blind Magic, and Night & Day Decor are Canadian `.com` sites).

## Available scripts

- **`scripts/sync-catalog.mjs`**: rebuild `assets/catalog-ca.json`, `assets/catalog-us.json`, and `assets/photo-index.json` from the private repo
- **`scripts/count.mjs`**: page counts from an inventory JSON
- **`scripts/validate-plan.mjs`**: accept or reject one page plan against the live HTML and region photo index
- **`scripts/execute.mjs`**: dry-run preview or confirm handoff to hub apply

## Checklist

Progress:

- [ ] Step 1: Refresh the catalog when the Hunter Douglas repo changes
  ```bash
  node skills/hunter-douglas-sitemap-optimizer/scripts/sync-catalog.mjs
  ```
- [ ] Step 2: Count pages
  ```bash
  node skills/hunter-douglas-sitemap-optimizer/scripts/count.mjs --inventory inventory.json
  ```
- [ ] Step 3: If `goalMet` is true, stop.
- [ ] Step 4: Validate a page plan when one is written
  ```bash
  node skills/hunter-douglas-sitemap-optimizer/scripts/validate-plan.mjs --plan page-plan.json --region CA --html page.html
  ```
- [ ] Step 5: Property Skills **Run** walks both sitemaps on the server, one page per tick, and writes the Google Doc report. A run that changes nothing still sends the report.

## Gotchas

- Blinds clients only. The Property Skills row shows only when the site uses the window treatments vertical.
- Photos come from the client's region (`Web Compressed/` folders). Pick one that suits the page reasonably well.
- Videos come from the client's region folders plus the shared `Videos/` folder. Pick one that suits the page reasonably well.
- Never upload, link, attach, or cite Hunter Douglas PDFs or Product Specifications Guides on client pages, and never leak product-guide-specific specifications (dimensions, size limits, hardware tolerances, compatibility matrices, or internal dealer guide notes). Price, tax, bracket, coordination, and specification guides are never posted.
- Before uploading a photo, search the media library by file slug and reuse an existing attachment.
- Custom Shades of London uses WordPress REST only and the `service-area` post type.
- Never invent prices, promotions, rebates, or warranties.

## When to read more

Read `references/optimization-rules.md` while writing or validating a page plan.
