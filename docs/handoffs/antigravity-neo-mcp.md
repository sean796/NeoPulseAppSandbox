# Antigravity handoff: Neo MCP

Give this file to Antigravity before it edits a live Neo Digital WordPress site. Neo MCP is the control plane. One remote MCP server per site. Do not use wp-admin, SFTP, or a guessed REST client when that site's Neo MCP server is available.

Official MCP config reference: https://antigravity.google/docs/mcp/

## Agent contract

1. Map the brand the user named to one row in the site table. Use only that server.
2. Call `neo-mcp_site` with operation `info` before unfamiliar work.
3. Every Neo MCP tool is a dispatcher. Call it with no `operation` to get its catalog, then call `{ "operation": "…", "arguments": { … } }`.
4. Prefer the tool that owns the data (table below).
5. After a write, read it back. Undo through `neo-mcp_history` when a change should be rolled back.
6. Never print an application password, a Basic token, or a `reveal: true` secret into chat, commits, or this file.

## Connect it in Antigravity

Remote Neo MCP is Streamable HTTP. Antigravity does not accept Cursor's `type: "http"` block or the legacy `httpUrl` key.

Config files:

| Scope | Path on this PC |
|---|---|
| All projects | `C:\Users\Sean Craig\.gemini\config\mcp_config.json` |
| This workspace only | `B:\Neo Pulse\.agents\mcp_config.json` |

IDE: agent side panel, `…`, MCP Servers, Manage MCP Servers, View raw config.

App: Customizations, Installed, MCP Servers. Copy Config File Path is in that section header.

Put the real `Authorization` values in the global file, outside the git repo. Do not commit `mcp_config.json` if it contains headers.

Cursor already stores some of these servers in `C:\Users\Sean Craig\.cursor\mcp.json`. Copy `url` to `serverUrl` and copy the existing `Authorization` header. Do not copy the `type` field. Do not echo the header value.

Where Cursor has no header, build one locally and do not write the password down here:

1. Read `username` and `appPassword` from `src/components/integrations/default-properties-seed.json` for that site.
2. Header value is the string `Basic ` plus base64 of `username:appPassword`. Keep the spaces inside the application password.
3. Most sites use `sean@neodigital.ca`. Night & Day Decor uses `admin-sean`.

One server entry:

```json
{
  "mcpServers": {
    "neo-mcp-neodigital-ca": {
      "serverUrl": "https://neodigital.ca/wp-json/neo-mcp/v1/mcp",
      "headers": {
        "Authorization": "Basic PASTE_FROM_CURSOR_OR_BUILD_LOCALLY"
      },
      "timeoutSeconds": 300
    }
  }
}
```

Endpoint pattern: `https://<host>/wp-json/neo-mcp/v1/mcp`

`timeoutSeconds` 300 covers WP-CLI and Elementor saves. Raise it toward 600 if a tool times out while the site is still working.

Add only the sites for the job. Eighteen servers at once is valid, and it is also noisy. Restart Antigravity or reload MCP after saving the file.

## Site table

Server id is the `mcpServers` key. Public name is what to say to the client.

| Public name | Site | Server id | Auth on this PC |
|---|---|---|---|
| Advance Blinds | https://advanceblindsanddrapery.com | `neo-mcp-advanceblindsanddrapery-com` | Header in Cursor `mcp.json` |
| Blind Magic | https://blindmagic.com | `neo-mcp-blindmagic-com` | Header in Cursor `mcp.json` |
| Blinds West | https://blindswest.ca | `neo-mcp-blindswest-ca` | Seed only |
| Custom Shades of London | https://www.customshadesoflondon.ca | `neo-mcp-customshadesoflondon-ca` | Header in Cursor `mcp.json` |
| DM Interiors | https://dminteriorsanddesign.com | `neo-mcp-dminteriorsanddesign-com` | Seed only |
| Elite Shutters & Shadings | https://eliteshadings.com | `neo-mcp-eliteshadings-com` | Seed only |
| In the Shade | https://intheshadeflorida.com | `neo-mcp-intheshadeflorida-com` | Header in Cursor `mcp.json` |
| Interiors by Laura | https://interiorsbylaura.com | `neo-mcp-interiorsbylaura-com` | Seed only |
| KWB | https://kwbllp.com | `neo-mcp-kwbllp-com` | Header in Cursor `mcp.json` |
| Lindsey Blinds | https://lindseyblindsetc.com | `neo-mcp-lindseyblindsetc-com` | Header in Cursor `mcp.json` |
| Neo Digital | https://neodigital.ca | `neo-mcp-neodigital-ca` | Header in Cursor `mcp.json` |
| Night & Day Decor | https://nightanddaydecor.com | `neo-mcp-nightanddaydecor-com` | Seed only, user `admin-sean` |
| Phoenix Painting | https://phoenixpainting.ca | `neo-mcp-phoenixpainting-ca` | Seed only |
| Posh Outdoors | https://posh-outdoors.com | `neo-mcp-posh-outdoors-com` | Seed only |
| Blind Spot | https://shutterspot.com | `neo-mcp-shutterspot-com` | Header in Cursor `mcp.json` |
| Superior Blinds | https://superiorblinds.com | `neo-mcp-superiorblinds-com` | Seed only |
| Superior Tent Rentals | https://superiortentrentals.com | `neo-mcp-superiortentrentals-com` | URL in Cursor `mcp.json`, header missing |
| Tailored Interiors | https://tailoredinteriors.ca | `neo-mcp-tailoredinteriors-ca` | URL in Cursor `mcp.json`, header missing |
| You Junk It… I Dump It | https://youjunkit.ca | `neo-mcp-youjunkit-ca` | URL in Cursor `mcp.json`, header missing |

