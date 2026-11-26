# Redirect map rules

Neo MCP returns the published URL list. That list is input. It is not the sheet. Do not paste Neo's reply or the model's reasoning into the sheet.

1. Ask that site's Neo MCP for published `/blog/` posts (id, title, url) and attach Search Console clicks for the last 90 days.
2. Send that list to OpenRouter. Temperature 0. The prompt is strict: one JSON object, no markdown, no commentary, no reasoning.
3. Interpret the JSON into rows. Drop any sentence that is not a redirect row.
4. Ask the same for published `service-area` pages as junk cleanup only: 0-click junk or same-place duplicates. Do not fold real cities, towns, or neighborhoods into one page.
5. Write one Google Sheet named `Pulse Redirect` with tabs `Blog` and `Service Areas`.
6. Stop. Do not apply 301s.

## Strict prompt

Return one JSON object and nothing else.

`{"redirects":[{"source":"/blog/old-slug/","destination":"https://example.com/blog/keeper/"}]}`

One keeper per similar intent. The keeper is the URL in the group with the most clicks. On a tie, the URL listed first is the keeper. `source` has a leading slash and a trailing slash. `destination` is the keeper's full URL from the list. Never put the keeper in source. Never redirect a higher-click URL to a lower-click URL. Never self-redirect. No chains. URLs from the list only. Omit a group of one. Do not fold the site into one keeper. Only group URLs that answer the same search. A map that sends most URLs to one destination is wrong. If nothing should redirect, return `{"redirects":[]}`.

## Interpretation

Keep a row only when:

- source and destination are both on the Neo MCP list
- destination clicks are greater than or equal to source clicks
- source path and destination path differ
- the destination is not also a source

Then write:

`id,source,matching,destination,type,category,status,ignore`

- `source` is `/blog/old-slug/` or `/service-area/old-slug/`
- `destination` is the full keeper URL
- `matching` is `exact`
- `type` is `301`
- `status` is `active`
- `category` and `ignore` are blank

If the reply is prose, ask once for the JSON object. If it is still prose, stop. Do not write it into the sheet.
