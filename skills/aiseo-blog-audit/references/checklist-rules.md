# AISEO / GEO checklist rules (A1-G2)

Universal pass for any live client blog. Score every row. Evidence must quote or cite the live passage. Only Fail rows get surgical edits. Statuses: `pass` | `fail` | `na`.

## Fail-fast rules

- No invented prices, warranties, specs, installer stories, or review quotes.
- No full rewrite of a solid article. Fix failing rows only.
- Every external link (any host other than the client site) keeps `rel="nofollow noopener noreferrer"`, including manufacturer and government citations. Never remove `nofollow` from an external link. Internal links never get `nofollow`.
- Brand name stays canonical from the site profile.
- **Videos (all clients)**: only repurpose the client's own videos that already live on their site (their on-site video library or media archive). Never link or embed third-party external videos not on the client's site.
- Preserve existing tables, headings, TOC, FAQ accordion, and answer blocks that already pass.

## A. Direct answer and extractability

| ID | Check | Pass when |
|----|--------|-----------|
| A1 | Extractable answer | Opening `#answer` (or first prose block) states the direct answer in 2-4 sentences without pasting the raw target query |
| A2 | Jump TOC | TOC links match real `id`s on H2/H3s; no orphan TOC items; no missing section for a promised topic |
| A3 | Comparison delivery | If TOC or intro promises a comparison, a real table or side-by-side exists with a short verdict |
| A4 | FAQ extractability | FAQ uses open accordion / `<details>`; questions are full natural questions; answers are self-contained and explicitly name the specific product or system entity (e.g., `Duolite®`, `PowerView®`) instead of vague generic labels |
| A5 | Schema | `FAQPage` JSON-LD matches on-page FAQs when FAQs exist; `VideoObject` JSON-LD with `name`, `description`, `contentUrl`, `thumbnailUrl`, and `uploadDate` present for every embedded `<video>` (use an on-page image URL for `thumbnailUrl`); Article/author/local entity present when the site supports it |

## B. Content integrity and flow

| ID | Check | Pass when |
|----|--------|-----------|
| B1 | No verbatim duplicates or repeated boilerplate | No sentence, paragraph, or scenario repeats verbatim or near-verbatim elsewhere on the page. A `<blockquote>` or real-world example must introduce a distinct room/scenario rather than repeating the premise from `#answer` or `#overview`. No table column repeats the exact same boilerplate string across multiple rows (e.g., identical "Quote; varies..." cells in a Budget column must be replaced with distinct relative tiers or cost drivers per row) |
| B2 | One job per H2 | Adjacent sections do not restate the same mechanism, tip, or definition |
| B3 | Promised scenarios complete | Case studies / real-world example sections describe the concrete setup before quoting or concluding |
| B4 | No hollow stubs | No section that is only a heading, empty list, placeholder, or blockquote referring to missing prose |
| B5 | Tables make sense | Every table cell is grammatical English; no raw slug / keyword dump cells |
| B6 | Length vs value | Cuts ~10-15% only where repetition or fluff is flagged; do not gut useful depth |

## C. Natural language and anchors

| ID | Check | Pass when |
|----|--------|-----------|
| C1 | No query paste | Target keyword / search query is not dumped as a clause |
| C2 | Natural anchors | Internal link anchor text reads as a human phrase, not a slug or title dump |
| C3 | No robotic stuffing | Exact-match phrases appear at most where a human would say them |
| C4 | Voice | Reads as a knowledgeable local expert, not a template or LLM checklist |

## D. E-E-A-T, citations, facts

| ID | Check | Pass when |
|----|--------|-----------|
| D1 | Primary sources | Technical claims have openable primary URLs, not homepages. References hrefs are third-party only. Any URL on this client's own host fails. |
| D2 | Citation hygiene | No raw CDN / blob / media-library URLs as visible link text |
| D3 | Attribution match | Brand says claims point to a listed source that supports the claim |
| D4 | Research block | Mandatory `<h2 id="research">Research</h2>` section (with a grounded research paragraph) and References block exist before FAQ when technical claims are present. References list only external third-party sources. Own-site URLs in References fail. |
| D5 | No invented expertise | No fake reviewer, fake job, fake measurement, or unsupported we always claims |
| D6 | Numbers once + cross-section consistency | Same statistic is not re-explained with conflicting scopes; units are clear. Overview, Real-World Example / Our Recommendation, body H2s, tables, and FAQ name the same product or method for the same room/job (no Overview SKU that conflicts with the illustrative recommendation). Prose and tables agree on physical specs (mounting depth, clearance, casing size, ratings): no sentence that warns against an assumption then asserts that exact unverified measurement in the next sentence or table cell |

## E. Local and commercial intent

| ID | Check | Pass when |
|----|--------|-----------|
| E1 | Geo fit | Local context matches the real market (city, climate, construction) for this client |
| E2 | Business fit | Soft CTA / positioning matches the brand; no wrong client name or market |
| E3 | Pricing clarity | Any dollar ranges state unit (per shade, power supply only, installed, typical project) |
| E4 | Product accuracy | Named products and systems are correct for what the dealer sells |

## F. Links and technical HTML

| ID | Check | Pass when |
|----|--------|-----------|
| F1 | Internal links live | On-site hrefs resolve; strip or retarget dead blog links |
| F2 | External links live | Citation hrefs open; replace dead or wrong destinations; every external link keeps `rel="nofollow noopener noreferrer"` |
| F3 | Heading ids | TOC hashes, section ids, and FAQ anchors are unique and stable |
| F4 | Markup hygiene | No broken tags, unclosed tables, or duplicate ids introduced by edits |
| F5 | Meta | Title and meta description match intent, brand rules, and the live answer |

## G. Overlap and program hygiene

| ID | Check | Pass when |
|----|--------|-----------|
| G1 | Sibling overlap | Page does not cannibalize a clearer keeper on the same intent; flag only, do not invent 301s |
| G2 | Cross-links | Links to related keepers use natural anchors; no spammy footer of exact-match links |

## Grade contract

Return one JSON object:

```json
{
  "url": "",
  "postId": 0,
  "grade": { "score": 0, "letter": "" },
  "rows": [
    {
      "id": "B1",
      "status": "fail",
      "evidence": "quote or locator",
      "fix": "surgical change to apply"
    }
  ]
}
```

Score is 0-100. Letter bands: A 90+, B 80-89, C 70-79, D 60-69, F below 60. Only `fail` rows get edits.

## Fix contract

When planning surgical edits, return:

```json
{
  "edits": [
    { "search": "exact live HTML substring", "replace": "replacement HTML substring" }
  ]
}
```

Each `search` must appear exactly in the current HTML. Prefer the smallest change that turns that Fail into Pass.
