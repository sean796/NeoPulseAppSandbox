---
slug: design-surface/rest-endpoints
title: REST Endpoints Reference
description: HTTP REST endpoints for Design Surface tokens and Agent Widget Layer layouts.
---

# REST Endpoints Reference

All `/api/design-surface/*` endpoints accept either a signed-in browser session cookie OR `Authorization: Bearer dsn_...`.

## Discovery

- `GET /api/design-surface/guide` — Agent orientation guide
- `GET /api/design-surface/controls` — Visual token control catalog
- `GET /api/design-surface/widgets/surfaces` returns every catalog surface.
- `GET /api/design-surface/widgets/catalog` — All widgets and bounds, including the target's `custom.*` widgets (`target` query, default `me`)
- `GET /api/design-surface/layout-presets` — All 10 curated Template Gallery layout presets
- `POST /api/design-surface/{target}/layout-presets/{presetId}` — Apply a layout preset (`{ dryRun?: boolean }`)

## Layouts (`{target}` = `me`, `brand:{slug}`, or `user:{id}` read-only)

- `GET /api/design-surface/{target}/map` — Compact all-surfaces layout map
- `GET /api/design-surface/{target}/surfaces/{surfaceId}` — Resolved surface tree
- `PUT /api/design-surface/{target}/surfaces/{surfaceId}` — Replace surface tree
- `POST /api/design-surface/{target}/surfaces/{surfaceId}/ops` — Atomic `ops[]` batch (`{ ops, dryRun }`)
- `POST /api/design-surface/{target}/surfaces/{surfaceId}/reset` — Reset one surface (`{ confirm: true }`)
- `POST /api/design-surface/{target}/surfaces/{surfaceId}/combine` — Combine nodes into a composite custom widget (`{ nodeIds, widgetId?, label?, layout?, dryRun }`)
- `POST /api/design-surface/{target}/surfaces/{surfaceId}/split` — Split a composite node (`{ nodeId, dryRun }`)

## Custom widgets

- `GET /api/design-surface/{target}/custom-widgets` — List custom widgets
- `POST /api/design-surface/{target}/custom-widgets` — Create (`{ widget, dryRun }`)
- `PATCH /api/design-surface/{target}/custom-widgets/{slug}` — Update (`{ patch, dryRun }`)
- `DELETE /api/design-surface/{target}/custom-widgets/{slug}` — Delete (`{ confirm: true, removeFromSurfaces? }`)

## Tokens, Brands & History

- `GET /api/design-surface/me`, `PATCH /api/design-surface/me`, `POST /api/design-surface/me/reset`
- `GET /api/design-surface/brands`, `POST /api/design-surface/brands`, `GET/PATCH/DELETE /api/design-surface/brands/{slug}`
- `GET /api/design-surface/{target}/history`, `POST /api/design-surface/{target}/restore`
- `GET/POST/DELETE /api/design-surface/token` — Manage persistent `dsn_...` tokens
