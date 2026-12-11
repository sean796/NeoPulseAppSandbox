---
slug: design-surface/agent-recipes
title: Agent Recipes
description: Copy-paste JSON-RPC examples for common NEO Pulse widget layout tasks.
---

# Agent Recipes

## 1. Put Two Reporting Cards Side-by-Side (Dry-Run First)

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "batch_widget_ops",
    "arguments": {
      "target": "me",
      "surfaceId": "reporting.seo",
      "dryRun": true,
      "ops": [
        { "op": "move", "nodeId": "seo_ga4", "rowId": "row_seo_leads", "position": 1, "colSpan": 6 },
        { "op": "update", "nodeId": "seo_leads", "colSpan": 6, "style": { "radius": 14, "accentBar": "top" } }
      ]
    }
  }
}
```

## 2. Move Left Dock to the Right on Settings

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "batch_widget_ops",
    "arguments": {
      "target": "me",
      "surfaceId": "settings.dashboard",
      "ops": [
        { "op": "shell", "shell": { "dockSide": "right", "dockWidth": 300 } }
      ]
    }
  }
}
```

## 3. Add a Branded Callout Note at the Top of Overview

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "add_widget",
    "arguments": {
      "target": "me",
      "surfaceId": "reporting.overview",
      "widgetId": "core.note",
      "sectionId": "sec_overview_top",
      "colSpan": 12,
      "props": {
        "title": "Q4 Focus",
        "body": "Prioritize high-intent service area pages and GBP reviews."
      },
      "style": {
        "radius": 12,
        "padding": 16,
        "accentBar": "left",
        "accentColor": "#84BD00"
      }
    }
  }
}
```
