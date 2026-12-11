---
slug: design-surface/mcp-tools
title: MCP Tools Reference
description: Complete catalog of all Design Surface and Agent Widget Layer MCP tools.
---

# MCP Tools Reference

Endpoint: `POST /api/design-surface/mcp` (JSON-RPC 2.0, `Authorization: Bearer dsn_...`).

## Discovery & Orientation Tools

- `get_agent_design_guide`: One-call self-orientation guide (caller `userId`, permissions, URL-to-surface map, playbook).
- `get_layout_map`: Compact map of every screen, section, row, and `nodeId` for `target` (`me`, `brand:<slug>`, or `user:<id>`).
- `list_widget_surfaces`: List all 18 `surfaceId`s and their routes/kinds.
- `list_widget_catalog`: List all widgets, allowed surfaces, and `minColSpan..maxColSpan` bounds.
- `list_design_controls`: List all color, typography, shape, layout, chart, and tab visibility controls.

## Widget Layout Tools

- `get_surface_layout`: Fetch resolved layout tree for one `surfaceId` and `target`.
- `set_surface_layout`: Atomically replace a surface's entire `sections` and/or `shell` tree.
- `batch_widget_ops`: Run multiple ops (`move`, `update`, `add`, `remove`, `section`, `shell`) atomically; supports `dryRun: true`.
- `move_widget`: Move `nodeId` to a target section/row/position and optional new `colSpan`.
- `update_widget`: Update `colSpan`, `hidden`, `title`, `subtitle`, `props`, and `style` (`minHeight`, `maxHeight`, `radius`, `padding`, `background`, `borderColor`, `borderWidth`, `shadow`, `accentBar`, `accentColor`, `density`).
- `add_widget`: Insert a widget (`core.heading`, `core.note`, `core.divider`, `core.spacer`, or any allowed data widget).
- `remove_widget`: Remove a widget node by `nodeId`.
- `manage_surface_section`: Create, update, reorder, or delete a section.
- `reset_surface_layout`: Reset one surface to factory defaults (`confirm: true` required).
- `clone_surface_layout`: Copy one surface layout between `me`, `brand:<slug>`, and `user:<id>`.
- `list_layout_presets`: List all 10 curated multi-screen layout presets in the Template Gallery.
- `apply_layout_preset`: Apply a curated layout preset to `me` or `brand:<slug>` (supports `dryRun: true`).

## Global Token & History Tools

- `get_my_design`, `patch_my_design`, `reset_my_design`
- `list_brands`, `get_brand_design`, `create_brand`, `patch_brand_design`, `reset_brand_design`, `delete_brand`, `assign_brand`
- `clone_design`, `list_design_history`, `restore_design_revision`
