---
name: nap-contact-link-check
description: >-
  Scans published site content (posts, pages, and public CPTs) for bare or
  non-E164 phones and emails, then rewrites them to trackable tel:+… and mailto:
  links using the property NAP. Use when Property Skills Run or Auto should fix
  clickable contact links for tracking across the whole site.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with the local Pulse API reachable. Not a browser script.
metadata:
  author: neo-digital
  version: "1.1"
  assignableId: content.nap.contact-links
---

# NAP contact link check

Walk published WordPress content for one Integrations site (posts, pages, service-area, and other public CPTs). Find bare phones/emails and bad `tel:` hrefs. Rewrite profile-matching phones to `tel:+1##########` and bare emails to `mailto:…`. Apply via hub WordPress REST on Property Skills Run. Do not invent phones. Do not rewrite streets or addresses.

## Available scripts

- **`scripts/count.mjs`** — Issue counts from content + NAP JSON
- **`scripts/validate-plan.mjs`** — Accept or reject a fix plan against the schema
- **`scripts/execute.mjs`** — Dry-run preview or confirm handoff to hub apply

## Checklist

Progress:

- [ ] Step 1: Count issues
  ```bash
  node skills/nap-contact-link-check/scripts/count.mjs --posts posts.json --nap nap.json
  ```
- [ ] Step 2: If `goalMet` is true, stop.
- [ ] Step 3: Validate a fix plan when one is written
  ```bash
  node skills/nap-contact-link-check/scripts/validate-plan.mjs --plan fix-plan.json --posts posts.json --nap nap.json
  ```
- [ ] Step 4: Property Skills **Run** loads site content, applies fixes on the server, and writes a Google Sheet of every page URL and what changed. A run that changes nothing still writes that sheet with one row: no pages were changed.

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site.
- Published content only across posts, pages, and public CPTs. Skip drafts, attachments, Elementor library templates, and technical WP types.
- Only wrap phones whose digits match a profile NAP phone. Do not invent numbers.
- Normalize profile `tel:` hrefs to E.164 (`tel:+1780…`). Leave unknown `tel:` alone.
- Empty inventory or zero issues: goal met, no writes.
- Custom Shades of London uses WordPress REST (no Neo MCP required for this skill).

## When to read more

Read `references/contact-link-rules.md` only while writing or validating a fix plan.
