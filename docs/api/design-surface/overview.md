---
slug: design-surface/overview
title: Design Surface Overview
description: Per-user and per-brand visual tokens and Elementor-style widget layout architecture.
---

# Design Surface Overview

The Design Surface stores both **visual tokens** (colors, typography, shape, layout density, charts, tab visibility) and **widget layouts** (`widgets`) inside one per-user or per-brand `DesignDocument`.

## Three layers

| Layer | Storage | Affects | Writes |
|-------|---------|---------|--------|
| **Factory Base UI** | factory / widgets JSON + TS factories | Default for everyone until customized | Code/catalog only |
| **Per-user Live View** | `neo_pulse_design_user` | One signed-in user | That user's `dsn_` + `target: "me"` |
| **Brand / Client Share** | `neo_pulse_design_brands` | Share-link viewers | Owner/admin + `brand:<slug>` |

- **Per-user isolation:** Sean, Matt, and every team member keep separate Live Views. A Slack UI ask updates only the requester's row.
- **Identity guard:** Mutating tools accept `expectedUserEmail`; mismatch returns 403.
- **No report data access:** Design Surface endpoints and MCP tools never read or write client SEO, GA4, GSC, or integration data.
- **Automatic revisions:** Every write snapshots the prior document into `neo_pulse_design_revisions` (up to 25 revisions per target).
