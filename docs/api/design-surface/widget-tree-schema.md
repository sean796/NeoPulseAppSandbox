---
slug: design-surface/widget-tree-schema
title: Widget Tree Schema
description: Elementor-style Surface -> Section -> 12-col Row -> Widget JSON schema and validation rules.
---

# Widget Tree Schema

Every screen layout follows a strict 12-column hierarchy:

```json
{
  "surfaceId": "reporting.overview",
  "sections": [
    {
      "id": "sec_overview_brief",
      "title": "",
      "hidden": false,
      "gap": 16,
      "padding": 0,
      "background": "transparent",
      "radius": 0,
      "borderWidth": 0,
      "maxWidth": "inherit",
      "rows": [
        {
          "id": "row_brief_top",
          "gap": 16,
          "align": "stretch",
          "columns": [
            {
              "id": "overview_brief_highlights",
              "widgetId": "overview.brief_highlights",
              "colSpan": 6,
              "hidden": false,
              "style": {
                "minHeight": 240,
                "radius": 12,
                "padding": 16,
                "accentBar": "top",
                "accentColor": "#84BD00"
              }
            }
          ]
        }
      ]
    }
  ]
}
```

## Validation Rules (All or Nothing)

- Visible `colSpan` values in any row must sum to `<= 12` and stay within each widget's `minColSpan..maxColSpan`.
- Every `nodeId` (`column.id`) must be unique on its surface.
- Each widget must be permitted on `surfaceId` (`allowedSurfaces` or `"*"`).
- Validation failures return HTTP 400 / MCP `isError: true` with a `hint` object (`validSurfaceIds`, `allowedSurfaces`, `rowSpanUsed`, `maxSpanRemaining`, `availableNodeIds`) so agents self-correct in one step.
