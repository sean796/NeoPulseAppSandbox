---
slug: design-surface/authentication
title: Authentication & Persistent Tokens
description: How to issue, use, and revoke persistent dsn_ bearer tokens for MCP and REST.
---

# Authentication & Persistent Tokens

Every user can issue multiple named persistent bearer tokens (`dsn_<48-hex-chars>`) from **Settings -> Design -> My Live View** or via `POST /api/design-surface/token`.

- Tokens are stored as SHA-256 hashes in `neo_pulse_design_tokens` and shown once at creation.
- Pass `Authorization: Bearer dsn_...` on both `POST /api/design-surface/mcp` and any `/api/design-surface/*` REST endpoint.
- Each token acts strictly as its owning `user_id`:
  - `target: "me"` reads and writes only the token owner's Live View and widget layouts.
  - `target: "user:<id>"` is read-only forever and requires team access to view.
  - `target: "brand:<slug>"` reads are allowed for any user; writes, resets, and assignments require owner or admin role.

## Caller email and expectedUserEmail

1. Call `get_agent_design_guide` first. Confirm `caller.email` matches the Slack / requester email before any write.
2. On mutating MCP tools and REST bodies, pass optional `expectedUserEmail` (same email). REST also accepts header `X-Pulse-Expected-User-Email`.
3. If the authenticated token owner email does not match, the server returns **403** and writes nothing.
4. `GET /api/design-surface/me/live-view` returns the Live View summary (`owner`, customized surface counts, isolation hints) without the full design document.
