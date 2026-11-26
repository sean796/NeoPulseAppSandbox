---
name: press-release
description: Draft a press release for the active Integrations property from a topic or announcement focus. Use when the property skill Run should open focused Press Release compose in Creator Studio.
compatibility: Requires Node 20+ from the Neo Pulse repo root, with OpenRouter configured. Runs through the existing Pulse press-release harness (keyword to markdown).
metadata:
  author: neo-digital
  version: "1.0"
  assignableId: content.press-release.draft
---

# Press Release

Open focused Press Release compose for the connected property. Enter a topic or news angle, run the harness, then copy or download markdown.

## Checklist

Progress:

- [ ] Step 1: Assign this skill on the client profile (Skills → Auto or leave Off until Run).
- [ ] Step 2: Click **Run** on the profile. Pulse opens Creator Studio in Press Release compose.
- [ ] Step 3: Enter the topic or announcement focus (optional headline override).
- [ ] Step 4: Click the green Generate action. Wait for markdown.
- [ ] Step 5: Copy markdown or download `.md`. Do not invent a second compose path.

## Gotchas

- Run opens compose in the app UI. It does not start a background agent job.
- Uses the existing `src/lib/press-release/*` harness and OpenRouter paths only.
- Tools → SEO no longer lists a Press Release studio. Deep links to `/generator/bulk-press-release` redirect to Creator; skill Run re-enters PR compose.
- Failures surface in the compose/Details rail. No silent retries.

## When to read more

Use the in-app Press Release Details drawer after a run for harness steps and artifacts.
