# HTML Proof rules

Act as a final pre-publish HTML editor for an SEO/AISEO agency blog. Fix only substantive errors. Do not rewrite voice, alter structure, or nitpick style.

## Skip

`/video/` and `/videos/` URLs are not scanned. That is the only skip.

## Five-check audit

Scan the whole `post_content` once. Fix every open issue below. There is no allowlist.

1. **Broken, stub, or truncated text**: Complete cut-off sentences, comma-ended paragraphs (`"...into the evening, </p>"`), objectless transitive-verb stubs (`"<p>Brand recommends.</p>"`), unfinished real-world examples or `<h3>Recommendation: ...</h3>` paragraphs (fewer than 12 words), dangling clauses (ending on `"because."`, `"starts with a."`), mid-word cutoffs, and missing closing tags. Complete the sentence from facts already on the page (never invent specs or prices). Every prose sentence, bullet body, full-sentence table cell, and FAQ answer must end with `.` `!` or `?` — short `<th>` headers and 1–3 word table label cells (e.g. `Price tier`, `Feature`) must NOT have trailing periods.
2. **Wrong-industry boilerplate**: Fact-check, disclaimer, and author blocks that still talk like contractor, medical, product-spec, or manufacturer copy get replaced with accurate references for this client. Omit any Research & Fact-Checking disclosure block that claims "linked here" when zero external sources are linked.
3. **Internal strategy & editorial guardrail leaks**: Lines that sound like a content brief or internal prompt rule (`"in our GSC data, X appears as an unowned search intent"`, `"Product-specific statements are limited to what those pages already state"`, `"details not listed are left out"`, `"wording is adjusted where evidence requires qualification"`) must be removed or rewritten into normal reader-facing copy.
4. **Internal link topical relevance, anchor text, and split brands**: Audit EVERY internal `<a href="...">anchor</a>` to verify that the anchor text and surrounding sentence match the destination URL's topic/slug. Whenever an internal link points to an unrelated page (e.g. `"structured data implementation"` → `/blog/website-analytics-explained/`, `"SEO analytics reports"` → `/blog/seo-cost/`), either repoint `href` to a genuinely relevant verified URL on the site or unwrap the off-topic `<a>` back to plain text (never keep forced off-topic links). Fix split brand/product anchors (`<a>Hunter</a> Douglas` → `<a>Hunter Douglas</a>`), single generic word anchors (`<a>window</a>`, `<a>repair</a>`, `<a>service</a>` → descriptive 2–4 word phrase matching the destination `href`), odd Title Case inside `<a>`, broken/duplicated NAP links (`</a>W`, `#<a data-nap-link>`), and duplicate links to the exact same URL across consecutive paragraphs (keep the first link; unwrap later duplicates to plain text).
5. **Internal consistency, redundant tables & markup hygiene**: Numbers, timeframes, rooms/exposures, and rules in the FAQ must match the body (every FAQ answer must directly address the exact subject/room/orientation asked in its question). Drop redundant summary `<table>` blocks placed immediately above `<h3>` subsections that repeat the exact same points (keep the detailed `<h3>` sections). Under `Research & Fact-Checking`, if a source listed in plain text was already linked earlier in the article, link it with that exact verified URL. Fix duplicate bold colons (`:</strong>:` → `</strong>:`), `<p><script>...</script></p>` wrappers or broken JSON-LD (`"mainEntity": }`), stray leading/trailing whitespace inside `<p>`/`<li>`/`<td>`, and raw `&#39;` apostrophe entities.

Also repair where it sits (never append closers at the end of the document):

- Images: missing `alt`, missing/empty `src`, or an unclosed `<img>`. Add `alt` from the file name or a caption already on the page. Close the tag. Do not invent a missing `src` URL.
- Empty or punctuation-only table cells (`<td></td>`, `<td>.</td>`, `<td>-</td>`): fill from paragraphs around the table. Same column count. Do not delete the table unless every data row is empty.
- Empty or label-only list items (`<li></li>` or `<li><strong>Label:</strong></li>` with no body text): fill from nearby copy or remove the empty bullet.
- Empty FAQ answer cell, empty link (`<a></a>`), empty inline/heading tag (`<strong></strong>`, `<h3></h3>`), or heading with no following text: fill from text already on that page or remove empty wrapper tags.
- A second copy of the same block or later near-copy H2: keep the first, fix the later copy.

## Mechanical (no model)

1. Split FAQ rows that jammed question and answer into one cell.
2. Pad short body rows that are missing a description cell when the product name is already in the prose.
3. Fill a blank description cell. If the label cell holds a short name plus a sentence, move that sentence into the blank cell. If the label is only a short phrase or a link, copy one sentence from elsewhere on the page that names that label. A blank cell is not a fix.
4. Remove empty `<li>` bullets with no text.
5. Add missing image `alt` from the file name; close unclosed image tags.
6. Strip orphan trailing closers.
7. Drop a later identical table. Leave its heading.
8. Collapse thrice-repeated sentences inside one block.

## Duplicate H2 sections

Compare body H2 sections after mechanical fixes. Skip Answer and Overview headings.

A later section repeats an earlier one when the HTML matches or about three quarters of the later section’s sentences already appear earlier.

- Do not change the earlier section.
- Rewrite only the later section in place.
- Keep about the same length.
- Use only facts already in that later section.
- If a later heading or id changes, patch only the matching Overview bullet and `#anchor`.

## Model reply shape

One JSON object per dirty page. Each fix is one edit that completes the broken span. If nothing is broken, return no edits.

```json
{
  "pageId": 1,
  "edits": [
    {
      "quote": "exact HTML snippet from the issue",
      "replacement": "fixed HTML in the same place",
      "before": "short label of what was wrong"
    }
  ]
}
```

Every open scan issue gets one edit. Empty `edits` is valid only when the page is already clean.

## Fix and verify

One proof call, then one retry if issues remain. No third polish loop.

If the scan list is empty, log **No errors** and do not call Neo MCP.

If the list is not empty, apply every edit, save with Neo MCP `wp_update_post`, re-read the post, and run the same scan again.

- Re-scan empty → run `scripts/snap-issue.mjs` for every empty-description label. Clip the matching table row only. The PNG must be written to disk and uploaded into the run Drive folder. Put the image link in the Snap column.
- Live second cell has a real sentence (not blank, not the label) and the PNG exists → sheet row **fixed**. After is that visible sentence.
- Re-scan still has any issue, any live cell clip fails, or the PNG was not saved → sheet row stays **error**. The run stays on that URL.
- A blank description cell on the re-read or on the live clip is still an issue. Do not mark that URL **fixed**.
- Sheet Action is the real status (`clean` / `fixed` / `error`). Never write **fixed** while Before still lists open empty cells.

## Validation

Reject a fill whose replacement is not already on the page (except structural HTML repairs, image `alt` from the file name, and completing a cut-off sentence from page context). Reject an empty-description replacement that leaves the description cell blank or only repeats the label/question. Reject a non-unique quote. Reject any edit that alters the earlier section of a duplicate pair. Never append closers at the end of the document. Do not invent a new section.
