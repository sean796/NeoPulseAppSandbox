---
name: blog-table-usage
description: >-
  Standing table rules for blog posts. Injected on content runs and blog idea
  generation for every site. A table is used only when the article type needs a
  comparison. Skills Library only. Use when optimization, Blog Ideas Studio, or
  post writing must decide whether a post gets a table.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with the local Pulse API reachable. Not a browser script.
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: content.blog.table-usage
---

# Blog table usage

Standing prompt for every blog post. Content chat injects it when the word blacklist is present. Blog idea prompts inject it when they carry `BLOG_TABLE_USAGE`. Not assigned on client profiles.

## Available scripts

- **`scripts/show-prompt.mjs`** — Print the standing prompt JSON from `references/standing-prompt.md`

## Checklist

Progress:

- [ ] Step 1: Read `references/standing-prompt.md`
- [ ] Step 2: Print the standing prompt
  ```bash
  node skills/blog-table-usage/scripts/show-prompt.mjs
  ```
- [ ] Step 3: Confirm Skills Library inspect shows the same text for `content.blog.table-usage`

## Gotchas

- Library only. Do not add this id to profile assignable skills.
- Every post needs a clear answer. Not every post needs a table.
- Do not add a filler comparison table in code after the model returns a checklist.
- Keep FAQ, service-area recommendation, when-it-matters, and real pros/cons tables.
- JSON idea calls still return JSON only.

## When to read more

Read `references/standing-prompt.md` when editing the injected rules.
