# Slack → Live View playbook

Worked examples for routing teammate UI requests into the correct Design Surface layer.

## Example A — Matt asks for AI Visibility tile height

**Slack:** Matt: "Can you make the AI Visibility tiles taller on my Pulse?"

1. Requester = Matt's email (from Slack profile / known Neo Digital roster).
2. Scope = **User Live View** (not Factory, not Brand).
3. `get_agent_design_guide` with Matt's `dsn_` → `caller.email` must equal Matt.
4. `get_layout_map` / `get_surface_layout` for the AI Visibility surface.
5. Dry run:

```json
{
  "name": "update_widget",
  "arguments": {
    "target": "me",
    "surfaceId": "<from map>",
    "nodeId": "<visibility tile node>",
    "style": { "tileHeight": 120 },
    "dryRun": true,
    "expectedUserEmail": "matt@neodigital.ca"
  }
}
```

6. Commit with `dryRun: false` and the same `expectedUserEmail`.
7. Confirm Sean's Live View unchanged (Sean's guide / get_my_design still his row).

If the style key does not exist yet: add opt-in `tileHeight` (or reuse existing catalog key), factory default = current height, then write Matt's document only.

## Example B — Wrong token loaded

Operator has Sean's token in MCP config but the Slack ask is from Matt.

1. Guide returns `caller.email` = Sean.
2. Stop. Do not patch.
3. Switch MCP auth to Matt's token, or ask Matt to issue a token from Settings → My Live View → Agent access.
4. Re-run guide until emails match.
5. Pass `expectedUserEmail` so a future wrong-token attempt hard-fails 403.

## Example C — Ambiguous "make the app look cleaner"

1. Ask: personal Live View, whole agency Factory, or a client Brand share?
2. Do not write until classified.

## Example D — Client share colors for Blind Spot

1. Scope = Brand Share (`brand:<slug>`), owner/admin token.
2. Not Matt/Sean Live View.
3. Still never touch Factory for a one-off share tweak unless product asks for Agency factory.

## Curl / REST recipes

Identity summary:

```bash
curl -sS -H "Authorization: Bearer dsn_..." \
  "https://<host>/api/design-surface/me/live-view"
```

Fail-closed write (expect 403 when email mismatches token owner):

```bash
curl -sS -X PATCH -H "Authorization: Bearer dsn_..." \
  -H "Content-Type: application/json" \
  -H "X-Pulse-Expected-User-Email: wrong@example.com" \
  -d "{\"patch\":{\"shape\":{\"radius\":4}}}" \
  "https://<host>/api/design-surface/me"
```

Matching email (expect 200):

```bash
curl -sS -X PATCH -H "Authorization: Bearer dsn_..." \
  -H "Content-Type: application/json" \
  -d "{\"patch\":{\"shape\":{\"radius\":4}},\"expectedUserEmail\":\"owner@neodigital.ca\"}" \
  "https://<host>/api/design-surface/me"
```

## Rollback runbook

1. `list_design_history` / Settings history for `me`.
2. `restore_design_revision` with `confirm: true` and `expectedUserEmail`.
3. Or `reset_surface_layout` for one screen; or `reset_my_design` for full factory restore.
4. Re-verify with `get_my_design` and Settings → My Live View summary counts.

## Opt-in hook checklist (copy)

- [ ] TS catalog / widgets schema updated
- [ ] PHP catalog / JSON parity
- [ ] Factory default equals current shipped UI
- [ ] MCP lists the control
- [ ] Only requester Live View document patched
- [ ] No teammate email branches in UI code
