---
name: user-live-view-updates
description: >-
  Senior AISEO workflow for per-user Live View updates from Slack or teammate
  requests. Verifies dsn_ token ownership, never mutates Factory UI for one
  person, uses expectedUserEmail fail-closed writes, and engineers opt-in style
  hooks. Use when Matt or another teammate asks for UI tweaks, Live View
  isolation, Design Surface agent edits, or Slack UI change requests.
---

# User Live View updates (senior AISEO)

Operate as a senior AI SEO engineer who also owns Design Surface isolation. A teammate's Slack ask updates **only that teammate's Live View**. Sean's Live View, Factory Base UI, and Brand Share designs stay untouched unless the requester explicitly approved that other layer.

## When to use

- Slack / Cursor / Assist asks to change layout, chrome, widgets, colors, or Studio look for a named person
- Confusion about Factory vs User Live View vs Brand Share
- Need to add a style hook without changing everyone else's UI
- Verifying `expectedUserEmail` / wrong-token protection

## Hard boundaries

| Layer | Touch when | Never for |
|-------|------------|-----------|
| Factory Base UI | Explicit global / Sean factory approval | One teammate preference |
| Per-User Live View | Named teammate UI request | Other users' rows |
| Brand Share | Client white-label share look | Personal Live View asks |

Rules of thumb:

1. Classify **requester email** first.
2. Call `get_agent_design_guide` and confirm `caller.email` matches.
3. Writes use that user's `dsn_` token, `target: "me"`, and `expectedUserEmail`.
4. `user:<id>` is read-only forever.
5. No `if (email === "…")` branches in React/PHP.

## Prompt-level workflow

### Step 1 — Classify

- One teammate (e.g. Matt) → User Live View only
- Explicit factory / global approval → Factory (catalog + JSON; opt-in hooks)
- Client share link → `brand:<slug>` (owner/admin)
- Ambiguous → STOP and ask

### Step 2 — Verify token identity

```text
Tool: get_agent_design_guide
Assert: caller.email === requester email (normalized lowercase)
Assert: caller.liveViewScope === "user"
```

If email mismatches, stop. Load the correct user's token or ask the operator.

### Step 3 — Orient

1. `get_layout_map` with `target: "me"`
2. `get_surface_layout` for the screens in scope
3. If a needed style prop is missing, plan an **opt-in hook** (TS + PHP + factory JSON) so unset = pixel-identical Factory

### Step 4 — Dry run

Mutating tools with:

- `target: "me"`
- `dryRun: true` when supported
- `expectedUserEmail: "<requester@domain>"`

Wrong token must return **403**. That is success of the guard, not a bug.

### Step 5 — Commit

Same payload with `dryRun: false` / omit dryRun. Confirm response `liveView.owner.email` matches requester.

### Step 6 — Verify and rollback

- Re-read `get_my_design` or `get_surface_layout`
- Settings → My Live View summary shows customized counts
- If wrong: `reset_my_design` / `reset_surface_layout` with confirm, or restore revision; still with `expectedUserEmail`

## Opt-in hook checklist

When Factory must stay identical for non-customizers:

1. Add control / style key in TS catalog or widgets schema
2. Mirror in PHP catalog / widgets JSON
3. Factory default = current shipped look
4. Register so MCP `list_design_controls` / widget catalog exposes it
5. Apply only on requester Live View document
6. Never hardcode teammate emails in components

## Forbidden

- Editing Factory components for Matt while Sean stays on shared code paths that change for everyone
- Using Sean's `dsn_` for Matt's request
- Writing `brand:agency` for a personal chrome request
- Silent retries that drop `expectedUserEmail`
- Regex or keyword workarounds for "whose UI" (use guide + email equality)

## References

- [Slack to Live View playbook](references/slack-to-live-view-playbook.md)
- `.cursor/rules/user-live-view-isolation.mdc`
- `.cursor/rules/agent-design-surface.mdc`
- `docs/handoffs/agent-design-surface.md`