Names that are easy to mix up:

- Blind Spot is the public name on `shutterspot.com`. The domain and the old Integrations label are not the business name. Do not write Shutter Spot, ShutterSpot, or shutter spot in client-facing copy.
- Superior Blinds (`superiorblinds.com`) and Superior Tent Rentals (`superiortentrentals.com`) are different companies.
- Custom Shades of London is London and Exeter, Ontario. Local landing pages are the `service-area` post type. Entity sitemap: `https://www.customshadesoflondon.ca/service-area-sitemap.xml`. Do not use the Locations post type for that program.

## Tools on every site

Same tool names on each server. The server you call is the site you change.

| Tool | Use it for |
|---|---|
| `neo-mcp_site` | Read-only: versions, theme, plugins, paths, PHP limits, error log, page HTML. Start here. |
| `neo-mcp_wp` | Any WP-CLI command, including when the host blocks `exec`. Bundled WP-CLI still runs. |
| `neo-mcp_php` | PHP inside WordPress when no other tool fits. Loaded as the connected administrator. |
| `neo-mcp_files` | Theme, plugin, and config files. PHP is syntax-checked before save. |
| `neo-mcp_plugins` | Install, activate, deactivate, update, delete plugins and themes. |
| `neo-mcp_options` | `wp_options` and transients. |
| `neo-mcp_db` | SQL through WordPress `$wpdb`. Use `{prefix}` for the table prefix. |
| `neo-mcp_elementor` | Elementor pages, templates, popups, kit, conditions. Do not hand-edit `_elementor_data` when this tool can do the job. |
| `neo-mcp_acf` | ACF field groups and values. |
| `neo-mcp_custom-fields` | Neo Tools Custom Fields when the site uses that instead of ACF. |
| `neo-mcp_history` | Change log and undo for backups Neo MCP kept. |
| `neo-pulse_read` / `neo-pulse_write` | Neo Pulse SEO, shared business details, locations, per-page schema, JSON-LD. |
| `neo-tools_read` / `neo-tools_write` | Neo Tools forms, Gravity-to-Elementor migration, test mode, preview links. |

Owner rule: Neo Pulse data goes through `neo-pulse_*`. Neo Tools data goes through `neo-tools_*`. `neo-mcp_options` will warn when you touch data those plugins own.

## Call shape

Catalog (no operation):

```json
{ "name": "neo-mcp_wp" }
```

Run a WP-CLI command:

```json
{
  "name": "neo-mcp_wp",
  "arguments": {
    "operation": "run",
    "arguments": {
      "command": "post list --post_type=post --post_status=publish --posts_per_page=1 --format=count"
    }
  }
}
```

Run PHP:

```json
{
  "name": "neo-mcp_php",
  "arguments": {
    "operation": "run",
    "arguments": {
      "code": "return array('ok' => true);"
    }
  }
}
```

If a catalog uses a different operation name than `run`, follow the catalog.

WP-CLI commands that would prompt need `--yes`. Database commands work where the host blocks the `mysql` binary. Long commands can run in the background; the catalog names that flag.

## Writes

- Irreversible deletes need `confirm: true` on that operation (`neo-mcp_db` DROP and TRUNCATE, plugin deletes, and any catalog entry that says so).
- Passwords, keys, and key-shaped values come back masked. `reveal: true` is only for when the real value is required to finish the task. Do not paste the revealed value into chat.
- `neo-pulse_write` supports `dry_run`, `expected_version`, and undo. Use `dry_run` when the catalog offers it and the edit is large.
- On WP Engine, writing `.php` through the site can be refused. `neo-mcp_files` can preview the change. Apply a refused PHP write by SFTP or Git. A disabled `exec` is normal there. It does not mean Neo MCP failed to install.
- Plugin missing or not licensed: say that plainly. Do not install or activate Neo MCP unless the user asked.

## After a write

Verify with the same server: `wp post get`, the Elementor tree, the form record, or a fetch of the public URL. If the result is wrong, undo from `neo-mcp_history` instead of stacking a second edit on top of a bad one.

## When the connection fails

| What you see | What it means |
|---|---|
| HTTP 401 or `needsAuth` | Missing or wrong application password. Fix the header. Do not switch to the browser. |
| Initialize hangs | Cache is holding `/wp-json/neo-mcp/*`. Exclude that path. |
| Tool missing | Neo MCP plugin is inactive or unlicensed on that site. |
| Empty tool list while the server is still loading | Wait and reload MCP. Do not invent a second client. |

## Out of scope for Neo MCP

Pulse app UI, Render deploys, and Google Ads stay in the Neo Pulse repo and its own APIs. Neo MCP changes the WordPress site only.
