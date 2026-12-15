# Agent design surface (handoff)

Status: implemented in this repo. Plan and Google Doc for review: "NEO Pulse agent design surface (Claude review, v2)".

## What it is

Three layers (never mix them for one Slack ask):

- **Factory Base UI**: shared defaults in `design-surface-factory.json` / widgets JSON / TS factories. Change only for explicit global approval.
- **Per-user Live View**: one `DesignDocument` per signed-in user in `neo_pulse_design_user` (keyed by user id, shown by email). Drives the logged-in Pulse UI. Factory = today's embedded Pulse look (`EMBEDDED_PULSE_THEME`). Each `dsn_` token writes only its owner via `target: "me"`.
- **Brand / Client Share**: one default **Agency** brand plus named brands in `neo_pulse_design_brands`. Client share links use a brand. Unassigned clients use Agency. Factory = `DEFAULT_WHITE_LABEL_THEME`. Only owners and admins write brands.

Canonical resolver: `Neo_Pulse_App_Design_Surface_Live_View` (`resolve_target`, `assert_expected_owner`, `live_view_summary`). Mutating MCP/REST calls accept optional `expectedUserEmail` (or `X-Pulse-Expected-User-Email`) and return **403** on mismatch.

A design document holds:

- `color`: 29 colour keys (`DESIGN_COLOR_KEYS`), each `#rgb`, `#rrggbb`, or `rgb()`/`rgba()`. Includes report colours and eight app chrome accents (`appChromeBg`, `appSurfaceBg`, `appPanelBg`, `appPanelHoverBg`, `appAccent`, `appDataAccent`, `appWarning`, `appDanger`).
- `shape.radius`: whole number 0 to 24 (px).
- `visibility`: one boolean per report tab (`DESIGN_TAB_KEYS`: ai, seo, local-grid, ranked, ppc, spend, tasks).
- Factory report body font is **Poppins**. Documented Pulse app UI font is **Lato**. Live manager shell CSS still loads Segoe UI Variable. See `.cursor/rules/neo-pulse-theme.mdc`.

Design changes never touch report data. Reports still read the same data; only theme and tab visibility change.

## Where things live

| Layer | Path |
|---|---|
| TS catalog and factories | `src/lib/design-surface/design-surface-catalog.ts` |
| TS theme mapping and tab filter | `src/lib/design-surface/design-surface-theme.ts` |
| TS API client | `src/lib/design-surface/design-surface-api.ts` |
| Report hook (user or share theme) | `src/lib/design-surface/use-report-design.ts` |
| Settings pane | `src/components/manager/design/` (`DesignSettingsContent`, `DesignMyPanel`, `DesignBrandsPanel`, `DesignUsersPanel`, `DesignEditor`, `DesignPreviewCard`) |
| PHP catalog and patch rules | `wordpress-plugins/neo-pulse-app/includes/design-surface/class-design-surface-catalog.php` |
| Factory values (shared by PHP) | `wordpress-plugins/neo-pulse-app/includes/design-surface/design-surface-factory.json` |
| Store (tables, tokens) | `.../class-design-surface-store.php` |
| Business rules | `.../class-design-surface-service.php` |
| HTTP routes | `.../class-design-surface-route-handlers.php` |
| Agent MCP | `.../class-design-surface-mcp.php` |

Tables (created on `init` via `dbDelta`, prefixed with `$wpdb->prefix`): `neo_pulse_design_user` (one row per user, holds the design and the token hash), `neo_pulse_design_brands`, and `neo_pulse_design_client_brands` (client slug to brand). Tokens are stored as `token_hash` on the user row, never raw. The `agency` brand is seeded as default on install.

## Routes

All under `/api/design-surface/`. Session routes use `Neo_Pulse_App_Auth_Session::require_user()`.

| Method | Route | Who | Purpose |
|---|---|---|---|
| GET | `me` | signed-in user | own design, `liveView` summary, `hasToken`, `canManageBrands` |
| GET | `me/live-view` | signed-in user | Live View ownership / customization summary only |
| PATCH | `me` | signed-in user | change own Live View (all or nothing); optional `expectedUserEmail` |
| POST | `me/reset` | signed-in user | emergency reset to factory; body must be `confirm: true`; optional `expectedUserEmail` |
| POST / DELETE | `token` | signed-in user | issue (shown once) or revoke the agent token |
| GET | `users` | owner, admin | list users in teams they manage |
| GET | `users/{id}` | viewer who can see that user | read another user's design (read-only) |
| GET / POST | `brands` | all / owner, admin | list brands / create brand |
| GET / PATCH | `brands/{slug}` | all / owner, admin | read / change brand |
| POST | `brands/{slug}/reset` | owner, admin | reset brand to factory Agency; needs `confirm: true` |
| GET / PUT | `assignments` | all / owner, admin | list / set client to brand |
| GET | `share?clientSlug=` | public (no session, no user data) | brand design for a client share link |
| POST | `mcp` | bearer token | JSON-RPC design MCP |

## Agent MCP

