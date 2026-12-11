---
slug: design-surface/overview
title: Design Surface Overview
description: Per-user and per-brand visual tokens and Elementor-style widget layout architecture.
---

# Design Surface Overview

The Design Surface stores both **visual tokens** (colors, typography, shape, layout density, charts, tab visibility) and **widget layouts** (`widgets`) inside one per-user or per-brand `DesignDocument`.

- **Per-user isolation:** Every signed-in user has their own row in `neo_pulse_design_user`. Sean, Matt, and every team member can have completely different layouts, column splits, widget sizes, and themes.
- **Brand designs:** Owners and admins can also customize named brands (`agency`, `matt`, etc.) in `neo_pulse_design_brands` for client share links.
- **No report data access:** Design Surface endpoints and MCP tools never read or write client SEO, GA4, GSC, or integration data.
- **Automatic revisions:** Every write snapshots the prior document into `neo_pulse_design_revisions` (up to 25 revisions per target).
