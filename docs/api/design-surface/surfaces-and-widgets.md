---
slug: design-surface/surfaces-and-widgets
title: Surfaces & Widgets Catalog
description: Reference for all 20 screens (surfaces) and widget types in NEO Pulse.
---

# Surfaces & Widgets Catalog

The single source of truth for all surfaces, widgets, defaults, and bounds is `design-surface-widgets.json`. Query live metadata anytime via `list_widget_surfaces` and `list_widget_catalog` (or `GET /api/design-surface/widgets/surfaces` and `GET /api/design-surface/widgets/catalog`).

## Built-In Universal Widgets (`allowedSurfaces: ["*"]`)

- `core.heading`: Custom section or callout heading (`props.text`, `props.subtitle`).
- `core.note`: Styled callout card (`props.title`, `props.text`, `props.tone`).
- `core.divider`: Horizontal visual divider.
- `core.spacer`: Vertical spacing block (`props.height`).

## Custom widgets (`custom.<slug>`)

Saved on the same user or brand design document (`customWidgets`). Max 40 per document.

- `kind: "composite"`: combines 2 to 8 built-in or custom widgets. `layout` is `stack`, `columns`, or `tabs`.
- `kind: "blocks"`: typed primitives only: `heading`, `text`, `stat`, `list`, `badges`, `link` (`https://` or leading `/`), `divider`, `spacer`.
- Create, update, delete, combine, and split through MCP or REST. No visual builder.

## Reporting Widgets (Movable Across All Reporting Tabs)

All `report.*` and `overview.*` widgets can be placed on any `reporting.*` surface (`reporting.overview`, `reporting.ai`, `reporting.seo`, `reporting.local-grid`, `reporting.ppc`, `reporting.tasks`, `reporting.spend`). When an agent moves a widget (for example `report.ppc.campaigns` onto `reporting.seo`), NEO Pulse automatically fetches its required report domain.

## Split-Workspace Surfaces (`shell` Layout)

Each signed-in user owns the widget layout on every catalog surface. `AgentWidgetCanvas` and `AgentSplitFrame` read that user's design. Matt's saved layout does not change Sean's screens. Brand layouts stay on client share links.

## Sites Surfaces

- `sites.property`: dock shell plus the open client profile widgets `sites.client_header`, `sites.client_metrics`, `sites.client_kpis`, `sites.client_highlights`, and `sites.client_priority`. `sites.profile_card` remains for layouts saved before the split.
- `sites.overview`: portfolio overview widgets `sites.overview_news`, `sites.overview_highlights`, `sites.overview_actions`, and `sites.overview_changelog`. Factory `dockWidth` on `sites.property` is `370`. `shell.dockWidth` accepts `200..520`.

## Workspace pane widgets

- `chat.workspace` on `chat.workspace`
- `studio.blog.workspace` on `studio.blog`
- `hosting.details_pane` on `hosting.pulse-host`
- `tasks.workspace.main` on `tasks.workspace`
- `studio.optimizer.main` on `studio.optimizer`
- `settings.dashboard.main` on `settings.dashboard`
- `api.docs.workspace` on `api.docs`

Split workspaces (`sites.property`, `tasks.workspace`, `chat.workspace`, `studio.blog`, `studio.optimizer`, `hosting.pulse-host`, `settings.dashboard`) support `shell` overrides:

- `dockWidth`: `200..520` px
- `dockSide`: `"left" | "right" | "hidden"`
- `paneOrder`: `"dock-first" | "main-first"`