- Endpoint: `POST /api/design-surface/mcp`, JSON-RPC 2.0, protocol `2024-11-05`, server name `neo-pulse-design-surface`.
- Auth: `Authorization: Bearer dsn_...` (48 hex after the prefix). Stored as SHA-256 only. Shown once when issued.
- Each token acts as the user who issued it. Brand tools are allowed only for owner or admin.
- Tools (48 total):
  - **Discovery & Agent Widget Layer (14):** `get_agent_design_guide`, `get_layout_map`, `list_widget_surfaces`, `list_widget_catalog`, `get_surface_layout`, `set_surface_layout`, `batch_widget_ops` (supports `dryRun: true`), `move_widget`, `update_widget`, `add_widget`, `remove_widget`, `manage_surface_section`, `reset_surface_layout` (`confirm: true`), `clone_surface_layout`.
  - **Layout presets (2):** `list_layout_presets`, `apply_layout_preset`.
  - **Custom widgets (6):** `list_custom_widgets`, `create_custom_widget`, `update_custom_widget`, `delete_custom_widget`, `combine_widgets`, `split_widget`.
  - **Tokens, Brands & History (26):** `list_design_controls`, `list_google_fonts`, `validate_design_patch`, `get_design_diff`, `list_design_presets`, `apply_design_preset`, `clone_design`, `list_design_history`, `restore_design_revision`, `get_my_design`, `patch_my_design`, `reset_my_design`, `list_my_tokens`, `list_design_users`, `get_user_design`, `list_brand_designs`, `get_brand_design`, `create_brand_design`, `patch_brand_design`, `rename_brand_design`, `delete_brand_design`, `reset_brand_design`, `list_brand_assignments`, `assign_brand_design`, `unassign_brand_design`, `bulk_assign_brand_design`.
- **REST parity:** All `/api/design-surface/*` REST endpoints accept `Authorization: Bearer dsn_...` alongside browser session cookies, including `GET guide`, `GET {target}/map`, `GET widgets/surfaces`, `GET widgets/catalog`, `GET/PUT {target}/surfaces/{surfaceId}`, `POST {target}/surfaces/{surfaceId}/ops`, `POST {target}/surfaces/{surfaceId}/reset`, `{target}/custom-widgets` CRUD, and combine/split.
- **No visual builder UI:** Widget layouts are strictly MCP/REST controlled per user (`neo_pulse_design_user`) and per brand (`neo_pulse_design_brands`) across all 20 surfaces via `AgentWidgetCanvas` and `AgentSplitFrame`. Each token acts only as the user who issued it, so Matt and Sean keep separate layouts. Custom widgets live on the same document (`customWidgets`).
- Client profile widgets live on `sites.property`. Portfolio overview widgets live on `sites.overview`. Size tokens on widget `style` are `rowHeight`, `visibleRows`, `tileHeight`, and `fill`. `core.note` uses `props.text`. `core.heading` uses `props.text` and `props.subtitle`.
- **API docs:** Full documentation lives in `docs/api/design-surface/` (`agent-map.md`, `overview.md`, `authentication.md`, `widget-tree-schema.md`, `surfaces-and-widgets.md`, `mcp-tools.md`, `rest-endpoints.md`, `agent-recipes.md`) and is registered in `docs/api/_manifest.json`.
- Tool errors come back with `isError: true` and the same message the route would return.

## Rules that must hold

- Users read and write only their own Live View. The MCP acts only as the token owner.
- Pass `expectedUserEmail` on agent writes so a wrong `dsn_` token fails closed with 403.
- Owner and admin may view any user's Live View, read-only (`user:<id>`). They cannot write it.
- User reset changes only that user's row. It never touches brands or other users.
- See `.cursor/rules/user-live-view-isolation.mdc` and `.agents/skills/user-live-view-updates/`.
- Brand writes, brand reset, and client assignment need owner or admin.
- Share links never show a logged-in user's design. They use the assigned brand, or the default Agency brand.
- A patch is all or nothing. At least one report tab must stay visible.
- Empty rows fall back to factory values. Corrupt stored JSON is reported as an error, with reset to factory as the fix.

## Tests

- `src/lib/design-surface/__tests__/design-surface-catalog.test.ts`: TS vs PHP keys, factory JSON vs TS factories, factory matches the current Pulse and Agency look, route and tool names, theme mapping, tab fallback, colour rule, and PHP patch rules run through the real PHP CLI.
- `src/lib/design-surface/__tests__/design-surface-server-guards.test.ts`: source-level guards for confirm, owner/admin, viewer checks, session identity, public share route, and token resolution.

## Known gaps

- Service and route behaviour against a live WordPress database (user isolation across real rows, token reuse after revoke, share route output) still needs a manual check on the running site.
- `type.fontFamily` and `type.headingFontFamily` take any family name from `list_google_fonts` (about 1,960 Google Fonts plus `Segoe UI`). `headingFontFamily` may also be `inherit`. Old keys such as `poppins` are converted to family names when a stored document is read. The editor's font picker is searchable and uses the same catalog (`google-fonts-catalog.json`, generated by `scripts/sync-google-fonts-catalog.mjs`).
- App-wide visual tokens (`appChromeBg`, `appSurfaceBg`, `appPanelBg`, `appPanelHoverBg`, `appAccent`, `appDataAccent`, `appWarning`, `appDanger`) live in `color`, map to `--app-*` CSS variables via `applyAppDesignTokens`, and are exposed in `list_design_controls`, `validate_design_patch`, and the "App screens" group in `DesignEditor`.
- `designToWhiteLabelTheme` already maps `controlRadius`, `borderWidth`, `kpiAccentBar`, `shadow`, and `labelCase` onto the report theme. App chrome tokens map through `applyAppDesignTokens`. New controls still need a catalog entry and a consumer (see `.cursor/rules/agent-design-surface.mdc`).
