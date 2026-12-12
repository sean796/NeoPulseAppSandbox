---
slug: design-surface/agent-map
title: Agent Quickstart & Discovery Map
description: Where to connect, how to orient in one call, and the complete URL-to-surface-to-widget map for NEO Pulse agents.
---

# Agent Quickstart & Discovery Map

NEO Pulse exposes a **Design Surface & Agent Widget Layer** over MCP (JSON-RPC 2.0) and HTTP REST. There is no visual drag-and-drop builder UI. Every user has an isolated layout across every screen, controlled by persistent `dsn_...` bearer tokens.

## 1. Where to Connect

- **MCP endpoint (JSON-RPC 2.0):** `POST /api/design-surface/mcp`
- **REST base URL:** `/api/design-surface`
- **Auth header:** `Authorization: Bearer dsn_<48-hex-chars>`

### MCP Client Config Snippet

```json
{
  "mcpServers": {
    "neo-pulse-design-surface": {
      "url": "https://<your-pulse-hub>/api/design-surface/mcp",
      "headers": {
        "Authorization": "Bearer dsn_YOUR_PERSISTENT_TOKEN"
      }
    }
  }
}
```

## 2. Three-Step Agent Workflow

1. **Orient in 1 call:** Call `get_agent_design_guide` (or `GET /api/design-surface/guide`) to get your `userId`, permissions, URL-to-surface map, and playbook. Call `get_layout_map` (or `GET /api/design-surface/me/map`) to see every screen, section, row, and `nodeId` at once.
2. **Preview or apply:** Call `batch_widget_ops` with `dryRun: true` to validate multi-step moves, resizes, and style changes without saving. Remove `dryRun` (or set `false`) to commit atomically.
3. **Verify or roll back:** Every write automatically records a revision snapshot (up to 25 per target). Roll back any change with `list_design_history` + `restore_design_revision`, or reset a single screen with `reset_surface_layout` (`confirm: true`).

## 3. Goal-to-Tool Playbook

- Inspect every screen layout in 1 call: `get_layout_map`
- Move widgets or put cards side-by-side (12-column grid): `batch_widget_ops` or `move_widget`
- Resize width/height or change radius, padding, shadow, colors, title: `update_widget`
- Insert a heading, callout note (`props.text`), divider, spacer, or data widget: `add_widget`
- Create, combine, or split custom widgets: `create_custom_widget`, `combine_widgets`, `split_widget`
- Replace an entire screen tree atomically: `set_surface_layout`
- Change global colors, fonts, or report tab visibility: `patch_my_design`
- Copy a layout between users and brands: `clone_surface_layout` or `clone_design`
- Undo or reset one screen to factory: `restore_design_revision` or `reset_surface_layout`

## 4. Screen URL to `surfaceId` Map

- `/` -> `app.shell` (top nav order, hidden tabs, home tab, right rail width)
- `/organic-reporting` -> `reporting.overview` (portfolio bar, filters, site cards, Google news, 4 brief cards, changelog)
- `/organic-reporting?tab=ai` -> `reporting.ai` (AI visibility, sentiment, cited URLs, tracked prompts)
- `/organic-reporting?tab=seo` -> `reporting.seo` (leads, GA4, GSC, GBP)
- `/organic-reporting?tab=local-grid` -> `reporting.local-grid` (map, competitors)
- `/organic-reporting?tab=ppc` -> `reporting.ppc` (Google Ads KPIs and campaigns)
- `/organic-reporting?tab=tasks` -> `reporting.tasks` (SEO outcome goals and completed tasks)
- `/organic-reporting?tab=spend` -> `reporting.spend` (OpenRouter spend)
- `/integrations` -> `sites.property` (split dock + property workspace)
- `/tasks` -> `tasks.workspace` (split dock + task board)
- `/chat` -> `chat.workspace` (split dock + channels/messages)
- `/generator/creator-studio` -> `studio.blog` (split dock + blog studio)
- `/generator/opt` -> `studio.optimizer` (split dock + content optimizer)
- `/image-generator` -> `studio.image` (image studio canvas)
- `/video-generator` -> `studio.video` (video studio canvas)
- `/knowledge` -> `knowledge.workspace` (knowledge base canvas)
- `/pulse-host` -> `hosting.pulse-host` (split dock + hosting details)
- `/dashboard` -> `sites.overview` when no client is open; `settings.dashboard` for settings panes
- `/api` -> `api.docs` (API docs workspace)
