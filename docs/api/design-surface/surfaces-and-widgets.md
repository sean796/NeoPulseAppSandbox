---
slug: design-surface/surfaces-and-widgets
title: Surfaces & Widgets Catalog
description: Reference for all 18 screens (surfaces) and widget types in NEO Pulse.
---

# Surfaces & Widgets Catalog

The single source of truth for all surfaces, widgets, defaults, and bounds is `design-surface-widgets.json`. Query live metadata anytime via `list_widget_surfaces` and `list_widget_catalog` (or `GET /api/design-surface/widgets/surfaces` and `GET /api/design-surface/widgets/catalog`).

## Built-In Universal Widgets (`allowedSurfaces: ["*"]`)

- `core.heading`: Custom section or callout heading (`props.text`, `props.subtitle`).
- `core.note`: Styled markdown/text callout card (`props.title`, `props.body`).
- `core.divider`: Horizontal visual divider.
- `core.spacer`: Vertical spacing block (`style.minHeight` controls height).

## Reporting Widgets (Movable Across All Reporting Tabs)

All `report.*` and `overview.*` widgets can be placed on any `reporting.*` surface (`reporting.overview`, `reporting.ai`, `reporting.seo`, `reporting.local-grid`, `reporting.ppc`, `reporting.tasks`, `reporting.spend`). When an agent moves a widget (for example `report.ppc.campaigns` onto `reporting.seo`), NEO Pulse automatically fetches its required report domain.

## Split-Workspace Surfaces (`shell` Layout)

Split workspaces (`sites.property`, `tasks.workspace`, `chat.workspace`, `studio.blog`, `studio.optimizer`, `hosting.pulse-host`, `settings.dashboard`) support `shell` overrides:

- `dockWidth`: `200..520` px
- `dockSide`: `"left" | "right" | "hidden"`
- `paneOrder`: `"dock-first" | "main-first"`
