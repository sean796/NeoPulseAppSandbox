---
slug: design-surface/authentication
title: Authentication & Persistent Tokens
description: How to issue, use, and revoke persistent dsn_ bearer tokens for MCP and REST.
---

# Authentication & Persistent Tokens

Every user can issue multiple named persistent bearer tokens (`dsn_<48-hex-chars>`) from **Settings -> Design -> My design** or via `POST /api/design-surface/token`.

- Tokens are stored as SHA-256 hashes in `neo_pulse_design_tokens` and shown once at creation.
- Pass `Authorization: Bearer dsn_...` on both `POST /api/design-surface/mcp` and any `/api/design-surface/*` REST endpoint.
- Each token acts strictly as its owning `user_id`:
  - `target: "me"` reads and writes only the token owner's design and widget layouts.
  - `target: "user:<id>"` is read-only and requires owner/admin team access.
  - `target: "brand:<slug>"` reads are allowed for any user; writes, resets, and assignments require owner or admin role.
