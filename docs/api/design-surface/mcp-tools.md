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
- `list_widget_surfaces`: List all 20 `surfaceId`s and their routes/kinds.
- `list_widget_catalog`: List all widgets, allowed surfaces, and `minColSpan..maxColSpan` bounds, including the target's saved `custom.*` widgets marked `isCustom: true`.
- `list_design_controls`: List all color, typography, shape, layout, chart, and tab visibility controls.

## Widget Layout Tools

- `get_surface_layout`: Fetch resolved layout tree for one `surfaceId` and `target`.
- `set_surface_layout`: Atomically replace a surface's entire `sections` and/or `shell` tree.
- `batch_widget_ops`: Run multiple ops (`move`, `update`, `add`, `remove`, `section`, `shell`, `combine_widgets`, `split_widget`) atomically; supports `dryRun: true`.
- `move_widget`: Move `nodeId` to a target section/row/position and optional new `colSpan`.
- `update_widget`: Update `colSpan`, `hidden`, `props`, and `style` (`minHeight`, `maxHeight`, `radius`, `padding`, `bg`, `borderColor`, `borderWidth`, `shadow`, `accentBar`, `accentColor`, `density`, `rowHeight`, `visibleRows`, `tileHeight`, `fill`, `titleOverride`).
- `add_widget`: Insert a widget (`core.heading` with `props.text` and optional `props.subtitle`, `core.note` with `props.text`, `core.divider`, `core.spacer`, or any allowed data or `custom.*` widget).
- `remove_widget`: Remove a widget node by `nodeId`.
- `manage_surface_section`: Create, update, reorder (`action: "reorder"`, `order: string[]`), or delete a section.
- `reset_surface_layout`: Reset one surface to factory defaults (`confirm: true` required).
- `clone_surface_layout`: Copy one surface layout between `me`, `brand:<slug>`, and `user:<id>`.
- `list_layout_presets`: List all 10 curated multi-screen layout presets in the Template Gallery.
- `apply_layout_preset`: Apply a curated layout preset to `me` or `brand:<slug>` (supports `dryRun: true`).

## Custom and Combined Widgets

- `list_custom_widgets`: List `customWidgets` on `me`, `brand:<slug>`, or `user:<id>`.
- `create_custom_widget`: Create a `composite` (`stack` / `columns` / `tabs`, 2 to 8 children) or `blocks` widget (`stack` / `grid`, 1 to 20 typed blocks). Supports `dryRun: true`.
- `update_custom_widget`: Patch one custom widget definition. Supports `dryRun: true`.
- `delete_custom_widget`: Delete a custom widget. Requires `confirm: true`. If the widget is still on a surface, the call fails unless `removeFromSurfaces: true`.
- `combine_widgets`: Bundle 2 to 8 existing nodes on a surface into a new `custom.<slug>` composite and replace them in place. Supports `dryRun: true`.
- `split_widget`: Unwrap a composite node back into its child widget nodes in place. Supports `dryRun: true`.

## Global Token & History Tools

- `get_my_design`, `patch_my_design`, `reset_my_design`
- `list_brands`, `get_brand_design`, `create_brand`, `patch_brand_design`, `reset_brand_design`, `delete_brand`, `assign_brand`
- `clone_design`, `list_design_history`, `restore_design_revision`
