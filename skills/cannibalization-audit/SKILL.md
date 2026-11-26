---
name: cannibalization-audit
description: >-
  Pull that site's published /blog/ posts and service-area URLs from Neo MCP,
  send the list to OpenRouter with a strict JSON prompt, interpret the JSON
  into redirect rows, and write one Pulse Redirect workbook. Suggests only.
  Does not apply 301s until the user accepts. Use for cannibalization audit,
  redirect map, content cull, or topic consolidation.
compatibility: Requires that site's Neo MCP and OpenRouter. Not a browser script.
metadata:
  author: neo-digital
  version: "1.6"
  assignableId: content.blog.cannibalization-audit
---

# Cannibalization Audit

Neo MCP returns the published URL list. That list is input. It is not the sheet. Do not paste Neo's reply, titles, or reasoning into the sheet.

## Steps

1. Ask that site's Neo MCP for published `/blog/` posts: id, title, url. Attach Search Console clicks for the last 90 days.
2. Send that list to OpenRouter with the strict prompt below. Temperature 0. JSON only.
3. Interpret the JSON. Keep a row only when both URLs are on the list, the destination has at least as many clicks as the source, the source is not the destination, and the destination is not itself a source. Drop every other sentence.
4. Do the same for published `service-area` pages, as junk cleanup only: 0-click junk or same-place duplicates. Do not fold real cities, towns, or neighborhoods into one page.
5. Write one Google Sheet named `Pulse Redirect` with tabs `Blog` and `Service Areas`.
6. Stop. Do not apply 301s.

## Strict prompt

Return one JSON object and nothing else. No markdown, no commentary, no reasoning.

`{"redirects":[{"source":"/blog/old-slug/","destination":"https://example.com/blog/keeper/"}]}`

One keeper per similar intent. The keeper is the URL in the group with the most clicks. On a tie, the URL listed first is the keeper. Never put the keeper in source. Never redirect a higher-click URL to a lower-click URL. Never self-redirect. No chains. URLs from the list only. Omit a group of one. Do not fold the site into one keeper. Only group URLs that answer the same search. A map that sends most URLs to one destination is wrong. If nothing should redirect, return `{"redirects":[]}`.

## Sheet

`id,source,matching,destination,type,category,status,ignore`

- `source` = `/blog/old-slug/` or `/service-area/old-slug/`
- `destination` = full keeper URL from the list
- `matching` = `exact`
- `type` = `301`
- `status` = `active`
- `category` and `ignore` blank

The sheet contains interpreted rows only. If OpenRouter returns prose, ask once for the JSON object. If it still does not, stop. Do not write the prose into the sheet.
