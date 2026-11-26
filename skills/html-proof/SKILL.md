---
name: html-proof
description: >-
  HTML proof, section deduper, and NAP contact-link fixer for every published
  post, page, and public CPT on one Integrations property. One scan lists every
  HTML defect and missing-content hole (broken markup, images, empty tables and
  cells, FAQ gaps, empty links, later duplicate H2s), applies surgical Neo MCP
  fixes, re-reads the post, and logs fixed only when the re-scan is clean. Writes
  a Google Sheet named html-proof and emails sean@neodigital.ca. Use when
  Property Skills Run or Auto should proof HTML for a client profile.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with the local Pulse API reachable. Not a browser script.
metadata:
  author: neo-digital
  version: "1.4"
  assignableId: content.html.proof
---

# HTML Proof

One path for property runs. Act as an **HTML proofreader and section deduper**.

1. Load published posts, pages, and public CPTs for one Integrations site. Skip `/video/` and `/videos/`.
2. For each page: one scan lists every HTML and missing-content issue. Mechanical fixes first, then one model reply for the rest.
3. Apply every edit through Neo MCP. Re-read the post. For every empty description or FAQ answer cell, clip that table row in a headless browser, save the PNG, and upload it to the run Drive folder. Mark **fixed** only when the re-scan is clean, the live second cell shows a real sentence, and the snap image exists.
4. Rewrite the sheet after each page (Action stays `error` while anything is open). Email the audit when the run finishes.

Clean pages make no model call and no write. One row per URL. A clean page is **No errors**.

## Available scripts

- **`scripts/count.mjs`** — Page counts from inventory JSON
- **`scripts/validate-edits.mjs`** — Accept or reject a page-edits JSON against the schema
- **`scripts/snap-issue.mjs`** — Headless clip of one table row; exit 1 when the second cell is blank or is the label

## Checklist

Progress:

- [ ] Step 1: Count pages
  ```bash
  node skills/html-proof/scripts/count.mjs --inventory inventory.json
  ```
- [ ] Step 2: If `pageCount` is 0, stop. Do not email.
- [ ] Step 3: Read `references/html-proof-rules.md` and proof each page into edits JSON
- [ ] Step 4: Validate
  ```bash
  node skills/html-proof/scripts/validate-edits.mjs --edits edits.json
  ```
- [ ] Step 5: Property Skills **Run** loads inventory, proofs pages on the server, writes live HTML when needed, and emails the report

## Output

One Google Sheet named html-proof in the run folder. The same sheet is rewritten after each changed URL. One row per URL.

Columns: Page title, Page URL, Issue, Action, Before, After, Snap.

- Clean page → Action **clean**, After **No errors**
- Fixes confirmed on re-read, live cell clip, and saved PNG → Action **fixed**, Before lists every issue, After is the sentence visible in the second cell, Snap holds the Drive image link
- Open issues remain → Action **error**, Snap still holds any clips taken, run stays on that URL (cursor does not advance)

## Gotchas

- Client profile only (`/dashboard/{slug}`). Do not use the header connected site.
- Published content only across posts, pages, and public CPTs. Skip drafts, attachments, Elementor library templates, technical WP types, and `/video`/`/videos` URLs.
- Never append closing tags at the end of a post. Repair where the issue sits.
- Never edit the earlier section of a duplicate pair. Only rewrite the later section.
- Gap fills must already exist on that page. Do not invent product copy.
- A blank description cell is still open when the label is a short phrase or a link. Copy a sentence already on the page into that cell. Do not mark the URL fixed while the cell is blank.
- The headless proof clip is that table row only, not the full page. The PNG must land on disk and in the Drive folder.
- Empty inventory: no email. Tasks shows zero pages.
- Each tick proofs at most one page.
- Sheet says **fixed** only after Neo MCP save + re-read + empty re-scan + live row clip with a non-blank second cell + saved snap image. Open work stays **error**, never upgraded to **fixed** by the sheet writer.

## When to read more

Read `references/html-proof-rules.md` only while writing or validating page edits.
